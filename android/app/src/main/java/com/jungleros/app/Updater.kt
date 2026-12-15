package com.jungleros.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

/**
 * Updates the app from this repo's "android-latest" GitHub release (see .github/workflows/android.yml).
 *
 * - App content (web/: the JunglerOS app, the overlay and the hero recogniser) is downloaded and
 *   used from the next page load: no reinstall.
 * - When the Android code itself changed, the new APK is downloaded and handed to Android's
 *   installer, which asks for one "Update" tap. Data is kept.
 *
 * Each release publishes version.json:
 *   { versionCode, versionName, commit, nativeApi, nativeHash,
 *     web: { version, file, sha256, size }, apk: { file, sha256, size } }
 */
object Updater {

    class Release(
        val versionCode: Int,
        val versionName: String,
        val commit: String,
        val nativeApi: Int,
        val nativeHash: String,
        val webVersion: Int,
        val webFile: String,
        val webSha: String,
        val apkFile: String,
        val apkSha: String,
        val apkSize: Long,
    ) {
        /** The Android part changed since this build: needs an APK install. */
        val needsApk: Boolean get() = nativeHash != BuildConfig.NATIVE_HASH && versionCode > BuildConfig.VERSION_CODE

        /** This build of the app can run that release's content. */
        val webCompatible: Boolean get() = nativeApi <= BuildConfig.NATIVE_API
    }

    sealed class Outcome {
        object UpToDate : Outcome()
        class WebUpdated(val release: Release) : Outcome()
        class ApkAvailable(val release: Release, val webUpdated: Boolean) : Outcome()
        class Failed(val message: String) : Outcome()
    }

    private const val PREFS = "updater"
    private const val AUTO_CHECK_EVERY_MS = 60 * 60 * 1000L
    private val io = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Folder of downloaded content, if it's newer than the content built into this APK. */
    fun activeWebDir(ctx: Context): File? {
        val p = prefs(ctx)
        if (p.getInt("webVersion", 0) <= BuildConfig.VERSION_CODE) return null
        val name = p.getString("webDir", null) ?: return null
        val dir = File(ctx.filesDir, name)
        return if (File(dir, "index.html").isFile && File(dir, "overlay.html").isFile) dir else null
    }

    /** Build number of the content in use. */
    fun activeWebVersion(ctx: Context): Int =
        if (activeWebDir(ctx) != null) prefs(ctx).getInt("webVersion", 0) else BuildConfig.VERSION_CODE

    fun usingDownloadedContent(ctx: Context): Boolean = activeWebDir(ctx) != null

    /** Go back to the content built into the APK. */
    fun resetWeb(ctx: Context) {
        prefs(ctx).edit().remove("webVersion").remove("webDir").commit()
        val app = ctx.applicationContext
        io.execute { cleanup(app, keep = null) }
    }

    fun shouldAutoCheck(ctx: Context): Boolean =
        System.currentTimeMillis() - prefs(ctx).getLong("lastCheck", 0L) > AUTO_CHECK_EVERY_MS

    /** Look for a newer release; newer compatible content is downloaded and applied right away. */
    fun check(ctx: Context, callback: (Outcome) -> Unit) {
        val app = ctx.applicationContext
        io.execute {
            val outcome = try {
                if (prefs(app).getInt("webVersion", 0) in 1..BuildConfig.VERSION_CODE) {
                    // This APK already ships newer content than the last download.
                    prefs(app).edit().remove("webVersion").remove("webDir").commit()
                    cleanup(app, keep = null)
                }
                val release = fetchRelease()
                prefs(app).edit().putLong("lastCheck", System.currentTimeMillis()).apply()
                var webError: String? = null
                var webUpdated = false
                if (release.webCompatible && release.webVersion > activeWebVersion(app)) {
                    try {
                        installWeb(app, release)
                        webUpdated = true
                    } catch (t: Throwable) {
                        webError = t.message ?: "content update failed"
                    }
                }
                when {
                    release.needsApk -> Outcome.ApkAvailable(release, webUpdated)
                    webError != null -> Outcome.Failed(webError)
                    webUpdated -> Outcome.WebUpdated(release)
                    else -> Outcome.UpToDate
                }
            } catch (t: Throwable) {
                Outcome.Failed(t.message ?: t.javaClass.simpleName)
            }
            main.post { callback(outcome) }
        }
    }

    /** The latest APK, for the browser (when the in-app install can't finish). */
    const val APK_NAME = "JunglerOS.apk"

    fun openApkInBrowser(ctx: Context): Boolean = runCatching {
        ctx.startActivity(
            Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.UPDATE_BASE + APK_NAME)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }.isSuccess

    /** Download the release APK and hand it to Android's installer. [done] gets an error message, or null. */
    fun downloadAndInstall(ctx: Context, release: Release, progress: (Int) -> Unit, done: (String?) -> Unit) {
        val app = ctx.applicationContext
        io.execute {
            val error = try {
                val apk = File(app.cacheDir, "updates/JunglerOS-${release.versionCode}.apk")
                download(BuildConfig.UPDATE_BASE + release.apkFile, apk, release.apkSha, release.apkSize, progress)
                install(app, apk)
                null
            } catch (t: Throwable) {
                t.message ?: "update failed"
            }
            main.post { done(error) }
        }
    }

