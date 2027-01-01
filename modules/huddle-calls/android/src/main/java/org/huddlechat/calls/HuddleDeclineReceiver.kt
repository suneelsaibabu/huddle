package org.huddlechat.calls

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Decline on a call notification, without opening Huddle. It tells the server with that call's own one-time key,
 * which can decline only this one call, so the caller stops hearing it ring.
 */
class HuddleDeclineReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val callID = intent.getStringExtra("call") ?: return
    val key = intent.getStringExtra("key").orEmpty()
    HuddleRinger.stop(context, callID)
    val server = context.getSharedPreferences("huddle-calls", Context.MODE_PRIVATE).getString("server", null)
    if (server.isNullOrEmpty() || key.isEmpty()) return
    val pending = goAsync()
    Thread {
      try {
        val connection = URL("${server.trimEnd('/')}/ai/calls/decline-key").openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = 8000
        connection.readTimeout = 8000
        connection.doOutput = true
        connection.setRequestProperty("content-type", "application/json")
        connection.outputStream.use { it.write(JSONObject().put("call", callID).put("key", key).toString().toByteArray()) }
        connection.responseCode
        connection.disconnect()
      } catch (e: Exception) { /* The call stops ringing for them after 45 seconds anyway. */ }
      pending.finish()
    }.start()
  }
}
