import { FLOAT32_SPECIAL_RAW, SFLOAT_SPECIAL_RAW } from "./spec-constants";
import type { SpecialReason } from "./types";

export type FloatDecode = { readonly kind: "value"; readonly value: number } | { readonly kind: "special"; readonly special: SpecialReason };

function signedBits(raw: number, bits: number): number {
  const sign = 1 << (bits - 1);
  const full = 1 << bits;
  return raw >= sign ? raw - full : raw;
}

export function decodeSfloatWord(rawU16: number): FloatDecode {
  const word = rawU16 & 0xffff;
  const special = SFLOAT_SPECIAL_RAW[word];
  if (special !== undefined) return Object.freeze({ kind: "special", special });
  const exponent = signedBits((word >>> 12) & 0x0f, 4);
  const mantissa = signedBits(word & 0x0fff, 12);
  const value = mantissa * Math.pow(10, exponent);
  if (!Number.isFinite(value)) return Object.freeze({ kind: "special", special: "nres" });
  return Object.freeze({ kind: "value", value });
}

export function decodeFloat32Word(rawU32: number): FloatDecode {
  const word = rawU32 >>> 0;
  const special = FLOAT32_SPECIAL_RAW[word];
  if (special !== undefined) return Object.freeze({ kind: "special", special });
  const exponent = signedBits((word >>> 24) & 0xff, 8);
  const mantissa = signedBits(word & 0x00ffffff, 24);
  const value = mantissa * Math.pow(10, exponent);
  if (!Number.isFinite(value)) return Object.freeze({ kind: "special", special: "nres" });
  return Object.freeze({ kind: "value", value });
}

export function roundDecimal(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return value;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}
