export class ParseFault extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`malformed:${field}`);
    this.name = "ParseFault";
    this.field = field;
  }
}

export class Reader {
  private readonly view: DataView;
  private readonly length: number;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.length = bytes.byteLength;
  }

  private need(size: number, field: string): void {
    if (this.offset + size > this.length) throw new ParseFault(field);
  }

  u8(field: string): number {
    this.need(1, field);
    const v = this.view.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  u16le(field: string): number {
    this.need(2, field);
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  i16le(field: string): number {
    this.need(2, field);
    const v = this.view.getInt16(this.offset, true);
    this.offset += 2;
    return v;
  }

  u24le(field: string): number {
    this.need(3, field);
    const b0 = this.view.getUint8(this.offset);
    const b1 = this.view.getUint8(this.offset + 1);
    const b2 = this.view.getUint8(this.offset + 2);
    this.offset += 3;
    return b0 | (b1 << 8) | (b2 << 16);
  }

  u32le(field: string): number {
    this.need(4, field);
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  finish(): void {
    if (this.offset !== this.length) throw new ParseFault("trailing_bytes");
  }
}

export function requireZeroBits(value: number, mask: number, field: string): void {
  if ((value & mask) !== 0) throw new ParseFault(field);
}
