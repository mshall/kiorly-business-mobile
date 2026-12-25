export type DeviceCapMessageKey =
  | "devicecap.copy.copied"
  | "devicecap.copy.invalid"
  | "devicecap.copy.unsupported"
  | "devicecap.copy.failed"
  | "devicecap.copy.disabled"
  | "devicecap.paste.ok"
  | "devicecap.paste.empty"
  | "devicecap.paste.rejected"
  | "devicecap.paste.refused"
  | "devicecap.paste.failed"
  | "devicecap.permission.granted"
  | "devicecap.permission.denied"
  | "devicecap.permission.undetermined"
  | "devicecap.permission.restricted"
  | "devicecap.permission.unknown"
  | "devicecap.capability.available"
  | "devicecap.capability.unavailable"
  | "devicecap.capability.unknown"
  | "devicecap.config_invalid";

export type DeviceCapabilitiesErrorCode = "DEVICE_CAP_INVALID_SCHEMA";

export class DeviceCapabilitiesError extends Error {
  readonly code: DeviceCapabilitiesErrorCode;
  readonly messageKey: DeviceCapMessageKey;
  constructor(code: DeviceCapabilitiesErrorCode, messageKey: DeviceCapMessageKey = "devicecap.config_invalid") {
    super(code);
    this.name = "DeviceCapabilitiesError";
    this.code = code;
    this.messageKey = messageKey;
  }
}
