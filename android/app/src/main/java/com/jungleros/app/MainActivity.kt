package com.jungleros.app

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

/** The full JunglerOS app (Draft Lab, Database, Assets, Data Hub) plus the button that starts the game overlay. */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingExport: String? = null
    private var waitingForOverlayPermission = false

    private val pickFileLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        fileCallback = null
    }

    private val exportLauncher = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val content = pendingExport
        pendingExport = null
        if (uri == null || content == null) return@registerForActivityResult
        runCatching { contentResolver.openOutputStream(uri)?.use { it.write(content.toByteArray()) } }
            .onSuccess { toast("Backup saved") }
            .onFailure { toast("Could not save the backup: ${it.message}") }
    }

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { askForScreenCapture() }

    private val screenCaptureLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val start = Intent(this, OverlayService::class.java).setAction(OverlayService.ACTION_START)
        if (result.resultCode == RESULT_OK && result.data != null) {
            start.putExtra(OverlayService.EXTRA_RESULT_CODE, result.resultCode)
            start.putExtra(OverlayService.EXTRA_RESULT_DATA, result.data)
        } else {
            toast("Screen reading declined: the overlay will work in manual mode")
        }
        ContextCompat.startForegroundService(this, start)
        openGame()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#0F172A")) }

        web = WebView(this)
        Web.configure(web)
        web.settings.apply {
            // index.html is a desktop layout; it is rendered 1100px wide and scaled to fit.
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
        }
        web.webViewClient = Web.AssetClient(this)
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = filePathCallback
                return try {
                    pickFileLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }
        web.addJavascriptInterface(AppBridge(), "AndroidApp")
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        val overlayButton = Button(this).apply {
            text = "▶  Game overlay"
            isAllCaps = false
            textSize = 14f
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.parseColor("#0891B2"))
            }
            elevation = dp(6).toFloat()
            setPadding(dp(18), 0, dp(18), 0)
            setOnClickListener { startOverlay() }
        }
        root.addView(
            overlayButton,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(48), Gravity.BOTTOM or Gravity.END).apply {
                setMargins(dp(16), dp(16), dp(16), dp(16))
            },
        )

        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(root)
        web.loadUrl(Web.APP_URL)
    }

    override fun onResume() {
        super.onResume()
        if (waitingForOverlayPermission) {
            waitingForOverlayPermission = false
            if (Settings.canDrawOverlays(this)) startOverlay()
            else toast("JunglerOS needs “Display over other apps” to show the overlay")
        }
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    /** Overlay permission → notification permission → screen-capture consent → start the service. */
    private fun startOverlay() {
        if (!Settings.canDrawOverlays(this)) {
            AlertDialog.Builder(this)
                .setTitle("Allow the game overlay")
                .setMessage("To float over Mobile Legends, JunglerOS needs “Display over other apps”. Turn it on for JunglerOS on the next screen, then come back.")
                .setPositiveButton("Open settings") { _, _ ->
                    waitingForOverlayPermission = true
                    startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
                }
                .setNegativeButton("Cancel", null)
                .show()
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        askForScreenCapture()
    }

    private fun askForScreenCapture() {
        if (OverlayService.captureActive) {
            // Already running with screen reading on: just bring it back and go to the game.
            ContextCompat.startForegroundService(this, Intent(this, OverlayService::class.java).setAction(OverlayService.ACTION_START))
            openGame()
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Read the draft automatically?")
            .setMessage(
                "JunglerOS can watch the pick/ban screen and fill in enemy picks and bans for you. " +
                    "Android will ask to let it see your screen; choose “Entire screen”. " +
                    "Everything stays on this phone and nothing is uploaded.\n\n" +
                    "The first time a hero shows up, tap its “?” tile in the overlay and pick the hero; " +
                    "after that it's recognised automatically.\n\n" +
                    "Choose “Manual only” to tap heroes in yourself instead.",
            )
            .setPositiveButton("Continue") { _, _ -> screenCaptureLauncher.launch(ScreenCapturer.consentIntent(this)) }
            .setNegativeButton("Manual only") { _, _ ->
                ContextCompat.startForegroundService(this, Intent(this, OverlayService::class.java).setAction(OverlayService.ACTION_START))
                openGame()
            }
            .show()
    }

    private fun openGame() {
        val launch = packageManager.getLaunchIntentForPackage(OverlayService.GAME_PACKAGE)
        if (launch != null) startActivity(launch) else moveTaskToBack(true)
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).roundToInt()

    /** Called from android-shim.js inside the web app. */
    inner class AppBridge {
        @JavascriptInterface
        fun saveFile(name: String, content: String) {
            runOnUiThread {
                pendingExport = content
                exportLauncher.launch(name)
            }
        }

        @JavascriptInterface
        fun startGameOverlay() {
            runOnUiThread { startOverlay() }
        }
    }
}
