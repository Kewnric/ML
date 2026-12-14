package com.jungleros.app

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

/**
 * Both WebViews (the full app and the in-game panel) load the bundled pages from the
 * same https origin, so they share one localStorage: the matchup database you edit in
 * the app is the one the overlay reads.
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
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            loader.shouldInterceptRequest(request.url)

        // Stay on the bundled pages.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.url.host != HOST
    }
}
