package org.huddlechat.calls

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

/**
 * Opened from a call notification (huddle://call?…): Huddle shows over the lock screen and turns the screen on, as a
 * phone call does. Answering stops the ring. Huddle on screen shows its own incoming-call screen instead of ringing.
 */
class HuddleCallsLifecycle : ReactActivityLifecycleListener {
  private var activity: WeakReference<Activity>? = null

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    this.activity = WeakReference(activity)
    take(activity, activity.intent)
  }
  override fun onResume(activity: Activity) { this.activity = WeakReference(activity); HuddleRinger.isAppShown = true }
  override fun onPause(activity: Activity) { HuddleRinger.isAppShown = false }
  override fun onDestroy(activity: Activity) { HuddleRinger.isAppShown = false }
  override fun onNewIntent(intent: Intent?): Boolean {
    activity?.get()?.let { take(it, intent) }
    return false
  }

  private fun take(activity: Activity, intent: Intent?) {
    val link = intent?.data ?: return
    if (link.scheme != "huddle" || link.host != "call") return
    showOverLock(activity, true)
    link.getQueryParameter("answer")?.let { HuddleRinger.stop(activity, it) }
  }

  companion object {
    fun showOverLock(activity: Activity, isOn: Boolean) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        activity.setShowWhenLocked(isOn)
        activity.setTurnScreenOn(isOn)
      } else {
        @Suppress("DEPRECATION")
        val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        if (isOn) activity.window.addFlags(flags) else activity.window.clearFlags(flags)
      }
      if (isOn) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }
}
