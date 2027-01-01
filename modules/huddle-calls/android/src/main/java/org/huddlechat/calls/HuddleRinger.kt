package org.huddlechat.calls

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person

/** Rings a friend's call: a call notification that fills the screen and plays the phone's own ringtone until answered. */
object HuddleRinger {
  private const val channelID = "huddle-ringing"
  /** Huddle is on screen: it shows its own incoming-call screen, so no second ring. */
  @Volatile var isAppShown = false
  private fun idOf(callID: String) = 7000 + (callID.hashCode() and 0xFFFF)

  private fun makeChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(channelID) != null) return
    val channel = NotificationChannel(channelID, "Calls ringing", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "A friend calling you on Huddle"
      setSound(Settings.System.DEFAULT_RINGTONE_URI, AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 800, 600, 800, 600)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  /** Opens Huddle at a call link: huddle://call?ring=… shows the call, huddle://call?answer=… answers it. */
  private fun open(context: Context, link: String, code: Int): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.action = Intent.ACTION_VIEW
    launch.data = Uri.parse(link)
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, code, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun ring(context: Context, callID: String, name: String, isVideo: Boolean, key: String) {
    if (isAppShown) return
    makeChannel(context)
    val id = idOf(callID)
    val ring = open(context, "huddle://call?ring=$callID", id) ?: return
    val answer = open(context, "huddle://call?answer=$callID", id + 1) ?: return
    val decline = PendingIntent.getBroadcast(context, id + 2,
      Intent(context, HuddleDeclineReceiver::class.java).putExtra("call", callID).putExtra("key", key),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val caller = Person.Builder().setName(name.ifEmpty { "Huddle" }).setImportant(true).build()
    val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName).takeIf { it != 0 }
      ?: context.applicationInfo.icon
    val notification = NotificationCompat.Builder(context, channelID)
      .setSmallIcon(icon)
      .setContentTitle(name.ifEmpty { "Huddle" })
      .setContentText(if (isVideo) "Incoming video call" else "Incoming voice call")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setSound(Settings.System.DEFAULT_RINGTONE_URI)
      .setVibrate(longArrayOf(0, 800, 600, 800, 600))
      .setOngoing(true)
      .setAutoCancel(false)
      .setTimeoutAfter(45_000)
      .setContentIntent(ring)
      .setFullScreenIntent(ring, true)
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, decline, answer).setIsVideo(isVideo))
      .build()
    // Rings again and again until answered, declined or 45 seconds pass, like a phone call.
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    try { NotificationManagerCompat.from(context).notify(id, notification) } catch (e: SecurityException) { /* Notifications are off for Huddle. */ }
  }

  fun stop(context: Context, callID: String) { NotificationManagerCompat.from(context).cancel(idOf(callID)) }

  /** Whether Android lets Huddle's calls fill the screen (Android 14 and newer can turn it off). */
  fun canFillScreen(context: Context): Boolean =
    Build.VERSION.SDK_INT < 34 || (context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: false)
}
