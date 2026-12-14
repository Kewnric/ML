package com.jungleros.app

import android.graphics.Bitmap
import android.graphics.Rect
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject

/** On-device text recognition (ML Kit with the model bundled in the APK, so it works offline). */
class TextScanner {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    /**
     * Calls back on the main thread with
     * `{w, h, lines: [{t, b: [x0, y0, x1, y1], w: [{t, b}]}]}`,
     * boxes given as 0..1 fractions of the frame, or null if recognition failed.
     */
    fun scan(bitmap: Bitmap, callback: (JSONObject?) -> Unit) {
        val w = bitmap.width.toDouble()
        val h = bitmap.height.toDouble()
        recognizer.process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener { text ->
                val lines = JSONArray()
                for (block in text.textBlocks) {
                    for (line in block.lines) {
                        val lineBox = line.boundingBox ?: continue
                        val words = JSONArray()
                        for (element in line.elements) {
                            val wordBox = element.boundingBox ?: continue
                            words.put(JSONObject().put("t", element.text).put("b", fractions(wordBox, w, h)))
                        }
                        lines.put(JSONObject().put("t", line.text).put("b", fractions(lineBox, w, h)).put("w", words))
                    }
                }
                callback(JSONObject().put("w", bitmap.width).put("h", bitmap.height).put("lines", lines))
            }
            .addOnFailureListener { callback(null) }
    }

    fun close() = recognizer.close()

    private fun fractions(r: Rect, w: Double, h: Double): JSONArray =
        JSONArray().put(round4(r.left / w)).put(round4(r.top / h)).put(round4(r.right / w)).put(round4(r.bottom / h))

    private fun round4(v: Double): Double = Math.round(v.coerceIn(0.0, 1.0) * 10000.0) / 10000.0
}
