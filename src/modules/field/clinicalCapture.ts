/**
 * Capture options for a clinical photograph (nurse visit photo, wound photo): the CLINICAL_ORIGINAL class of the Document Capture standard.
 * A clinical original is captured at full quality and is never recompressed, resized, rotated by the app, cropped, enhanced or stripped on the device.
 *  - quality 1: the app asks for no lossy JPEG compression (the earlier value 0.6 was a lossy capture of a clinical photograph, finding F-1).
 *  - skipProcessing true: the app asks the camera module for no orientation pass or re-encode; the orientation stays in the file metadata.
 * What the platform camera writes at quality 1 is the platform's own output; byte identity with the sensor frame is UNVERIFIED without a device run.
 * After upload the server stores the bytes as received (Clinic `clinical-media.original-fidelity.node.test.ts`).
 */
export const CLINICAL_ORIGINAL_PICTURE_OPTIONS = Object.freeze({ quality: 1, skipProcessing: true } as const);
