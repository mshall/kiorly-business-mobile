package com.kiorly.documentcapture.android

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentSender

/**
 * Compiled in every flavour except `play-gms`. Contains NO Google class reference (a guard test greps this folder).
 * Every scanner call reports PLAY_SERVICES_UNAVAILABLE; raw camera and file import still work (they use system intents only).
 */
class StubScannerBackend : ScannerBackend {
  override val isGms: Boolean = false
  override fun playServicesStatus(context: Context): Int = -1
  override suspend fun componentAvailable(context: Context): String = "UNKNOWN"
  override suspend fun installComponent(context: Context, onProgress: (String, Long, Long) -> Unit): String = "FAILED"
  override suspend fun deferInstall(context: Context) = Unit
  override suspend fun startScanIntent(activity: Activity, options: ScanOptions): IntentSender = throw ScannerFailure("PLAY_SERVICES_UNAVAILABLE")
  override fun parseResult(data: Intent?): ParsedScan = throw ScannerFailure("PLAY_SERVICES_UNAVAILABLE")
}

object ScannerBackendFactory {
  fun create(): ScannerBackend = StubScannerBackend()
}
