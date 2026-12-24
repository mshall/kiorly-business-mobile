package com.kiorly.documentcapture.android

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import java.io.File
import java.io.IOException

class StorageFullException : IOException("STORAGE_FULL")

/**
 * App-private temporary storage for one capture request: <cacheDir>/kiorly-document-capture/<requestId>/page-NNN.<ext>.
 * Never external storage, never the gallery. Files get generated names. Bytes are copied, never re-encoded (no recompression of native output).
 * Cleanup hooks: release(requestId) (retake, cancel, upload done, screen close), sweep() (expired, called by the app on launch and before a capture),
 * releaseAll() (module destroy).
 */
class TempStore(private val context: Context, private val clock: () -> Long = System::currentTimeMillis) {
  private val root: File get() = File(context.cacheDir, Logic.TEMP_ROOT)

  private fun dirFor(requestId: String): File {
    require(Logic.isValidRequestId(requestId)) { "BAD_REQUEST_ID" }
    return File(root, requestId)
  }

  /** Creates (or reuses) the request directory and returns the target file for the next page. */
  fun newFile(requestId: String, index: Int, mime: String): File {
    val dir = dirFor(requestId)
    if (!dir.exists() && !dir.mkdirs()) throw IOException("MKDIR_FAILED")
    return File(dir, Logic.pageFileName(index, mime))
  }

  /** Copies the bytes of a content or file URI into a new temp file. Returns the file. Throws StorageFullException on ENOSPC. */
  fun copyIn(requestId: String, source: Uri, index: Int, mime: String): File {
    val target = newFile(requestId, index, mime)
    try {
      val input = context.contentResolver.openInputStream(source) ?: throw IOException("OPEN_FAILED")
      input.use { i -> target.outputStream().use { o -> i.copyTo(o) } }
    } catch (e: IOException) {
      target.delete()
      if (e.message?.contains("ENOSPC", ignoreCase = true) == true) throw StorageFullException()
      throw e
    }
    return target
  }

  /**
   * Best effort removal of the scanner's own output after it was copied. Only files that live in this app's own directories are deleted;
   * content URIs of another process are left alone (not ours to delete).
   */
  fun deleteSourceIfOurs(source: Uri) {
    if (source.scheme != "file") return
    val path = source.path ?: return
    val f = File(path)
    val own = listOfNotNull(context.cacheDir, context.filesDir, context.externalCacheDir, context.getExternalFilesDir(null))
    if (own.any { f.canonicalPath.startsWith(it.canonicalPath + File.separator) }) f.delete()
  }

  /** Pixel size from the file header only (no decode of the image into memory). Null for PDFs and unknown formats. */
  fun imageSize(file: File): Pair<Int, Int>? {
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.absolutePath, o)
    return if (o.outWidth > 0 && o.outHeight > 0) Pair(o.outWidth, o.outHeight) else null
  }

  /** Idempotent. */
  fun release(requestId: String) {
    if (!Logic.isValidRequestId(requestId)) return
    dirFor(requestId).deleteRecursively()
  }

  /** Deletes every request directory older than maxAgeMs. Returns how many were removed. */
  fun sweep(maxAgeMs: Long = Logic.TEMP_MAX_AGE_MS): Int {
    val now = clock()
    var n = 0
    root.listFiles()?.forEach { d -> if (Logic.isExpired(d.lastModified(), now, maxAgeMs)) { d.deleteRecursively(); n++ } }
    return n
  }

  fun releaseAll() { root.deleteRecursively() }
}