    // ------------------------------------------------------------------ internals

    private fun fetchRelease(): Release {
        val text = httpGet(BuildConfig.UPDATE_BASE + "version.json").use { it.bufferedReader().readText() }
        val json = JSONObject(text)
        val web = json.getJSONObject("web")
        val apk = json.getJSONObject("apk")
        return Release(
            versionCode = json.getInt("versionCode"),
            versionName = json.optString("versionName"),
            commit = json.optString("commit"),
            nativeApi = json.optInt("nativeApi", 1),
            nativeHash = json.optString("nativeHash"),
            webVersion = web.getInt("version"),
            webFile = web.getString("file"),
            webSha = web.getString("sha256"),
            apkFile = apk.getString("file"),
            apkSha = apk.getString("sha256"),
            apkSize = apk.optLong("size"),
        )
    }

    /** GET with redirects followed by hand (GitHub sends release files from another host). */
    private fun httpGet(url: String): InputStream {
        var target = URL(url)
        repeat(6) {
            val c = (target.openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", "JunglerOS-Android/${BuildConfig.VERSION_NAME}")
                setRequestProperty("Cache-Control", "no-cache")
            }
            val code = c.responseCode
            if (code in 300..399) {
                val location = c.getHeaderField("Location") ?: throw IOException("Bad redirect from the update server")
                c.disconnect()
                target = URL(target, location)
                return@repeat
            }
            if (code != 200) {
                c.disconnect()
                throw IOException(if (code == 404) "No update has been published yet" else "Update server answered $code")
            }
            return c.inputStream
        }
        throw IOException("Too many redirects from the update server")
    }

    private fun download(url: String, dest: File, sha256: String, size: Long = 0L, progress: ((Int) -> Unit)? = null) {
        dest.parentFile?.mkdirs()
        val md = MessageDigest.getInstance("SHA-256")
        httpGet(url).use { input ->
            dest.outputStream().use { out ->
                val buf = ByteArray(64 * 1024)
                var total = 0L
                var lastPct = -1
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    out.write(buf, 0, n)
                    md.update(buf, 0, n)
                    total += n
                    if (progress != null && size > 0) {
                        val pct = (total * 100 / size).toInt().coerceIn(0, 100)
                        if (pct != lastPct) {
                            lastPct = pct
                            main.post { progress(pct) }
                        }
                    }
                }
            }
        }
        val got = md.digest().joinToString("") { "%02x".format(it) }
        if (!got.equals(sha256, ignoreCase = true)) {
            dest.delete()
            throw IOException("The download was damaged, try again")
        }
    }

    private fun installWeb(ctx: Context, r: Release) {
        val zip = File(ctx.cacheDir, "updates/web-${r.webVersion}.zip")
        download(BuildConfig.UPDATE_BASE + r.webFile, zip, r.webSha)
        val name = "web_ota_${r.webVersion}"
        val tmp = File(ctx.filesDir, "$name.tmp")
        tmp.deleteRecursively()
        tmp.mkdirs()
        val root = tmp.canonicalPath + File.separator
        try {
            ZipInputStream(zip.inputStream().buffered()).use { zin ->
                while (true) {
                    val entry = zin.nextEntry ?: break
                    val out = File(tmp, entry.name)
                    if (!out.canonicalPath.startsWith(root)) throw IOException("The update contains a bad file name")
                    if (entry.isDirectory) {
                        out.mkdirs()
                    } else {
                        out.parentFile?.mkdirs()
                        out.outputStream().use { zin.copyTo(it) }
                    }
                }
            }
            if (!File(tmp, "index.html").isFile || !File(tmp, "overlay.html").isFile) throw IOException("The update is incomplete")
            val dir = File(ctx.filesDir, name)
            dir.deleteRecursively()
            if (!tmp.renameTo(dir)) throw IOException("Couldn't save the update")
        } catch (t: Throwable) {
            tmp.deleteRecursively()
            throw t
        } finally {
            zip.delete()
        }
        prefs(ctx).edit().putInt("webVersion", r.webVersion).putString("webDir", name).commit()
        cleanup(ctx, keep = name)
    }

    private fun cleanup(ctx: Context, keep: String?) {
        ctx.filesDir.listFiles()?.forEach { f ->
            if (f.name.startsWith("web_ota_") && f.name != keep) f.deleteRecursively()
        }
    }

    private fun install(ctx: Context, apk: File) {
        val installer = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(ctx.packageName)
            // After the first in-app update, later ones can go through without a prompt (Android 12+).
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val sessionId = installer.createSession(params)
        installer.openSession(sessionId).use { session ->
            session.openWrite("JunglerOS.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val result = PendingIntent.getBroadcast(ctx, sessionId, Intent(ctx, InstallResultReceiver::class.java), flags)
            session.commit(result.intentSender)
        }
        apk.delete()
    }
}
