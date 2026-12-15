package com.jungleros.app

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Display
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.view.WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
import android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
import android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
import android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
import android.view.WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.IntentCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Runs the floating bubble + draft panel over the game, and (if allowed) reads the
 * screen with on-device OCR. The panel is a WebView running overlay.html; the hero
 * matching and recommendations happen there, this class only supplies text + boxes.
 */
class OverlayService : Service() {

    companion object {
        // The app's colours (src/index.css, the default Ink theme), so the panel's frame matches the page in it.
        private const val INK = "#0B0D12"
        private const val INK_SEMI = "#E60B0D12"
        private const val INK_2 = "#12151C"
        private const val FG = "#F1EFE8"
        private const val FG_MUTED = "#9A9890"
        private const val ACCENT = "#FFE14D"
        private const val ACCENT_ON = "#15130A"
        private const val ACCENT_LINE = "#99FFE14D"
        const val ACTION_START = "com.jungleros.app.action.START"
        const val ACTION_STOP = "com.jungleros.app.action.STOP"
        const val EXTRA_RESULT_CODE = "resultCode"
        const val EXTRA_RESULT_DATA = "resultData"
        const val GAME_PACKAGE = "com.mobile.legends"
        private const val TAG = "JunglerOS"
        private const val CHANNEL_ID = "overlay"
        private const val NOTIFICATION_ID = 42
        private const val BASE_FLAGS = FLAG_NOT_FOCUSABLE or FLAG_LAYOUT_IN_SCREEN

        @Volatile
        var captureActive = false
            private set
    }

    private val main = Handler(Looper.getMainLooper())
    private lateinit var ui: Context
    private lateinit var wm: WindowManager

    private lateinit var bubble: LinearLayout
    private lateinit var bubbleLabel: TextView
    private lateinit var bubbleParams: WindowManager.LayoutParams
    private lateinit var panel: LinearLayout
    private lateinit var panelParams: WindowManager.LayoutParams
    private lateinit var web: WebView
    private var overlayAdded = false
    private var panelOpen = false
    private var panelPlaced = false
    private var keyboardOn = false
    private var pageReady = false
    private var loadedWebVersion = 0

    private var capturer: ScreenCapturer? = null
    private var scanBusy = false
    private var scanStartedAt = 0L
    private var autoScan = false
    private var scanIntervalMs = 2000L
    private val prefs by lazy { getSharedPreferences("overlay", MODE_PRIVATE) }

    private val autoScanTick = object : Runnable {
        override fun run() {
            if (autoScan && capturer != null) scan(hidePanel = false, snapshot = false)
            main.postDelayed(this, scanIntervalMs)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ui = if (Build.VERSION.SDK_INT >= 30) {
            val display = getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
            createDisplayContext(display).createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null)
        } else {
            this
        }
        wm = ui.getSystemService(WindowManager::class.java)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        val data = intent?.let { IntentCompat.getParcelableExtra(it, EXTRA_RESULT_DATA, Intent::class.java) }
        val code = intent?.getIntExtra(EXTRA_RESULT_CODE, 0) ?: 0

        // Must be in the foreground (with the media-projection type) before touching the projection.
        try {
            goForeground(withCapture = data != null || capturer != null)
        } catch (t: Throwable) {
            Log.e(TAG, "startForeground failed", t)
            toast("JunglerOS could not start the overlay: ${t.message}")
            stopSelf()
            return START_NOT_STICKY
        }
        if (!overlayAdded && !addOverlay()) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (data != null) startCapture(code, data)
        main.removeCallbacks(autoScanTick)
        main.postDelayed(autoScanTick, scanIntervalMs)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        captureActive = false
        main.removeCallbacksAndMessages(null)
        capturer?.release()
        capturer = null
        if (overlayAdded) {
            runCatching { wm.removeView(bubble) }
            runCatching { wm.removeView(panel) }
            web.destroy()
            overlayAdded = false
        }
        super.onDestroy()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // Rotation (our app is landscape, but the launcher may be portrait): keep windows on screen.
        main.postDelayed({
            if (!overlayAdded) return@postDelayed
            sizePanel()
            wm.updateViewLayout(panel, panelParams)
            clampToScreen(bubble, bubbleParams)
            wm.updateViewLayout(bubble, bubbleParams)
        }, 300)
    }

