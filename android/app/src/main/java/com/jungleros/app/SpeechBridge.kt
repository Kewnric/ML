package com.jungleros.app

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject

/**
 * Voice control for the web page. Android's WebView has no Web Speech API, so the page's SpeechRecognition
 * (src/lib/android.js) asks this class to listen with Android's own speech recognizer and gets the same kind of
 * events back through window.__josSpeech: start, result (interim or final), error, end.
 *
 * MainActivity gets the microphone permission before calling [start]. Everything here runs on the main thread.
 * Each listen is one short session, like the browser's: the page starts the next one when a session ends.
 */
class SpeechBridge(private val activity: Activity, private val web: WebView) {
    private class Request(val id: Int, val lang: String, val partial: Boolean, val max: Int, val phrases: ArrayList<String>)

    private var recognizer: SpeechRecognizer? = null
    private var current: Request? = null // the session listening now
    private var waiting: Request? = null // asked for while the app was in the background
    private var paused = false

    fun available(): Boolean = SpeechRecognizer.isRecognitionAvailable(activity)

    fun start(id: Int, lang: String, partial: Boolean, max: Int, phrasesJson: String) {
        val phrases = ArrayList<String>()
        runCatching {
            val list = JSONArray(phrasesJson)
            for (i in 0 until list.length()) phrases.add(list.getString(i))
        }
        val request = Request(id, lang, partial, max.coerceIn(1, 10), phrases)
        // A new session replaces any older one; the page already ignores the older one's events.
        current?.let { cancelSession(it) }
        waiting?.let { waiting = null; send(it.id, "end") }
        if (paused) waiting = request else begin(request)
    }

    /** Stop listening and give the result for what was said so far. */
    fun stop(id: Int) {
        if (current?.id == id) recognizer?.stopListening()
        else if (waiting?.id == id) { waiting = null; send(id, "end") }
    }

    /** Stop listening and throw away what was said. */
    fun cancel(id: Int) {
        current?.takeIf { it.id == id }?.let { cancelSession(it) }
        if (waiting?.id == id) { waiting = null; send(id, "end") }
    }

    /** The microphone permission was refused. */
    fun denied(id: Int) {
        send(id, "error", JSONObject().put("error", "not-allowed"))
        send(id, "end")
    }

    /** The app went to the background: Android won't let it listen there, so hold any new session until it's back. */
    fun pause() {
        paused = true
        current?.let { cancelSession(it) }
    }

    fun resume() {
        paused = false
        waiting?.let { waiting = null; begin(it) }
    }

    fun destroy() {
        recognizer?.destroy()
        recognizer = null
        current = null
        waiting = null
    }

    private fun begin(request: Request) {
        if (!available()) {
            send(request.id, "error", JSONObject().put("error", "service-not-allowed"))
            send(request.id, "end")
            return
        }
        // A fresh recognizer for every session, so late callbacks from the last one can't land in this one.
        recognizer?.destroy()
        val rec = SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer = rec
        current = request
        rec.setRecognitionListener(Listener(request))
        try {
            rec.startListening(intentFor(request))
        } catch (e: Exception) {
            send(request.id, "error", JSONObject().put("error", "audio-capture"))
            endSession(request)
        }
    }

    private fun intentFor(r: Request) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        if (r.lang.isNotBlank()) putExtra(RecognizerIntent.EXTRA_LANGUAGE, r.lang)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, r.partial)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, r.max)
        putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.packageName)
        // Hero names, so recognizers that support it lean towards them (Android 13 and later).
        if (Build.VERSION.SDK_INT >= 33 && r.phrases.isNotEmpty()) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, r.phrases)
    }

    private fun cancelSession(r: Request) {
        recognizer?.cancel()
        endSession(r)
    }

    private fun endSession(r: Request) {
        if (current === r) {
            current = null
            recognizer?.destroy()
            recognizer = null
        }
        send(r.id, "end")
    }

    private inner class Listener(private val r: Request) : RecognitionListener {
        private val live get() = current === r

        override fun onReadyForSpeech(params: Bundle?) {
            if (live) send(r.id, "start")
        }

        override fun onPartialResults(results: Bundle?) {
            if (live && r.partial) sendResult(results, final = false)
        }

        override fun onResults(results: Bundle?) {
            if (!live) return
            sendResult(results, final = true)
            endSession(r)
        }

        override fun onError(error: Int) {
            if (!live) return
            send(r.id, "error", JSONObject().put("error", errorName(error)).put("code", error))
            endSession(r)
        }

        private fun sendResult(results: Bundle?, final: Boolean) {
            val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty().filter { it.isNotBlank() }
            if (texts.isEmpty()) return
            val scores = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
            val alternatives = JSONArray()
            texts.forEachIndexed { i, text ->
                val score = scores?.getOrNull(i)?.takeIf { it >= 0f } ?: 0f
                alternatives.put(JSONObject().put("transcript", text).put("confidence", score.toDouble()))
            }
            send(r.id, "result", JSONObject().put("final", final).put("alternatives", alternatives))
        }

        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    // Android's error codes, as the browser's speech recognition names them (the page already knows those).
    private fun errorName(code: Int) = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no-speech"
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER,
        11 /* ERROR_SERVER_DISCONNECTED */, 10 /* ERROR_TOO_MANY_REQUESTS */ -> "network"
        SpeechRecognizer.ERROR_AUDIO -> "audio-capture"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "not-allowed"
        12 /* ERROR_LANGUAGE_NOT_SUPPORTED */, 13 /* ERROR_LANGUAGE_UNAVAILABLE */ -> "language-not-supported"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
        else -> "aborted"
    }

    private fun send(id: Int, type: String, event: JSONObject = JSONObject()) {
        event.put("id", id).put("type", type)
        web.evaluateJavascript("window.__josSpeech&&window.__josSpeech($event)", null)
    }
}
