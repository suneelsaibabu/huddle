package org.huddlechat.calls

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** What Huddle's JavaScript can ask of Android calls. */
class HuddleRingModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw IllegalStateException("No app")

  override fun definition() = ModuleDefinition {
    Name("HuddleRing")
    /** Where Decline on a call notification tells the server. */
    Function("setServer") { url: String ->
      context.getSharedPreferences("huddle-calls", Context.MODE_PRIVATE).edit().putString("server", url).apply()
    }
    /** The call was answered, declined or ended in Huddle: its notification stops ringing. */
    Function("stop") { callID: String -> HuddleRinger.stop(context, callID) }
    /** While a call is on, Huddle can show over the lock screen; after it, not. */
    Function("showOverLock") { isOn: Boolean ->
      val activity = appContext.currentActivity ?: return@Function null
      activity.runOnUiThread { HuddleCallsLifecycle.showOverLock(activity, isOn) }
      null
    }
    Function("canFillScreen") { HuddleRinger.canFillScreen(context) }
    /** Android 14 and newer: the setting that lets Huddle's calls fill the screen. */
    Function("openFillScreenSettings") {
      val intent = if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
        else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { context.startActivity(intent) } catch (e: Exception) { }
      null
    }
  }
}
