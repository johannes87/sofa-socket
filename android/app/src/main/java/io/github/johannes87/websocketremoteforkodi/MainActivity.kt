package io.github.johannes87.websocketremoteforkodi

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * The only screen: shows the built page (dist/) in a WebView, once the app may use the local network.
 * The Back key is not handled here, so Android closes the app with its own animation.
 */
class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private var web: WebView? = null
    private var volumeBridge: VolumeBridge? = null

    private val permissionRequest =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { showPageOrHint() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val transparent = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = transparent, navigationBarStyle = transparent)

        root = FrameLayout(this)
        keepClearOfSystemBars(root)
        setContentView(root)

        if (mayUseLocalNetwork()) {
            showPage()
        } else if (savedInstanceState == null) {
            permissionRequest.launch(LOCAL_NETWORK)
        } else {
            showPermissionHint()
        }
    }

    override fun onRestart() {
        super.onRestart()
        // Back from the settings, where the permission may have been granted
        if (web == null && mayUseLocalNetwork()) showPage()
    }

    override fun onDestroy() {
        removeWebView()
        super.onDestroy()
    }

    /** While Kodi is connected the volume keys, also held down, belong to Kodi. */
    @SuppressLint("RestrictedApi") // false alarm: dispatchKeyEvent is public in android.app.Activity
    override fun dispatchKeyEvent(event: KeyEvent): Boolean =
        volumeBridge?.handleKey(event) == true || super.dispatchKeyEvent(event)

    /**
     * The window reaches under the system bars. Padding keeps the WebView clear of them, of display
     * cutouts and of the keyboard. This is done here and not in the page, because older WebViews
     * report the system bars as env(safe-area-inset-*) = 0.
     */
    private fun keepClearOfSystemBars(view: View) {
        ViewCompat.setOnApplyWindowInsetsListener(view) { v, insets ->
            val types = WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or
                WindowInsetsCompat.Type.ime()
            val space = insets.getInsets(types)
            v.setPadding(space.left, space.top, space.right, space.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    private fun mayUseLocalNetwork(): Boolean =
        Build.VERSION.SDK_INT < 37 ||
            checkSelfPermission(LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED

    private fun showPageOrHint() = if (mayUseLocalNetwork()) showPage() else showPermissionHint()

    // JavaScript is the page itself; it comes from the app's assets only
    @SuppressLint("SetJavaScriptEnabled")
    private fun showPage() {
        if (web != null) return
        val view = WebView(this)
        web = view
        view.setBackgroundColor(getColor(R.color.bg))
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // the page keeps Kodi's address in localStorage
            allowFileAccess = false // file:///android_asset works without it
            allowContentAccess = false
        }
        view.webViewClient = PageClient()
        volumeBridge = VolumeBridge.attach(view)
        root.removeAllViews()
        root.addView(view)
        view.loadUrl(PAGE_URL)
    }

    private fun removeWebView() {
        volumeBridge = null
        root.removeAllViews()
        web?.destroy()
        web = null
    }

    private fun showPermissionHint() {
        val space = (24 * resources.displayMetrics.density).toInt()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(space, space, space, space)
        }
        box.addView(
            TextView(this).apply {
                setText(R.string.permission_needed)
                setTextColor(getColor(R.color.text))
                textSize = 16f
                setPadding(0, 0, 0, space)
            },
        )
        box.addView(
            Button(this).apply {
                setText(R.string.open_settings)
                setOnClickListener {
                    val app = Uri.fromParts("package", packageName, null)
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))
                }
            },
        )
        box.addView(
            Button(this).apply {
                setText(R.string.try_again)
                setOnClickListener { permissionRequest.launch(LOCAL_NETWORK) }
            },
        )
        root.removeAllViews()
        root.addView(box)
    }

    private inner class PageClient : WebViewClient() {
        /** The app shows its own page and nothing else. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

        /** Android may end the WebView's process to free memory: start the page again. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            removeWebView()
            showPage()
            return true
        }
    }

    private companion object {
        /** Not https (WebViewAssetLoader): an HTTPS page may not open ws:// connections. */
        const val PAGE_URL = "file:///android_asset/web/remote.html"

        /** Asked for only from API 37 on, see mayUseLocalNetwork(). */
        @SuppressLint("InlinedApi")
        const val LOCAL_NETWORK = Manifest.permission.ACCESS_LOCAL_NETWORK
    }
}
