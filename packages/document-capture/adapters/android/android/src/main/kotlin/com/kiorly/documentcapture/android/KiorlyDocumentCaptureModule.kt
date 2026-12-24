package com.kiorly.documentcapture.android

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Expo module `KiorlyDocumentCaptureAndroid`. Thin: decisions live in Logic.kt, Google code behind ScannerBackend, files in TempStore.
 * Nothing runs at app start: the backend is created on the first call (lazy), the module has no OnCreate work.
 * No document content, file names or URIs are logged or put into events or error messages.
 *
 * Status: written without a compiler (no Android toolchain in the authoring session): UNVERIFIED until Gradle build + device run.
 */
class KiorlyDocumentCaptureModule : Module() {
  private val backend: ScannerBackend by lazy { ScannerBackendFactory.create() }
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val store: TempStore by lazy { TempStore(context) }
  private val pending = HashMap<Int, CompletableDeferred<Pair<Int, Intent?>>>()

  override fun definition() = ModuleDefinition {
    Name("KiorlyDocumentCaptureAndroid")
    Events("onComponentProgress")

    OnActivityResult { _, payload ->
      pending.remove(payload.requestCode)?.complete(Pair(payload.resultCode, payload.data))
    }
    OnDestroy { runCatching { store.releaseAll() } }

    AsyncFunction("probe") Coroutine { ->
      withContext(Dispatchers.IO) {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        mapOf(
          "gmsBuild" to backend.isGms,
          "apiLevel" to Build.VERSION.SDK_INT,
          "totalRamBytes" to mem.totalMem,
          "lowRamDevice" to am.isLowRamDevice,
          "playServices" to Logic.playServicesName(backend.playServicesStatus(context)),
          "componentAvailable" to backend.componentAvailable(context),
          "moduleInstallSupported" to (backend.isGms && Build.VERSION.SDK_INT >= Logic.MODULE_INSTALL_MIN_API),
          "hasCamera" to context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY),
        )
      }
    }

    AsyncFunction("installComponent") Coroutine { requestId: String ->
      val state = backend.installComponent(context) { s, done, total ->
        sendEvent("onComponentProgress", mapOf("requestId" to requestId, "state" to s, "bytesDownloaded" to done, "totalBytes" to total))
      }
      mapOf("state" to state)
    }

    AsyncFunction("deferComponentInstall") Coroutine { -> backend.deferInstall(context); true }

    AsyncFunction("scan") Coroutine { requestId: String, pageLimit: Int, galleryImport: Boolean, scannerMode: String, formats: List<String> ->
      if (!Logic.isValidRequestId(requestId)) return@Coroutine failure("INTERNAL")
      val activity = appContext.currentActivity ?: return@Coroutine failure("NO_ACTIVITY")
      try {
        val sender = backend.startScanIntent(activity, ScanOptions(Logic.clampPageLimit(pageLimit), galleryImport, Logic.safeScannerMode(scannerMode), formats))
        val (resultCode, data) = awaitActivity(activity, REQ_SCAN) { activity.startIntentSenderForResult(sender, REQ_SCAN, null, 0, 0, 0) }
        if (resultCode != Activity.RESULT_OK) return@Coroutine mapOf("status" to "CANCELLED", "pages" to emptyList<Any>())
        val parsed = backend.parseResult(data)
        withContext(Dispatchers.IO) {
          val pages = parsed.pageUris.mapIndexed { i, u -> copyOne(requestId, Uri.parse(u), i + 1, "image/jpeg") }
          val pdf = parsed.pdfUri?.let { copyOne(requestId, Uri.parse(it), 1, "application/pdf") }
          mapOf("status" to "COMPLETED", "pages" to pages, "pdf" to pdf)
        }
      } catch (e: ScannerFailure) { store.release(requestId); failure(e.code)
      } catch (e: StorageFullException) { store.release(requestId); failure("STORAGE_FULL")
      } catch (e: Exception) { store.release(requestId); failure("INTERNAL") }
    }

