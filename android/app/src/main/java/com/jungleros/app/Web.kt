package com.jungleros.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.net.URLConnection

/**
 * Both WebViews (the full app and the in-game panel) load the pages from the same https
 * origin, so they share one localStorage: the matchup database you edit in the app is the
 * one the overlay reads.
 *
 * The pages come from the newest downloaded update (see Updater) when there is one, and
 * from the copy built into the APK otherwise. The URL is the same either way, so saved
 * data is kept across updates.
 */
object Web {
    private const val HOST = "appassets.androidplatform.net"
    const val APP_URL = "https://$HOST/assets/web/index.html"
    const val OVERLAY_URL = "https://$HOST/assets/web/overlay.html"

    @SuppressLint("SetJavaScriptEnabled")
    fun configure(web: WebView) {
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
    }

    open class AssetClient(context: Context) : WebViewClient() {
        private val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/web/", UpdatedContentHandler(context.applicationContext))
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            loader.shouldInterceptRequest(request.url)

        // The app's own pages load here. A link you tap to anywhere else (a hero wiki, GitHub) opens in the browser:
        // before, it did nothing at all.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (url.host == HOST) return false
            val web = url.scheme == "http" || url.scheme == "https" || url.scheme == "mailto"
            if (web && request.isForMainFrame && request.hasGesture()) {
                runCatching { view.context.startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            }
            return true
        }
    }

    /** Serves web/ files from the downloaded update; returns null to fall back to the built-in copy. */
    private class UpdatedContentHandler(private val context: Context) : WebViewAssetLoader.PathHandler {
        // Chosen when a page loads, so one page never mixes files from two versions.
        @Volatile private var dir: File? = null

        override fun handle(path: String): WebResourceResponse? {
            if (path.endsWith(".html")) dir = Updater.activeWebDir(context)
            val root = dir ?: return null
            val file = File(root, path)
            if (!file.canonicalPath.startsWith(root.canonicalPath + File.separator) || !file.isFile) return null
            val mime = mimeType(path)
            val encoding = if (mime.startsWith("text/") || mime.endsWith("javascript") || mime.endsWith("json")) "utf-8" else null
            return try {
                WebResourceResponse(mime, encoding, file.inputStream())
            } catch (_: Exception) {
                null
            }
        }

        private fun mimeType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
            "html" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            else -> URLConnection.guessContentTypeFromName(path) ?: "application/octet-stream"
        }
    }
}