    // ------------------------------------------------------------------ foreground + notification

    private fun goForeground(withCapture: Boolean) {
        val notification = buildNotification(withCapture)
        when {
            Build.VERSION.SDK_INT >= 34 -> startForeground(
                NOTIFICATION_ID, notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE or
                    (if (withCapture) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0),
            )
            Build.VERSION.SDK_INT >= 29 -> startForeground(
                NOTIFICATION_ID, notification,
                if (withCapture) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0,
            )
            else -> startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(withCapture: Boolean): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Game overlay", NotificationManager.IMPORTANCE_LOW))
        }
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val stop = PendingIntent.getService(this, 1, Intent(this, OverlayService::class.java).setAction(ACTION_STOP), flags)
        val open = PendingIntent.getActivity(this, 2, Intent(this, MainActivity::class.java), flags)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("JunglerOS overlay is on")
            .setContentText(if (withCapture) "Reading the draft screen on this phone" else "Manual mode: screen reading is off")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(open)
            .addAction(0, "Stop", stop)
            .build()
    }

    // ------------------------------------------------------------------ windows

    @SuppressLint("ClickableViewAccessibility")
    private fun addOverlay(): Boolean {
        val screen = wm.screenSize()

        // Collapsed state: a round button plus a pill with the current top pick.
        bubbleLabel = TextView(ui).apply {
            setTextColor(Color.WHITE)
            textSize = 12f
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
            setPadding(dp(10), dp(4), dp(10), dp(4))
            background = rounded(Color.parseColor(INK_SEMI), dp(4).toFloat(), Color.parseColor(ACCENT))
            visibility = View.GONE
        }
        val bubbleIcon = TextView(ui).apply {
            text = "JG"
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor(ACCENT_ON))
            textSize = 15f
            typeface = Typeface.DEFAULT_BOLD
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor(ACCENT))
                setStroke(dp(2), Color.parseColor(INK))
            }
        }
        bubble = LinearLayout(ui).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(2), dp(2), dp(2), dp(2))
            addView(bubbleIcon, LinearLayout.LayoutParams(dp(46), dp(46)))
            addView(
                bubbleLabel,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(6) },
            )
        }
        // Default: just under the draft timer, where no ban icon or pick portrait sits.
        bubbleParams = overlayParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            x = savedPosition("bubbleX", screen.x) ?: (screen.x / 2 - dp(24))
            y = savedPosition("bubbleY", screen.y) ?: (screen.y * 0.12f).toInt()
        }
        bubble.setOnTouchListener(DragTouch(bubbleParams, bubble, "bubble") { showPanel() })

        // Expanded state: a drag bar + the overlay web page.
        val grip = TextView(ui).apply {
            text = "⠿  JunglerOS · drag here to move"
            gravity = Gravity.CENTER_VERTICAL
            setTextColor(Color.parseColor(FG_MUTED))
            textSize = 10f
        }
        val bar = LinearLayout(ui).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor(INK_2))
            setPadding(dp(10), 0, dp(2), 0)
            addView(grip, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
            addView(barButton("—") { hidePanel() }, LinearLayout.LayoutParams(dp(40), ViewGroup.LayoutParams.MATCH_PARENT))
            addView(barButton("✕") { stopSelf() }, LinearLayout.LayoutParams(dp(40), ViewGroup.LayoutParams.MATCH_PARENT))
        }

        web = WebView(ui)
        Web.configure(web)
        web.settings.textZoom = 100
        web.setBackgroundColor(Color.TRANSPARENT)
        web.webViewClient = object : Web.AssetClient(ui) {
            override fun onPageFinished(view: WebView, url: String?) {
                pageReady = true
                pushCaptureState()
            }
        }
        web.addJavascriptInterface(Bridge(), "Overlay")

        panel = LinearLayout(ui).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(Color.parseColor(INK), dp(4).toFloat(), Color.parseColor(ACCENT_LINE))
            outlineProvider = ViewOutlineProvider.BACKGROUND
            clipToOutline = true
            visibility = View.GONE
            addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(28)))
            addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        }
        panelParams = overlayParams(dp(360), dp(460)).apply { flags = BASE_FLAGS or FLAG_NOT_TOUCHABLE }
        sizePanel()
        grip.setOnTouchListener(DragTouch(panelParams, panel, "panel", null))
        panel.setOnTouchListener { _, e ->
            if (e.actionMasked == MotionEvent.ACTION_OUTSIDE && keyboardOn) applyKeyboard(false)
            false
        }

        return try {
            wm.addView(panel, panelParams)
            wm.addView(bubble, bubbleParams)
            overlayAdded = true
            loadPage()
            true
        } catch (t: Throwable) {
            Log.e(TAG, "addView failed", t)
            runCatching { wm.removeView(panel) }
            toast("JunglerOS can't draw over other apps. Allow “Display over other apps” and try again.")
            false
        }
    }

    private fun overlayParams(w: Int, h: Int) = WindowManager.LayoutParams(
        w, h, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, BASE_FLAGS, PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.TOP or Gravity.START
        // The bubble and panel can go anywhere, beside the camera hole too.
        if (Build.VERSION.SDK_INT >= 30) {
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        } else if (Build.VERSION.SDK_INT >= 28) {
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
    }

    private fun sizePanel() {
        val s = wm.screenSize()
        panelParams.width = min(dp(320), (s.x * 0.92f).toInt())
        panelParams.height = min(dp(480), s.y - dp(16))
        if (!panelPlaced) {
            panelParams.x = savedPosition("panelX", s.x) ?: ((s.x - panelParams.width) / 2)
            panelParams.y = savedPosition("panelY", s.y) ?: ((s.y - panelParams.height) / 2)
            panelPlaced = true
        }
        clampToScreen(panel, panelParams)
    }

    /** Window positions are remembered as fractions of the screen, so they survive rotation. */
    private fun savedPosition(key: String, extent: Int): Int? {
        val f = prefs.getFloat(key, -1f)
        return if (f < 0f) null else (f * extent).toInt()
    }

    private fun savePosition(name: String, p: WindowManager.LayoutParams) {
        val s = wm.screenSize()
        prefs.edit()
            .putFloat("${name}X", p.x.toFloat() / max(1, s.x))
            .putFloat("${name}Y", p.y.toFloat() / max(1, s.y))
            .apply()
    }

    private fun clampToScreen(view: View, p: WindowManager.LayoutParams) {
        val s = wm.screenSize()
        val w = if (p.width > 0) p.width else view.width
        val h = if (p.height > 0) p.height else view.height
        p.x = p.x.coerceIn(0, max(0, s.x - w))
        p.y = p.y.coerceIn(0, max(0, s.y - h))
    }

    private fun loadPage() {
        pageReady = false
        loadedWebVersion = Updater.activeWebVersion(this)
        web.loadUrl(Web.OVERLAY_URL)
    }

    private fun showPanel() {
        if (!overlayAdded) return
        // The app downloaded newer content since the panel loaded: switch to it.
        if (Updater.activeWebVersion(this) != loadedWebVersion) loadPage()
        sizePanel()
        panel.visibility = View.VISIBLE
        panelParams.flags = BASE_FLAGS
        wm.updateViewLayout(panel, panelParams)
        bubble.visibility = View.GONE
        panelOpen = true
        js("JOS.onShown()")
    }

    private fun hidePanel() {
        if (!overlayAdded) return
        if (keyboardOn) applyKeyboard(false)
        panel.visibility = View.GONE
        panelParams.flags = BASE_FLAGS or FLAG_NOT_TOUCHABLE
        wm.updateViewLayout(panel, panelParams)
        bubble.visibility = View.VISIBLE
        clampToScreen(bubble, bubbleParams)
        wm.updateViewLayout(bubble, bubbleParams)
        panelOpen = false
    }

    /** The panel is normally not focusable (so the game keeps its touches); the search box needs the keyboard. */
    private fun applyKeyboard(on: Boolean) {
        if (!overlayAdded || keyboardOn == on) return
        keyboardOn = on
        var flags = if (on) (BASE_FLAGS and FLAG_NOT_FOCUSABLE.inv()) or FLAG_NOT_TOUCH_MODAL or FLAG_WATCH_OUTSIDE_TOUCH else BASE_FLAGS
        if (!panelOpen) flags = flags or FLAG_NOT_TOUCHABLE
        panelParams.flags = flags
        wm.updateViewLayout(panel, panelParams)
        val imm = getSystemService(InputMethodManager::class.java)
        if (on) {
            web.requestFocus()
            main.postDelayed({ imm.showSoftInput(web, 0) }, 150)
        } else {
            imm.hideSoftInputFromWindow(web.windowToken, 0)
            js("JOS.onKeyboardClosed()")
        }
    }

    private fun updateBadge(text: String) {
        if (!overlayAdded) return
        bubbleLabel.text = text
        bubbleLabel.visibility = if (text.isBlank()) View.GONE else View.VISIBLE
    }

    // ------------------------------------------------------------------ screen reading

    private fun startCapture(code: Int, data: Intent) {
        capturer?.release()
        capturer = try {
            ScreenCapturer(this, wm, code, data) { onCaptureStopped() }
        } catch (t: Throwable) {
            Log.e(TAG, "Screen capture failed to start", t)
            toast("Screen reading couldn't start: ${t.message}")
            null
        }
        captureActive = capturer != null
        capturer?.setSparse(scanIntervalMs >= 2000)
        pushCaptureState()
    }

    private fun onCaptureStopped() {
        capturer = null
        captureActive = false
        runCatching { goForeground(withCapture = false) }
        pushCaptureState()
    }

    private fun openCaptureConsent() {
        hidePanel()
        startActivity(Intent(this, CaptureRequestActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun pushCaptureState() {
        js("JOS.onCaptureState(${JSONObject().put("available", capturer != null)})")
    }

    /**
     * Send the current screen (a small JPEG) to the page, which recognises the heroes in it.
     * [hidePanel]: briefly hide the open panel so the screen behind it is visible (manual reads
     * and snapshots). Automatic reads don't hide it; the page skips slots under our windows instead.
     */
    private fun scan(hidePanel: Boolean, snapshot: Boolean) {
        val cap = capturer
        if (cap == null) {
            pushCaptureState()
            return
        }
        val now = SystemClock.uptimeMillis()
        if (scanBusy && now - scanStartedAt < 4000) return // (a stuck read is abandoned after 4 s)
        scanBusy = true
        scanStartedAt = now
        val hide = hidePanel && panelOpen
        if (hide) {
            panel.visibility = View.INVISIBLE
            // Whatever happens to the read, the panel comes back.
            main.postDelayed({ if (panelOpen && panel.visibility == View.INVISIBLE) panel.visibility = View.VISIBLE }, 2500)
        }
        main.postDelayed({
            cap.grab { frame ->
                if (hide && panelOpen) panel.visibility = View.VISIBLE
                scanBusy = false
                if (frame == null) {
                    if (hidePanel || snapshot) js("JOS.onFrame({error: 'No screen image yet, try again'})")
                    return@grab
                }
                val excluded = if (hide) "[]" else excludedRects().toString()
                js(
                    "JOS.onFrame({img:'data:image/jpeg;base64,${frame.base64Jpeg}'," +
                        "w:${frame.width},h:${frame.height},snap:$snapshot,excl:$excluded})",
                )
            }
        }, if (hide) 300L else 0L)
    }

    /** Our own bubble/panel, as screen fractions, so slots under them are skipped. */
    private fun excludedRects(): JSONArray {
        val s = wm.screenSize()
        val pad = dp(4)
        val out = JSONArray()
        for (v in listOf<View>(bubble, panel)) {
            if (!overlayAdded || v.visibility != View.VISIBLE || v.width == 0) continue
            val loc = IntArray(2)
            v.getLocationOnScreen(loc)
            out.put(
                JSONArray()
                    .put((loc[0] - pad).toDouble() / s.x)
                    .put((loc[1] - pad).toDouble() / s.y)
                    .put((loc[0] + v.width + pad).toDouble() / s.x)
                    .put((loc[1] + v.height + pad).toDouble() / s.y),
            )
        }
        return out
    }

    // ------------------------------------------------------------------ page bridge

    private fun js(code: String) {
        if (overlayAdded && pageReady) web.evaluateJavascript("window.JOS && $code", null)
    }

    /** `window.Overlay` in overlay.jsx. Called on a WebView thread, so hop to the main thread. */
    inner class Bridge {
        @JavascriptInterface
        fun scanNow() {
            main.post { scan(hidePanel = true, snapshot = false) }
        }

        @JavascriptInterface
        fun requestSnapshot() {
            main.post { scan(hidePanel = true, snapshot = true) }
        }

        @JavascriptInterface
        fun setAutoScan(on: Boolean, intervalMs: Int) {
            main.post {
                autoScan = on
                scanIntervalMs = intervalMs.coerceIn(300, 60_000).toLong()
                // Slow reads (no draft on screen): pause mirroring in between to save battery.
                capturer?.setSparse(!on || scanIntervalMs >= 2000)
                main.removeCallbacks(autoScanTick)
                main.postDelayed(autoScanTick, if (on) 300L else scanIntervalMs)
            }
        }

        @JavascriptInterface
        fun requestCapture() {
            main.post { openCaptureConsent() }
        }

        @JavascriptInterface
        fun setKeyboard(on: Boolean) {
            main.post { applyKeyboard(on) }
        }

        @JavascriptInterface
        fun collapse() {
            main.post { hidePanel() }
        }

        @JavascriptInterface
        fun openApp() {
            main.post {
                hidePanel()
                startActivity(Intent(this@OverlayService, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }

        @JavascriptInterface
        fun checkForUpdates() {
            main.post {
                hidePanel()
                startActivity(
                    Intent(this@OverlayService, MainActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        .putExtra(MainActivity.EXTRA_CHECK_UPDATES, true),
                )
            }
        }

        @JavascriptInterface
        fun setBadge(text: String) {
            main.post { updateBadge(text) }
        }

        @JavascriptInterface
        fun stop() {
            main.post { stopSelf() }
        }
    }

    // ------------------------------------------------------------------ helpers

    /** Drag a window around; a tap without movement calls [onTap]. */
    private inner class DragTouch(
        private val params: WindowManager.LayoutParams,
        private val window: View,
        private val name: String,
        private val onTap: (() -> Unit)?,
    ) : View.OnTouchListener {
        private val slop = ViewConfiguration.get(ui).scaledTouchSlop
        private var downX = 0f
        private var downY = 0f
        private var startX = 0
        private var startY = 0
        private var dragging = false

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(v: View, e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = e.rawX
                    downY = e.rawY
                    startX = params.x
                    startY = params.y
                    dragging = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX
                    val dy = e.rawY - downY
                    if (!dragging && (abs(dx) > slop || abs(dy) > slop)) dragging = true
                    if (dragging) {
                        params.x = startX + dx.roundToInt()
                        params.y = startY + dy.roundToInt()
                        clampToScreen(window, params)
                        wm.updateViewLayout(window, params)
                    }
                }
                MotionEvent.ACTION_UP -> if (dragging) savePosition(name, params) else onTap?.invoke()
            }
            return true
        }
    }

    private fun barButton(label: String, onClick: () -> Unit) = TextView(ui).apply {
        text = label
        gravity = Gravity.CENTER
        setTextColor(Color.parseColor(FG))
        textSize = 14f
        setOnClickListener { onClick() }
    }

    private fun rounded(fill: Int, radius: Float, stroke: Int) = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = radius
        setStroke(dp(1), stroke)
    }

    private fun dp(v: Int): Int = (v * ui.resources.displayMetrics.density).roundToInt()

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
}
