package org.huddlechat.calls

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService
import org.json.JSONObject

/**
 * Huddle's pushes on Android. A ringing call shows Huddle's own full-screen call with the phone's ringtone, even
 * when Huddle is closed; a call that stopped ringing takes it away. Every other push goes to expo-notifications.
 */
class HuddleMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data: JSONObject? = try { remoteMessage.data["body"]?.let { JSONObject(it) } } catch (e: Exception) { null }
    if (data != null) {
      val callID = data.optString("call")
      val kind = data.optString("kind")
      if (kind == "call" && callID.isNotEmpty()) {
        val name = data.optString("name").ifEmpty { remoteMessage.data["title"].orEmpty() }
        HuddleRinger.ring(this, callID, name, data.optBoolean("isVideo"), data.optString("key"))
        return
      }
      if (kind == "call-ended" && callID.isNotEmpty()) { HuddleRinger.stop(this, callID); return }
    }
    super.onMessageReceived(remoteMessage)
  }
}
