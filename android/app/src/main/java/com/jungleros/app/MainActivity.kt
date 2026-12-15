package com.jungleros.app

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import kotlin.math.roundToInt

/** The full JunglerOS app (Draft Lab, Database, Assets, Data Hub) plus the button that starts the game overlay. */
class MainActivity : ComponentActivity() {

    companion object {
        /** Open the app and check for updates right away (from the overlay's settings). */
        const val EXTRA_CHECK_UPDATES = "check_updates"

        // The app's colours (src/index.css, the default Ink theme), for the few native bits around the page.
        private const val INK = "#0B0D12"
        private const val INK_2 = "#12151C"
        private const val FG = "#F1EFE8"
        private const val FG_MUTED = "#9A9890"
        private const val LINE_STRONG = "#52F1EFE8"
        private const val ACCENT = "#FFE14D"
        private const val ACCENT_ON = "#15130A"
        private const val ENEMY = "#FF5F45"
    }

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingExport: String? = null
    private var waitingForOverlayPermission = false

    // In-app updates (see Updater)
    private lateinit var banner: LinearLayout
    private lateinit var bannerText: TextView
    private lateinit var bannerAction: Button
    private lateinit var updateDot: View
    private var bannerOnClick: (() -> Unit)? = null
    private var checking = false
    private var checkOnResume = false
    @Volatile private var availableApk: Updater.Release? = null
    /** ⟳ and "Game overlay" floating over the page; hidden once the page shows them in its own header. */
    private lateinit var floatingButtons: View
    private var pendingApk: Updater.Release? = null
    /** Content build the page on screen was loaded with; a newer download isn't showing until a reload. */
    private var shownWebVersion = 0
    private val updatePrefs by lazy { getSharedPreferences("updater_ui", MODE_PRIVATE) }
    private val uiPrefs by lazy { getSharedPreferences("ui", MODE_PRIVATE) }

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