    AsyncFunction("captureRaw") Coroutine { requestId: String ->
      if (!Logic.isValidRequestId(requestId)) return@Coroutine failure("INTERNAL")
      val activity = appContext.currentActivity ?: return@Coroutine failure("NO_ACTIVITY")
      if (hasCameraPermissionDeclared() && ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return@Coroutine failure("PERMISSION_DENIED")
      try {
        val target = store.newFile(requestId, 1, "image/jpeg")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.kiorly.documentcapture.fileprovider", target)
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, uri).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (intent.resolveActivity(context.packageManager) == null) { store.release(requestId); return@Coroutine failure("NO_CAMERA_APP") }
        val (resultCode, _) = awaitActivity(activity, REQ_CAMERA) { activity.startActivityForResult(intent, REQ_CAMERA) }
        if (resultCode != Activity.RESULT_OK || !target.exists() || target.length() == 0L) { store.release(requestId); return@Coroutine mapOf("status" to "CANCELLED", "pages" to emptyList<Any>()) }
        withContext(Dispatchers.IO) { mapOf("status" to "COMPLETED", "pages" to listOf(describe(target, "image/jpeg"))) }
      } catch (e: Exception) { store.release(requestId); failure("INTERNAL") }
    }

    AsyncFunction("importFiles") Coroutine { requestId: String, maxFiles: Int, mimeTypes: List<String> ->
      if (!Logic.isValidRequestId(requestId)) return@Coroutine failure("INTERNAL")
      val activity = appContext.currentActivity ?: return@Coroutine failure("NO_ACTIVITY")
      try {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
          .putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toTypedArray()).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, maxFiles > 1)
        val (resultCode, data) = awaitActivity(activity, REQ_IMPORT) { activity.startActivityForResult(intent, REQ_IMPORT) }
        if (resultCode != Activity.RESULT_OK || data == null) return@Coroutine mapOf("status" to "CANCELLED", "pages" to emptyList<Any>())
        val uris = data.clipData?.let { c -> (0 until c.itemCount).map { c.getItemAt(it).uri } } ?: listOfNotNull(data.data)
        if (uris.size > maxFiles) return@Coroutine failure("PAGE_LIMIT_EXCEEDED")
        withContext(Dispatchers.IO) {
          val mimes = uris.map { context.contentResolver.getType(it) }
          if (mimes.any { !Logic.isAllowedImportMime(it, mimeTypes) }) return@withContext failure("MIME_NOT_ALLOWED")
          val pages = uris.mapIndexed { i, u -> copyOne(requestId, u, i + 1, mimes[i]!!) }
          mapOf("status" to "COMPLETED", "pages" to pages)
        }
      } catch (e: StorageFullException) { store.release(requestId); failure("STORAGE_FULL")
      } catch (e: Exception) { store.release(requestId); failure("INTERNAL") }
    }

    AsyncFunction("cameraPermission") { promise: Promise ->
      Permissions.getPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }
    AsyncFunction("requestCameraPermission") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.CAMERA)
    }

    AsyncFunction("release") { requestId: String -> store.release(requestId); true }
    AsyncFunction("sweep") { maxAgeMs: Long -> store.sweep(maxAgeMs) }
  }

  private fun failure(code: String): Map<String, Any?> = mapOf("status" to "FAILED", "pages" to emptyList<Any>(), "errorCode" to code)

  private fun hasCameraPermissionDeclared(): Boolean =
    runCatching { context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.contains(Manifest.permission.CAMERA) == true }.getOrDefault(false)

  /** Copies the scanner/import bytes into app-private temp storage (no re-encode) and removes the scanner's own copy when it lives in this app's directories. */
  private fun copyOne(requestId: String, source: Uri, index: Int, mime: String): Map<String, Any?> {
    val f = store.copyIn(requestId, source, index, mime)
    store.deleteSourceIfOurs(source)
    return describe(f, mime)
  }

  private fun describe(f: File, mime: String): Map<String, Any?> {
    val size = if (mime == "application/pdf") null else store.imageSize(f)
    return mapOf("uri" to Uri.fromFile(f).toString(), "mime" to mime, "byteSize" to f.length(), "widthPx" to size?.first, "heightPx" to size?.second)
  }

  private suspend fun awaitActivity(activity: Activity, code: Int, launch: () -> Unit): Pair<Int, Intent?> {
    val d = CompletableDeferred<Pair<Int, Intent?>>()
    pending[code] = d
    launch()
    return d.await()
  }

  companion object {
    private const val REQ_SCAN = 0x4B01
    private const val REQ_CAMERA = 0x4B02
    private const val REQ_IMPORT = 0x4B03
  }
}
