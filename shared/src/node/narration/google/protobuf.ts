// The protobuf wire format, as much of it as the speech service's messages use
// (https://protobuf.dev/programming-guides/encoding/). Ported from avi/reverse-engineer-edge-tts/src/lib/google-tts

const WireType = {
  VARINT: 0,
  FIXED64: 1,
  BYTES: 2,
  FIXED32: 5
} as const;
const WIRE_TYPES = 8;
const VARINT_BASE = 128;

export type Bytes = Uint8Array<ArrayBuffer>;

/** One field to send; a field without a value is left out. */
export interface EncodedField {
  readonly id: number;
  readonly value: string | number | boolean | Bytes | undefined;
}

function encodeVarint(value: number) {
  const bytes: number[] = [];
  let rest = value;
  while (rest >= VARINT_BASE) {
    bytes.push((rest % VARINT_BASE) + VARINT_BASE);
    rest = Math.floor(rest / VARINT_BASE);
  }
  return [...bytes, rest];
}

function encodeField({ id, value }: EncodedField) {
  if (value === undefined) {
    return [];
  }

  const isVarint = typeof value === "number" || typeof value === "boolean";
  if (isVarint) {
    return [...encodeVarint(id * WIRE_TYPES + WireType.VARINT), ...encodeVarint(Number(value))];
  }

  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return [...encodeVarint(id * WIRE_TYPES + WireType.BYTES), ...encodeVarint(bytes.length), ...bytes];
}

export function encodeMessage(fields: readonly EncodedField[]) {
  return Uint8Array.from(fields.flatMap(encodeField)) satisfies Bytes;
}

/** Reads the values of a message one after the other; past the end it throws. */
function createWireReader(bytes: Bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let position = 0;

  function readByte() {
    const byte = view.getUint8(position);
    position += 1;
    return byte;
  }

  function readVarint() {
    let value = 0;
    let scale = 1;
    let byte = readByte();

    while (byte >= VARINT_BASE) {
      value += (byte - VARINT_BASE) * scale;
      scale *= VARINT_BASE;
      byte = readByte();
    }
    return value + byte * scale;
  }

  /** The start of the next `size` bytes, which are then behind. */
  function take(size: number) {
    const start = position;
    position += size;

    if (position > bytes.length) {
      throw new RangeError("The message ends in the middle of a field");
    }

    return start;
  }

  function readValue(wireType: number) {
    switch (wireType) {
      case WireType.VARINT:
        return readVarint();
      case WireType.BYTES: {
        const size = readVarint();
        const start = take(size);
        return bytes.subarray(start, start + size);
      }
      case WireType.FIXED64:
        return view.getFloat64(take(Float64Array.BYTES_PER_ELEMENT), true);
      case WireType.FIXED32:
        return view.getFloat32(take(Float32Array.BYTES_PER_ELEMENT), true);
      default:
        throw new RangeError(`Unknown protobuf wire type ${wireType}`);
    }
  }

  return {
    isAtEnd: () => position >= bytes.length,
    readVarint,
    readValue
  };
}

/** A message that is not there reads as one without fields. */
export function decodeMessage(bytes: Bytes = new Uint8Array()) {
  const fields = new Map<number, number | Bytes>();
  const reader = createWireReader(bytes);
  while (!reader.isAtEnd()) {
    const tag = reader.readVarint();
    fields.set(Math.floor(tag / WIRE_TYPES), reader.readValue(tag % WIRE_TYPES));
  }
  return {
    number(id: number) {
      const value = fields.get(id);
      return typeof value === "number" ? value : undefined;
    },
    bytes(id: number) {
      const value = fields.get(id);
      return typeof value === "number" ? undefined : value;
    }
  };
}