    // Voice control: the microphone permission, asked the first time voice is turned on.
    private lateinit var speech: SpeechBridge
    private val micWaiting = mutableListOf<(Boolean) -> Unit>()
    private val micPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        // Refused with "don't ask again" (or twice): Android won't show its prompt any more, so offer the settings page.
        if (!granted && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) offerMicSettings()
        val callbacks = micWaiting.toList()
        micWaiting.clear()
        callbacks.forEach { it(granted) }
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
        applyOrientation(uiPrefs.getString("orientation", "auto") ?: "auto")
        useWholeScreen()
        val root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor(INK)) }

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
                    pickFileLauncher.launch(fileChooserIntent(fileChooserParams))
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }

            // The page's mic test (getUserMedia) asks here; it gets the mic once JunglerOS has the permission.
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources) {
                        request.deny()
                        return@runOnUiThread
                    }
                    withMicPermission { granted ->
                        if (granted) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request.deny()
                    }
                }
            }
        }
        speech = SpeechBridge(this, web)
        web.addJavascriptInterface(AppBridge(), "AndroidApp")

        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(buildBanner(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        }
        root.addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        val overlayButton = Button(this).apply {
            text = "▶  Game overlay"
            isAllCaps = false
            textSize = 14f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor(ACCENT_ON))
            background = GradientDrawable().apply {
                cornerRadius = dp(4).toFloat()
                setColor(Color.parseColor(ACCENT))
            }
            elevation = dp(6).toFloat()
            setPadding(dp(18), 0, dp(18), 0)
            setOnClickListener { startOverlay() }
        }
        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(buildUpdateButton(), LinearLayout.LayoutParams(dp(48), dp(48)).apply { marginEnd = dp(10) })
            addView(overlayButton, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(48)))
        }
        floatingButtons = buttons
        root.addView(
            buttons,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.END).apply {
                setMargins(dp(16), dp(16), dp(16), dp(16))
            },
        )

        // Room is only kept for system bars on screen (none while they're hidden), never for the camera hole: the page
        // runs under it, edge to edge. The insets stop here, so the page doesn't keep a gap for it either.
        // The keyboard still pushes the page up (drawing edge to edge, Android no longer does that by itself).
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        hideSystemBars()
        loadContent()
        checkOnResume = intent.getBooleanExtra(EXTRA_CHECK_UPDATES, false)

        // Back: the page closes its open pop-up or goes back to the Draft Lab first (window.josBack).
        // Otherwise the app goes to the background instead of closing, so the draft you entered stays.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("(function(){try{return !!(window.josBack&&window.josBack());}catch(e){return false;}})()") { handled ->
                    if (handled != "true") moveTaskToBack(true)
                }
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_CHECK_UPDATES, false)) checkOnResume = true
    }

    override fun onResume() {
        super.onResume()
        if (waitingForOverlayPermission) {
            waitingForOverlayPermission = false
            if (Settings.canDrawOverlays(this)) startOverlay()
            else toast("JunglerOS needs “Display over other apps” to show the overlay")
        }
        if (updatePrefs.getBoolean("installAfterPermission", false) && packageManager.canRequestPackageInstalls()) {
            updatePrefs.edit().remove("installAfterPermission").apply()
            val release = pendingApk
            pendingApk = null
            // (Android may restart the app when that setting changes; then just look again.)
            if (release != null) downloadApk(release) else checkForUpdates(manual = true)
        } else if (checkOnResume) {
            checkOnResume = false
            checkForUpdates(manual = true)
        } else if (Updater.shouldAutoCheck(this)) {
            checkForUpdates(manual = false)
        }
    }

    /**
     * Which way the app turns (Settings › Screen rotation): "auto" follows the phone and its rotation lock, or it
     * stays in landscape or portrait. The page fits either way; the activity isn't restarted when it turns.
     */
    private fun applyOrientation(mode: String) {
        requestedOrientation = when (mode) {
            "landscape" -> ActivityInfo.SCREEN_ORIENTATION_USER_LANDSCAPE
            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT
            else -> ActivityInfo.SCREEN_ORIENTATION_FULL_USER
        }
    }

    /** Draw under the camera hole (punch hole or notch) too, on every side, instead of leaving a strip beside it. */
    private fun useWholeScreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= 30) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
        }
    }

    /** Full screen in either orientation. A swipe from an edge shows the bars for a moment. */
    private fun hideSystemBars() {
        WindowCompat.getInsetsController(window, window.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onStart() {
        super.onStart()
        speech.resume()
    }

    override fun onStop() {
        speech.pause()
        super.onStop()
    }

    override fun onDestroy() {
        speech.destroy()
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
                    "Heroes are recognised from built-in pictures of every hero and skin. If one still shows “?”, " +
                    "tap it in the overlay and pick the hero once: it's known from then on.\n\n" +
                    "Choose “Manual only” to tap heroes in yourself instead.",
            )
            .setPositiveButton("Continue") { _, _ -> screenCaptureLauncher.launch(ScreenCapturer.consentIntent(this)) }
            .setNegativeButton("Manual only") { _, _ ->
                ContextCompat.startForegroundService(this, Intent(this, OverlayService::class.java).setAction(OverlayService.ACTION_START))
                openGame()
            }
            .show()
    }

    // ------------------------------------------------------------------ updates

    private fun buildBanner(): LinearLayout {
        bannerText = TextView(this).apply {
            setTextColor(Color.parseColor(FG))
            textSize = 13f
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
        }
        bannerAction = Button(this).apply {
            isAllCaps = false
            textSize = 13f
            setTextColor(Color.parseColor(ACCENT_ON))
            background = GradientDrawable().apply {
                cornerRadius = dp(4).toFloat()
                setColor(Color.parseColor(ACCENT))
            }
            minWidth = 0
            minimumWidth = 0
            setPadding(dp(14), 0, dp(14), 0)
            setOnClickListener { bannerOnClick?.invoke() }
        }
        val close = TextView(this).apply {
            text = "✕"
            textSize = 15f
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor(FG_MUTED))
            setOnClickListener { hideBanner() }
        }
        banner = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = GradientDrawable().apply {
                setColor(Color.parseColor(INK_2))
                setStroke(dp(1), Color.parseColor(ACCENT))
            }
            setPadding(dp(16), dp(6), dp(4), dp(6))
            visibility = View.GONE
            addView(bannerText, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            addView(bannerAction, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)).apply { marginStart = dp(12) })
            addView(close, LinearLayout.LayoutParams(dp(40), dp(34)))
        }
        return banner
    }

    private fun showBanner(message: String, action: String, onClick: () -> Unit) {
        bannerText.text = message
        bannerAction.text = action
        bannerOnClick = onClick
        banner.visibility = View.VISIBLE
    }

    private fun hideBanner() {
        banner.visibility = View.GONE
        bannerOnClick = null
    }

    private fun buildUpdateButton(): View {
        val button = TextView(this).apply {
            text = "⟳"
            textSize = 22f
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor(ACCENT))
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor(INK_2))
                setStroke(dp(1), Color.parseColor(LINE_STRONG))
            }
            elevation = dp(6).toFloat()
            contentDescription = "Check for updates"
            setOnClickListener { checkForUpdates(manual = true) }
            // Hidden recovery, for a content update that breaks the page: back to the pages inside the APK.
            setOnLongClickListener { offerContentReset(); true }
        }
        updateDot = View(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor(ENEMY))
                setStroke(dp(2), Color.parseColor(INK))
            }
            elevation = dp(7).toFloat()
            visibility = View.GONE
        }
        return FrameLayout(this).apply {
            addView(button, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            addView(updateDot, FrameLayout.LayoutParams(dp(14), dp(14), Gravity.TOP or Gravity.END))
        }
    }

    /**
     * Auto checks run quietly (at most hourly) and leave a one-tap bar. A tap on ⟳ (or the overlay's
     * "check for updates") applies whatever it finds right away: no second button to press.
     */
    private fun checkForUpdates(manual: Boolean) {
        if (checking) {
            if (manual) toast("Already checking for updates…")
            return
        }
        checking = true
        if (manual) Toast.makeText(this, "Checking for updates…", Toast.LENGTH_SHORT).show()
        Updater.check(this) { outcome ->
            checking = false
            if (isFinishing || isDestroyed) return@check
            // An earlier check may have downloaded content that isn't on screen yet.
            val newer = Updater.activeWebVersion(this) > shownWebVersion
            when (outcome) {
                is Updater.Outcome.ApkAvailable -> {
                    val r = outcome.release
                    availableApk = r
                    updateDot.visibility = View.VISIBLE
                    if (newer && manual) loadContent()
                    web.evaluateJavascript("window.dispatchEvent(new CustomEvent('jos:update', { detail: ${JSONObject.quote(r.versionName)} }))", null)
                    showBanner("App update ${r.versionName} is ready.", "Update") { offerApk(r) }
                    if (manual) offerApk(r)
                }
                is Updater.Outcome.Failed -> when {
                    newer && manual -> applyContent()
                    newer -> offerContent()
                    manual -> showUpdateInfo("Couldn't check for updates: ${outcome.message}")
                    else -> Unit
                }
                else -> when {
                    newer && manual -> applyContent()
                    newer -> offerContent()
                    manual -> showUpdateInfo("You have the latest version.")
                    else -> Unit
                }
            }
        }
    }

    /** Show the downloaded content now. */
    private fun applyContent() {
        loadContent()
        toast("Updated to build $shownWebVersion.")
    }

    /** After a quiet check: one tap applies it; otherwise the app uses it the next time it opens. */
    private fun offerContent() {
        showBanner("Update ready: build ${Updater.activeWebVersion(this)}.", "Apply") { applyContent() }
    }

    private fun showUpdateInfo(status: String) {
        val dialog = AlertDialog.Builder(this)
            .setTitle("Updates")
            .setMessage("$status\n\nApp: ${BuildConfig.VERSION_NAME}\nContent: build $shownWebVersion\n\nUpdates come from this app's GitHub releases. New content is applied by itself; app updates need one tap to install.")
            .setPositiveButton("OK", null)
        availableApk?.let { r -> dialog.setNeutralButton("Install ${r.versionName}") { _, _ -> offerApk(r) } }
        dialog.show()
    }

    /** Long-press on ⟳. Only for a content update that broke the page; the next check downloads it again. */
    private fun offerContentReset() {
        if (!Updater.usingDownloadedContent(this)) {
            toast("Already using the pages that came with the app.")
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Reset the app's pages?")
            .setMessage(
                "Goes back from build ${Updater.activeWebVersion(this)} to build ${BuildConfig.VERSION_CODE}, the pages that came with this install. " +
                    "Only needed if the app stopped working after an update. Your matchups are kept, and the next update check downloads the latest build again.",
            )
            .setPositiveButton("Reset") { _, _ ->
                Updater.resetWeb(this)
                loadContent()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun loadContent() {
        hideBanner()
        // Shown until the page says it has its own (so a page that fails to load still has them).
        floatingButtons.visibility = View.VISIBLE
        shownWebVersion = Updater.activeWebVersion(this)
        web.loadUrl(Web.APP_URL)
    }

    private fun offerApk(r: Updater.Release) {
        val size = if (r.apkSize > 0) " (%.1f MB)".format(r.apkSize / 1_048_576.0) else ""
        AlertDialog.Builder(this)
            .setTitle("Update JunglerOS")
            .setMessage(
                "Version ${r.versionName} is ready$size. You have ${BuildConfig.VERSION_NAME}.\n\n" +
                    "It installs over this one: your matchups and learned heroes are kept. " +
                    "Android will ask you to confirm.",
            )
            .setPositiveButton("Update") { _, _ -> installApk(r) }
            .setNegativeButton("Later", null)
            .show()
    }

    private fun installApk(r: Updater.Release) {
        if (!packageManager.canRequestPackageInstalls()) {
            AlertDialog.Builder(this)
                .setTitle("Allow updates")
                .setMessage("To install its own updates, JunglerOS needs “Install unknown apps”. Turn it on for JunglerOS on the next screen, then come back.")
                .setPositiveButton("Open settings") { _, _ ->
                    pendingApk = r
                    updatePrefs.edit().putBoolean("installAfterPermission", true).apply()
                    startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
                }
                .setNegativeButton("Cancel", null)
                .show()
            return
        }
        downloadApk(r)
    }

    private fun downloadApk(r: Updater.Release) {
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            isIndeterminate = r.apkSize <= 0
        }
        val box = LinearLayout(this).apply {
            setPadding(dp(24), dp(16), dp(24), dp(8))
            addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Downloading ${r.versionName}…")
            .setView(box)
            .setCancelable(false)
            .show()
        Updater.downloadAndInstall(this, r, progress = { bar.progress = it }) { error ->
            runCatching { dialog.dismiss() }
            if (error != null) offerBrowserDownload("The update couldn't be downloaded: $error")
        }
    }

    /** When the in-app update can't finish: the same APK from the browser installs over this one. */
    private fun offerBrowserDownload(why: String) {
        if (isFinishing || isDestroyed) return
        AlertDialog.Builder(this)
            .setTitle("Update didn't install")
            .setMessage("$why\n\nYou can download it in your browser instead and open the file: it installs over this one and keeps your matchups.")
            .setPositiveButton("Download in browser") { _, _ -> Updater.openApkInBrowser(this) }
            .setNegativeButton("Later", null)
            .show()
    }

    /**
     * The page's file inputs accept ".json" (backups) or images (hero pictures).
     * WebView's own createIntent() passes ".json" to Android as if it were a file type, which
     * matches no file at all, so the backup could never be picked. Build the request here instead.
     */
    private fun fileChooserIntent(params: WebChromeClient.FileChooserParams): Intent {
        val accepts = params.acceptTypes.orEmpty().flatMap { it.split(',') }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
        val imagesOnly = accepts.isNotEmpty() && accepts.all { it.startsWith("image/") }
        return Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            // Backups: any file (they show up as JSON, text or "unknown" depending on where they came from).
            type = if (imagesOnly) "image/*" else "*/*"
            if (params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
    }

    private fun openGame() {
        val launch = packageManager.getLaunchIntentForPackage(OverlayService.GAME_PACKAGE)
        if (launch != null) startActivity(launch) else moveTaskToBack(true)
    }

    private fun withMicPermission(then: (Boolean) -> Unit) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            then(true)
            return
        }
        micWaiting.add(then)
        if (micWaiting.size == 1) micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }

    private fun offerMicSettings() {
        if (isFinishing) return
        AlertDialog.Builder(this)
            .setTitle("Allow the microphone")
            .setMessage("Voice control needs the microphone. Open JunglerOS's settings, tap Permissions › Microphone and choose “Allow only while using the app”. Then turn voice back on.")
            .setPositiveButton("Open settings") { _, _ ->
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
            }
            .setNegativeButton("Not now", null)
            .show()
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).roundToInt()

    /** Called from src/lib/android.js inside the web app. */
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

        /** The page shows ⟳ and "Game overlay" in its header. Returns the app update waiting, if any. */
        @JavascriptInterface
        fun hostButtons(): String {
            runOnUiThread { floatingButtons.visibility = View.GONE }
            return availableApk?.versionName ?: ""
        }

        @JavascriptInterface
        fun checkUpdates() {
            runOnUiThread { checkForUpdates(manual = true) }
        }

        @JavascriptInterface
        fun resetContent() {
            runOnUiThread { offerContentReset() }
        }

        @JavascriptInterface
        fun orientation(): String = uiPrefs.getString("orientation", "auto") ?: "auto"

        @JavascriptInterface
        fun setOrientation(mode: String) {
            val m = if (mode == "landscape" || mode == "portrait") mode else "auto"
            uiPrefs.edit().putString("orientation", m).apply()
            runOnUiThread { applyOrientation(m) }
        }

        // Voice control (see SpeechBridge). `id` is the page's listening session.
        @JavascriptInterface
        fun speechAvailable(): Boolean = speech.available()

        @JavascriptInterface
        fun speechStart(id: Int, lang: String, partial: Boolean, maxResults: Int, phrasesJson: String) {
            runOnUiThread {
                withMicPermission { granted ->
                    if (granted) speech.start(id, lang, partial, maxResults, phrasesJson) else speech.denied(id)
                }
            }
        }

        @JavascriptInterface
        fun speechStop(id: Int) {
            runOnUiThread { speech.stop(id) }
        }

        @JavascriptInterface
        fun speechCancel(id: Int) {
            runOnUiThread { speech.cancel(id) }
        }
    }
}
