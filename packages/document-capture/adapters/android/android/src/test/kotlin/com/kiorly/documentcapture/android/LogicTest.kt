package com.kiorly.documentcapture.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Plain JVM tests of Logic.kt (no Android classes). Run with `./gradlew :kiorly-document-capture-android:testDebugUnitTest` once the module is built in an Android project. */
class LogicTest {
  @Test fun ramVerdictBands() {
    assertEquals(Logic.RamVerdict.UNKNOWN, Logic.ramVerdict(0))
    assertEquals(Logic.RamVerdict.TOO_LOW, Logic.ramVerdict(1_000_000_000L))
    assertEquals(Logic.RamVerdict.TOO_LOW, Logic.ramVerdict(Logic.HARD_FLOOR_RAM_BYTES - 1))
    assertEquals(Logic.RamVerdict.BORDERLINE, Logic.ramVerdict(Logic.HARD_FLOOR_RAM_BYTES))
    assertEquals(Logic.RamVerdict.BORDERLINE, Logic.ramVerdict(Logic.MIN_RAM_BYTES - 1))
    assertEquals(Logic.RamVerdict.OK, Logic.ramVerdict(Logic.MIN_RAM_BYTES))
    assertEquals(Logic.RamVerdict.OK, Logic.ramVerdict(4_000_000_000L))
  }

  @Test fun requestIdCannotEscapeTheTempRoot() {
    assertTrue(Logic.isValidRequestId("a1b2c3d4e5f6a7b8"))
    assertFalse(Logic.isValidRequestId("../../etc"))
    assertFalse(Logic.isValidRequestId("a/b/c/d/e/f/g/h"))
    assertFalse(Logic.isValidRequestId("short"))
    assertFalse(Logic.isValidRequestId("a".repeat(65)))
    assertFalse(Logic.isValidRequestId("abcdefgh.."))
    assertFalse(Logic.isValidRequestId(""))
  }

  @Test fun pageLimitIsClamped() {
    assertEquals(1, Logic.clampPageLimit(0))
    assertEquals(1, Logic.clampPageLimit(-5))
    assertEquals(7, Logic.clampPageLimit(7))
    assertEquals(Logic.MAX_PAGE_LIMIT, Logic.clampPageLimit(500))
  }

  @Test fun playServicesCodes() {
    assertEquals("AVAILABLE", Logic.playServicesName(0))
    assertEquals("MISSING", Logic.playServicesName(1))
    assertEquals("UPDATE_REQUIRED", Logic.playServicesName(2))
    assertEquals("DISABLED", Logic.playServicesName(3))
    assertEquals("INVALID", Logic.playServicesName(9))
    assertEquals("UPDATING", Logic.playServicesName(18))
    assertEquals("UNKNOWN", Logic.playServicesName(12345))
  }

  @Test fun tempExpiryAndNames() {
    assertFalse(Logic.isExpired(1_000, 1_000 + Logic.TEMP_MAX_AGE_MS - 1))
    assertTrue(Logic.isExpired(1_000, 1_000 + Logic.TEMP_MAX_AGE_MS))
    assertEquals("page-001.jpg", Logic.pageFileName(1, "image/jpeg"))
    assertEquals("page-012.pdf", Logic.pageFileName(12, "application/pdf"))
    assertEquals("page-002.bin", Logic.pageFileName(2, "text/html"))
  }

  @Test fun importMimeAllowList() {
    assertTrue(Logic.isAllowedImportMime("image/jpeg"))
    assertTrue(Logic.isAllowedImportMime("application/pdf"))
    assertFalse(Logic.isAllowedImportMime("text/html"))
    assertFalse(Logic.isAllowedImportMime("application/dicom"))
    assertTrue(Logic.isAllowedImportMime("application/dicom", listOf("application/dicom", "application/octet-stream")))
    assertFalse(Logic.isAllowedImportMime("image/jpeg", listOf("application/dicom")))
    assertFalse(Logic.isAllowedImportMime(null))
    assertEquals("page-003.dcm", Logic.pageFileName(3, "application/dicom"))
  }

  @Test fun unknownScannerModeFallsBackToTheLeastInvasive() {
    assertEquals("BASE", Logic.safeScannerMode("ULTRA"))
    assertEquals("FULL", Logic.safeScannerMode("FULL"))
    assertEquals("BASE_WITH_FILTER", Logic.safeScannerMode("BASE_WITH_FILTER"))
  }
}
