package io.github.johannes87.websocketremoteforkodi

import android.annotation.SuppressLint
import android.util.Log
import android.view.KeyEvent
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject

/**
 * The app's side of the bridge to the page (src/android-bridge.ts). The page reports whether Kodi is
 * connected; as long as it is, the volume keys are sent to the page instead of the phone.
 */
class VolumeBridge private constructor() {
    /** Where to send the keys; null while Kodi is not connected. */
    private var connectedPage: JavaScriptReplyProxy? = null

    /** True if the key was for Kodi. The release is handled too, or Android would react to it. */
    @SuppressLint("RequiresFeature") // attach() checked it; without the feature there is no bridge
    fun handleKey(event: KeyEvent): Boolean {
        val message = when (event.keyCode) {
            KeyEvent.KEYCODE_VOLUME_UP -> "volumeUp"
            KeyEvent.KEYCODE_VOLUME_DOWN -> "volumeDown"
            else -> return false
        }
        val page = connectedPage ?: return false
        if (event.action == KeyEvent.ACTION_DOWN) page.postMessage(message) // also repeats of a held key
        return true
    }

    private fun onMessage(data: String?, page: JavaScriptReplyProxy) {
        val message = try {
            JSONObject(data ?: return)
        } catch (_: JSONException) {
            return
        }
        if (message.optString("type") == "status") {
            connectedPage = if (message.optBoolean("connected")) page else null
        }
    }

    companion object {
        private const val JS_OBJECT = "kodiAndroid"
        private val ORIGINS = setOf("file://")

        /**
         * Adds the bridge to a WebView before its page loads. Returns null on old WebViews without
         * message listeners: the volume keys then always control the phone.
         */
        fun attach(web: WebView): VolumeBridge? {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return null
            val bridge = VolumeBridge()
            WebViewCompat.addWebMessageListener(web, JS_OBJECT, ORIGINS) { _, message, origin, isMainFrame, reply ->
                if (BuildConfig.DEBUG) Log.d("WebSocketRemote", "page ($origin): ${message.data}")
                if (isMainFrame) bridge.onMessage(message.data, reply)
            }
            return bridge
        }
    }
}
