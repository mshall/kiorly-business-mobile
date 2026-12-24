package com.kiorly.documentcapture.android

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentSender

/**
 * The only seam to Google Play services. Two implementations exist and exactly one is compiled (see build.gradle):
 *  - src/gms/kotlin  GmsScannerBackend: ML Kit Document Scanner (play-gms flavour only)
 *  - src/stub/kotlin StubScannerBackend: no Google code at all (Huawei, App Store, web, unset flavour)
 */
interface ScannerBackend {
  /** true only in the compiled-with-GMS flavour. */
  val isGms: Boolean

  /** ConnectionResult code of Google Play services, or -1 when not applicable. */
  fun playServicesStatus(context: Context): Int

  /** "YES", "NO" or "UNKNOWN". UNKNOWN when the platform or the API cannot tell (API < 23, scanner not an optional module). */
  suspend fun componentAvailable(context: Context): String

  /** Urgent install with progress. Returns a terminal state: ALREADY_INSTALLED, COMPLETED, FAILED, CANCELED. */
  suspend fun installComponent(context: Context, onProgress: (state: String, bytesDownloaded: Long, totalBytes: Long) -> Unit): String

  /** Background install (Play services decides timing, normally idle and Wi-Fi). Best effort. */
  suspend fun deferInstall(context: Context)

  /** Throws ScannerFailure. */
  suspend fun startScanIntent(activity: Activity, options: ScanOptions): IntentSender

  /** Throws ScannerFailure. */
  fun parseResult(data: Intent?): ParsedScan
}

data class ScanOptions(val pageLimit: Int, val galleryImport: Boolean, val scannerMode: String, val formats: List<String>)

/** Source URIs as strings. The module copies them into app-private temp files; it never keeps these URIs. */
data class ParsedScan(val pageUris: List<String>, val pdfUri: String?)

/** `code` is one of the bridge error codes: UNSUPPORTED, PLAY_SERVICES_UNAVAILABLE, COMPONENT_UNAVAILABLE, NETWORK, INTERNAL. Never carries document content. */
class ScannerFailure(val code: String) : Exception(code)
