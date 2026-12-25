import { ParseFault, Reader } from "./bytes";

const MS_PER_DAY = 86_400_000;

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

export function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = month + (month > 2 ? -3 : 9);
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return { year: m <= 2 ? y + 1 : y, month: m, day: d };
}

function pad(value: number, width: number): string {
  const s = String(value);
  return s.length >= width ? s : "0".repeat(width - s.length) + s;
}

export function epochMsFromParts(year: number, month: number, day: number, hours: number, minutes: number, seconds: number): number {
  return daysFromCivil(year, month, day) * MS_PER_DAY + (hours * 3600 + minutes * 60 + seconds) * 1000;
}

export function isoFromEpochMs(epochMs: number): string {
  const days = Math.floor(epochMs / MS_PER_DAY);
  const rem = epochMs - days * MS_PER_DAY;
  const { year, month, day } = civilFromDays(days);
  const totalSec = Math.floor(rem / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}T${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.000Z`;
}

export function epochMsFromIso(iso: string): number {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const hours = Number(iso.slice(11, 13));
  const minutes = Number(iso.slice(14, 16));
  const seconds = Number(iso.slice(17, 19));
  return epochMsFromParts(year, month, day, hours, minutes, seconds);
}

export function parseDateTime(
  reader: Reader,
  prefix: string,
  rules: { readonly allowYearZero: boolean; readonly allowMonthDayZero: boolean },
): { readonly epochMs: number | null; readonly iso: string | null } {
  const year = reader.u16le(`${prefix}.year`);
  if (year === 0) {
    if (!rules.allowYearZero) throw new ParseFault(`${prefix}.year`);
  } else if (year < 1582 || year > 9999) {
    throw new ParseFault(`${prefix}.year`);
  }
  const month = reader.u8(`${prefix}.month`);
  if (month === 0) {
    if (!rules.allowMonthDayZero) throw new ParseFault(`${prefix}.month`);
  } else if (month < 1 || month > 12) {
    throw new ParseFault(`${prefix}.month`);
  }
  const day = reader.u8(`${prefix}.day`);
  if (day === 0) {
    if (!rules.allowMonthDayZero) throw new ParseFault(`${prefix}.day`);
  } else {
    const maxDay = year !== 0 && month !== 0 ? daysInMonth(year, month) : 31;
    if (day > maxDay) throw new ParseFault(`${prefix}.day`);
  }
  const hours = reader.u8(`${prefix}.hours`);
  if (hours > 23) throw new ParseFault(`${prefix}.hours`);
  const minutes = reader.u8(`${prefix}.minutes`);
  if (minutes > 59) throw new ParseFault(`${prefix}.minutes`);
  const seconds = reader.u8(`${prefix}.seconds`);
  if (seconds > 59) throw new ParseFault(`${prefix}.seconds`);
  if (year === 0 || month === 0 || day === 0) return Object.freeze({ epochMs: null, iso: null });
  const epochMs = epochMsFromParts(year, month, day, hours, minutes, seconds);
  return Object.freeze({ epochMs, iso: isoFromEpochMs(epochMs) });
}
