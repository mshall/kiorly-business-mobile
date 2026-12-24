package com.kiorly.documentcapture.android

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.os.Build
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.OptionalModuleApi
import com.google.android.gms.common.moduleinstall.InstallStatusListener
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate
import com.google.android.gms.tasks.Task
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.documentscanner.GmsDocumentScanner
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine

/**
 * Google ML Kit Document Scanner backend. Compiled ONLY in the `play-gms` flavour (src/gms is added to the source set by build.gradle).
 * Status: written against the official Android page (https://developers.google.com/ml-kit/vision/doc-scanner/android) and the Play services
 * module-install guide. NOT compiled and NOT run on a device in the session that wrote it (no Android toolchain): UNVERIFIED until a Gradle build and a
 * physical-device run (DC-14).
 */
class GmsScannerBackend : ScannerBackend {
  override val isGms: Boolean = true

  override fun playServicesStatus(context: Context): Int = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)

  private fun buildScanner(o: ScanOptions): GmsDocumentScanner {
    val formats = o.formats.map { if (it == "PDF") GmsDocumentScannerOptions.RESULT_FORMAT_PDF else GmsDocumentScannerOptions.RESULT_FORMAT_JPEG }.distinct().ifEmpty { listOf(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG) }
    val mode = when (Logic.safeScannerMode(o.scannerMode)) {
      "FULL" -> GmsDocumentScannerOptions.SCANNER_MODE_FULL
      "BASE_WITH_FILTER" -> GmsDocumentScannerOptions.SCANNER_MODE_BASE_WITH_FILTER
      else -> GmsDocumentScannerOptions.SCANNER_MODE_BASE
    }
    val options = GmsDocumentScannerOptions.Builder()
      .setGalleryImportAllowed(o.galleryImport)
      .setPageLimit(Logic.clampPageLimit(o.pageLimit))
      .setResultFormats(formats.first(), *formats.drop(1).toIntArray())
      .setScannerMode(mode)
      .build()
    return GmsDocumentScanning.getClient(options)
  }

  private suspend fun <T> Task<T>.awaitTask(): T = suspendCoroutine { c ->
    addOnSuccessListener { c.resume(it) }
    addOnFailureListener { c.resumeWithException(it) }
    addOnCanceledListener { c.resumeWithException(ScannerFailure("INTERNAL")) }
  }

  private fun optionalModule(): OptionalModuleApi? =
    buildScanner(ScanOptions(1, false, "BASE", listOf("JPEG"))) as? OptionalModuleApi

  override suspend fun componentAvailable(context: Context): String {
    if (Build.VERSION.SDK_INT < Logic.MODULE_INSTALL_MIN_API) return "UNKNOWN"
    val api = optionalModule() ?: return "UNKNOWN"
    return try {
      if (ModuleInstall.getClient(context).areModulesAvailable(api).awaitTask().areModulesAvailable()) "YES" else "NO"
    } catch (e: Exception) { "UNKNOWN" }
  }

  override suspend fun installComponent(context: Context, onProgress: (String, Long, Long) -> Unit): String {
    if (Build.VERSION.SDK_INT < Logic.MODULE_INSTALL_MIN_API) return "FAILED"
    val api = optionalModule() ?: return "FAILED"
    val client = ModuleInstall.getClient(context)
    return suspendCoroutine { c ->
      var done = false
      fun finish(state: String) { if (!done) { done = true; c.resume(state) } }
      val listener = object : InstallStatusListener {
        override fun onInstallStatusUpdated(update: ModuleInstallStatusUpdate) {
          val info = update.progressInfo
          val state = when (update.installState) {
            ModuleInstallStatusUpdate.InstallState.STATE_PENDING -> "PENDING"
            ModuleInstallStatusUpdate.InstallState.STATE_DOWNLOADING -> "DOWNLOADING"
            ModuleInstallStatusUpdate.InstallState.STATE_INSTALLING -> "INSTALLING"
            ModuleInstallStatusUpdate.InstallState.STATE_COMPLETED -> "COMPLETED"
            ModuleInstallStatusUpdate.InstallState.STATE_CANCELED -> "CANCELED"
            ModuleInstallStatusUpdate.InstallState.STATE_FAILED -> "FAILED"
            else -> "UNKNOWN"
          }
          onProgress(state, info?.bytesDownloaded ?: 0L, info?.totalBytesToDownload ?: 0L)
          if (state == "COMPLETED" || state == "CANCELED" || state == "FAILED") { client.unregisterListener(this); finish(state) }
        }
      }
      val request = ModuleInstallRequest.newBuilder().addApi(api).setListener(listener).build()
      client.installModules(request)
        .addOnSuccessListener { if (it.areModulesAlreadyInstalled()) { client.unregisterListener(listener); finish("ALREADY_INSTALLED") } }
        .addOnFailureListener { client.unregisterListener(listener); finish("FAILED") }
    }
  }

  override suspend fun deferInstall(context: Context) {
    if (Build.VERSION.SDK_INT < Logic.MODULE_INSTALL_MIN_API) return
    val api = optionalModule() ?: return
    try { ModuleInstall.getClient(context).deferredInstall(api).awaitTask() } catch (_: Exception) { /* best effort */ }
  }

  private fun map(e: Throwable): ScannerFailure = when {
    e is ScannerFailure -> e
    e is MlKitException && e.errorCode == MlKitException.UNSUPPORTED -> ScannerFailure("UNSUPPORTED")
    e is MlKitException && e.errorCode == MlKitException.NETWORK_ISSUE -> ScannerFailure("NETWORK")
    e is ApiException && e.statusCode == CommonStatusCodes.NETWORK_ERROR -> ScannerFailure("NETWORK")
    e is ApiException -> ScannerFailure("PLAY_SERVICES_UNAVAILABLE")
    else -> ScannerFailure("INTERNAL")
  }

  override suspend fun startScanIntent(activity: Activity, options: ScanOptions): IntentSender =
    try { buildScanner(options).getStartScanIntent(activity).awaitTask() } catch (e: Exception) { throw map(e) }

  override fun parseResult(data: Intent?): ParsedScan {
    val result = GmsDocumentScanningResult.fromActivityResultIntent(data) ?: throw ScannerFailure("INTERNAL")
    return ParsedScan(
      pageUris = result.pages?.map { it.imageUri.toString() } ?: emptyList(),
      pdfUri = result.pdf?.uri?.toString(),
    )
  }
}

object ScannerBackendFactory {
  fun create(): ScannerBackend = GmsScannerBackend()
}
