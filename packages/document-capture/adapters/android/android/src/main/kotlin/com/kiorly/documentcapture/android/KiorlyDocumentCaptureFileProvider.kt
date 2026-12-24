package com.kiorly.documentcapture.android

import androidx.core.content.FileProvider

/** Own subclass so the manifest merger never collides with another FileProvider declared by the host app or another module. */
class KiorlyDocumentCaptureFileProvider : FileProvider()
