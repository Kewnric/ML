package com.jungleros.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.IntentCompat

/** Result of an in-app APK update: shows Android's "Update?" confirmation when it is needed. */
class InstallResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(confirm)
            }
            PackageInstaller.STATUS_SUCCESS -> Unit // Android restarts us as the new version.
            PackageInstaller.STATUS_FAILURE_ABORTED ->
                Toast.makeText(context, "Update cancelled", Toast.LENGTH_SHORT).show()
            else -> {
                val why = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "unknown error"
                Toast.makeText(context, "Update failed: $why", Toast.LENGTH_LONG).show()
                notifyBrowserDownload(context, why)
            }
        }
    }

    /** The install didn't go through (storage, a blocked install): the same APK from the browser installs over this one. */
    private fun notifyBrowserDownload(context: Context, why: String) {
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("updates", "App updates", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(
            context, 4, Intent(Intent.ACTION_VIEW, Uri.parse(BuildConfig.UPDATE_BASE + Updater.APK_NAME)),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, "updates")
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("JunglerOS update didn't install")
            .setContentText("Tap to download it in your browser, then open the file.")
            .setStyle(NotificationCompat.BigTextStyle().bigText("$why\n\nTap to download it in your browser, then open the file: it installs over this one and keeps your matchups."))
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        runCatching { nm.notify(78, notification) }
    }
}

/** After an update installs, Android closes the app: offer a one-tap way back in. */
class UpdatedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("updates", "App updates", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(
            context, 3, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, "updates")
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("JunglerOS updated to ${BuildConfig.VERSION_NAME}")
            .setContentText("Tap to open")
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        runCatching { nm.notify(77, notification) }
    }
}
