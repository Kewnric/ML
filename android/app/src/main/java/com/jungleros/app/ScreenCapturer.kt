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
import android.util.Base64
import android.util.Log
import android.view.WindowManager
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import kotlin.math.roundToInt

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
 * Mirrors the screen into a small ImageReader and hands out the latest frame as a JPEG.
 *
 * In [sparse] mode (used when no draft is on screen, e.g. during the match) mirroring is
 * paused between grabs, so the phone isn't composing an extra copy of the game every frame.
 */
class ScreenCapturer(
    context: Context,
    private val windowManager: WindowManager,
    resultCode: Int,
    resultData: Intent,
    private val onStopped: () -> Unit,
) {
    class Frame(val base64Jpeg: String, val width: Int, val height: Int)

    companion object {
        private const val TAG = "JunglerOS"

        // Ban icons are ~40 px across at this size: plenty for recognition, cheap to encode.
        private const val MAX_SIDE = 1280
        private const val JPEG_QUALITY = 82
        private const val FRESH_FRAME_TIMEOUT_MS = 450L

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

    // Everything below is only touched on the capture thread.
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var latest: Image? = null
    private var width = 0
    private var height = 0
    private var attached = true
    private var sparse = false
    private var waiting: ((Frame?) -> Unit)? = null
    private val waitTimeout = Runnable { waiting?.let { cb -> waiting = null; deliver(cb) } }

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

    /** Pause mirroring between grabs (true) or keep it running for fast, frequent grabs (false). */
    fun setSparse(on: Boolean) {
        handler.post {
            if (released) return@post
            sparse = on
            if (!on && !attached) attach()
        }
    }

    /** Calls back on the main thread with the current screen as a JPEG, or null if there is none. */
    fun grab(callback: (Frame?) -> Unit) {
        if (released) {
            callback(null)
            return
        }
        handler.post {
            if (released) {
                main.post { callback(null) }
                return@post
            }
            try {
                followRotation()
            } catch (t: Throwable) {
                Log.w(TAG, "Resize failed", t)
            }
            // A previous grab still waiting for a fresh frame: answer it with what we have.
            waiting?.let { old ->
                waiting = null
                handler.removeCallbacks(waitTimeout)
                main.post { old(null) }
            }
            if (attached) {
                deliver(callback)
            } else {
                // Mirroring was paused: resume and wait for a new frame so it isn't stale.
                attach()
                waiting = callback
                handler.postDelayed(waitTimeout, FRESH_FRAME_TIMEOUT_MS)
            }
        }
    }

    fun release() {
        if (released) return
        released = true
        runCatching { projection.stop() }
        handler.post {
            handler.removeCallbacks(waitTimeout)
            waiting?.let { cb -> main.post { cb(null) } }
            waiting = null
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

    private fun deliver(callback: (Frame?) -> Unit) {
        val frame = try {
            latest?.let { encode(it) }
        } catch (t: Throwable) {
            Log.w(TAG, "Frame encode failed", t)
            null
        }
        if (sparse) detach()
        main.post { callback(frame) }
    }

    private fun attach() {
        display?.surface = reader?.surface
        attached = true
    }

    private fun detach() {
        display?.surface = null
        attached = false
    }

    /**
     * The mirror's size: the screen scaled down, keeping its shape. Each side is rounded to the nearest even number:
     * cutting 1220 * 0.472 = 575.8 down to 574 changed the shape, so Android drew the screen 2 px narrower with black
     * edges, and every icon sat a few pixels off where the overlay looks for it.
     */
    private fun captureSize(): Point {
        val s = windowManager.screenSize()
        val scale = minOf(1f, MAX_SIDE.toFloat() / maxOf(s.x, s.y))
        val even = { v: Float -> maxOf(2, (v / 2f).roundToInt() * 2) }
        return Point(even(s.x * scale), even(s.y * scale))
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
                waiting?.let { cb ->
                    waiting = null
                    handler.removeCallbacks(waitTimeout)
                    deliver(cb)
                }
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
        if (attached) vd.surface = r.surface
        old?.close()
    }

    private fun encode(image: Image): Frame {
        val bitmap = toBitmap(image)
        val out = ByteArrayOutputStream(96 * 1024)
        bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, out)
        val frame = Frame(Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP), bitmap.width, bitmap.height)
        bitmap.recycle()
        return frame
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
