package com.kiorly.documentcapture.android

/**
 * Pure decision logic. NO Android and NO Google imports on purpose: this file is unit-testable on a plain JVM
 * (src/test/kotlin/.../LogicTest.kt) and is shared by every build flavour.
 */
object Logic {
  /** ML Kit Document Scanner requires at least 1.7 GB total RAM (official Android page, VERIFIED-DOC 24 Dec 2026); below that it fails with MlKitException UNSUPPORTED. */
  const val MIN_RAM_BYTES = 1_700_000_000L

  /**
   * ActivityManager.MemoryInfo.totalMem is the kernel-visible total, below the marketed RAM, and is not guaranteed to be the number Google applies.
   * Below this floor the pre-check refuses; between the floor and MIN_RAM_BYTES the scanner is still attempted and the native UNSUPPORTED is the authority.
   */
  const val HARD_FLOOR_RAM_BYTES = 1_500_000_000L
  const val MIN_API_LEVEL = 21
  /** ModuleInstall (first-use component install and its availability check) documents minSdk 23. */
  const val MODULE_INSTALL_MIN_API = 23
  const val MAX_PAGE_LIMIT = 20
  const val TEMP_ROOT = "kiorly-document-capture"
  /** Same as TEMP_FILE_MAX_AGE_MS in the contract (15 minutes). */
  const val TEMP_MAX_AGE_MS = 15L * 60L * 1000L

  enum class RamVerdict { UNKNOWN, TOO_LOW, BORDERLINE, OK }

  fun ramVerdict(totalRamBytes: Long): RamVerdict = when {
    totalRamBytes <= 0L -> RamVerdict.UNKNOWN
    totalRamBytes < HARD_FLOOR_RAM_BYTES -> RamVerdict.TOO_LOW
    totalRamBytes < MIN_RAM_BYTES -> RamVerdict.BORDERLINE
    else -> RamVerdict.OK
  }

  private val REQUEST_ID = Regex("^[A-Za-z0-9_-]{8,64}$")

  /** A request id becomes a directory name, so anything but a short token is refused (no path separators, no dots). */
  fun isValidRequestId(id: String): Boolean = REQUEST_ID.matches(id)

  fun clampPageLimit(requested: Int): Int = requested.coerceIn(1, MAX_PAGE_LIMIT)

  /** ConnectionResult codes of Google Play services, mapped by value so this file needs no Google import. */
  fun playServicesName(code: Int): String = when (code) {
    0 -> "AVAILABLE"
    1 -> "MISSING"
    2 -> "UPDATE_REQUIRED"
    3 -> "DISABLED"
    9 -> "INVALID"
    18 -> "UPDATING"
    else -> "UNKNOWN"
  }

  fun isExpired(createdAtMs: Long, nowMs: Long, maxAgeMs: Long = TEMP_MAX_AGE_MS): Boolean = nowMs - createdAtMs >= maxAgeMs

  /** Generated file names only; the name of a user file or a scanner file is never reused. */
  fun pageFileName(index: Int, mime: String): String = "page-%03d.%s".format(index, extensionFor(mime))

  fun extensionFor(mime: String): String = when (mime) {
    "image/jpeg" -> "jpg"
    "image/png" -> "png"
    "application/pdf" -> "pdf"
    "application/dicom" -> "dcm"
    else -> "bin"
  }

  /** The allowed list is chosen by the JS adapter per capture mode (for example DICOM_ORIGINAL imports application/dicom, documents import images and PDF). */
  val DEFAULT_IMPORT_MIME_TYPES = listOf("image/jpeg", "image/png", "application/pdf")
  fun isAllowedImportMime(mime: String?, allowed: List<String> = DEFAULT_IMPORT_MIME_TYPES): Boolean = mime != null && allowed.contains(mime)

  /** Scanner modes ordered by how much they change the page. */
  val SCANNER_MODES = listOf("BASE", "BASE_WITH_FILTER", "FULL")

  /** Only the three vendor mode names are accepted; anything else falls back to the least invasive mode. */
  fun safeScannerMode(v: String): String = if (SCANNER_MODES.contains(v)) v else "BASE"
}
