package com.jungleros.app

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Log
import android.view.WindowManager
import java.nio.ByteBuffer

/** Full size of the screen in its current rotation, in pixels. */
fun WindowManager.screenSize(): Point =
    if (Build.VERSION.SDK_INT >= 30) {
        val b = currentWindowMetrics.bounds
        Point(b.width(), b.height())
    } else {
        Point().also {
            @Suppress("DEPRECATION")
            defaultDisplay.getRealSize(it)
        }
    }

/**
 * Mirrors the screen into an ImageReader and hands out the most recent frame as a Bitmap.
 * Frames are only converted when asked for, so between scans it costs almost nothing.
 */
class ScreenCapturer(
    context: Context,
    private val windowManager: WindowManager,
    resultCode: Int,
    resultData: Intent,
    private val onStopped: () -> Unit,
) {
    companion object {
        private const val TAG = "JunglerOS"

        // Text recognition doesn't need more than this; smaller frames are faster.
        private const val MAX_SIDE = 1920

        /** The system "Start recording or casting?" dialog. Whole screen only, since the overlay sits on top of the game. */
        fun consentIntent(context: Context): Intent {
            val mpm = context.getSystemService(MediaProjectionManager::class.java)
            return if (Build.VERSION.SDK_INT >= 34) {
                mpm.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
            } else {
                mpm.createScreenCaptureIntent()
            }
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val thread = HandlerThread("jos-capture").also { it.start() }
    private val handler = Handler(thread.looper)
    private val densityDpi = context.resources.displayMetrics.densityDpi
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var latest: Image? = null // only touched on the capture thread
    private var width = 0
    private var height = 0

    @Volatile
    private var released = false
    private val projection: MediaProjection

    init {
        val mpm = context.getSystemService(MediaProjectionManager::class.java)
        projection = mpm.getMediaProjection(resultCode, resultData)
            ?: throw IllegalStateException("Screen capture permission was not granted")
        projection.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() {
                main.post {
                    if (!released) {
                        release()
                        onStopped()
                    }
                }
            }
        }, handler)
        val size = captureSize()
        val r = newReader(size.x, size.y)
        display = projection.createVirtualDisplay(
            "JunglerOS", size.x, size.y, densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, handler,
        )
    }

    /** Calls back on the main thread with a copy of the latest frame, or null if there is none yet. */
    fun grab(callback: (Bitmap?) -> Unit) {
        if (released) {
            callback(null)
            return
        }
        handler.post {
            val bitmap = try {
                followRotation()
                latest?.let { toBitmap(it) }
            } catch (t: Throwable) {
                Log.w(TAG, "Frame grab failed", t)
                null
            }
            main.post { callback(bitmap) }
        }
    }

    fun release() {
        if (released) return
        released = true
        runCatching { projection.stop() }
        handler.post {
            runCatching { display?.release() }
            display = null
            latest?.close()
            latest = null
            reader?.setOnImageAvailableListener(null, null)
            runCatching { reader?.close() }
            reader = null
            thread.quitSafely()
        }
    }

    private fun captureSize(): Point {
        val s = windowManager.screenSize()
        val scale = minOf(1f, MAX_SIDE.toFloat() / maxOf(s.x, s.y))
        return Point(((s.x * scale).toInt() / 2) * 2, ((s.y * scale).toInt() / 2) * 2)
    }

    private fun newReader(w: Int, h: Int): ImageReader {
        val r = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 3)
        r.setOnImageAvailableListener({ source ->
            if (source !== reader) return@setOnImageAvailableListener
            val image = try {
                source.acquireLatestImage()
            } catch (e: IllegalStateException) {
                null
            }
            if (image != null) {
                latest?.close()
                latest = image
            }
        }, handler)
        reader = r
        width = w
        height = h
        return r
    }

    /** If the phone rotated (e.g. our app was portrait, the game is landscape), resize the mirror to match. */
    private fun followRotation() {
        val size = captureSize()
        if (size.x == width && size.y == height) return
        val vd = display ?: return
        val old = reader
        old?.setOnImageAvailableListener(null, null)
        latest?.close()
        latest = null
        val r = newReader(size.x, size.y)
        vd.resize(size.x, size.y, densityDpi)
        vd.surface = r.surface
        old?.close()
    }

    private fun toBitmap(image: Image): Bitmap {
        val plane = image.planes[0]
        val rowPixels = plane.rowStride / plane.pixelStride
        val buffer = plane.buffer.apply { rewind() }
        val needed = rowPixels * image.height * 4
        // Some devices leave the last row unpadded; copy into a full-size buffer in that case.
        val source: ByteBuffer = if (buffer.remaining() >= needed) {
            buffer
        } else {
            ByteBuffer.allocateDirect(needed).apply {
                put(buffer)
                rewind()
            }
        }
        val padded = Bitmap.createBitmap(rowPixels, image.height, Bitmap.Config.ARGB_8888)
        padded.copyPixelsFromBuffer(source)
        if (rowPixels == image.width) return padded
        val cropped = Bitmap.createBitmap(padded, 0, 0, image.width, image.height)
        padded.recycle()
        return cropped
    }
}
