import { env } from '@tensorflow/tfjs-core';
import type { Platform } from '@tensorflow/tfjs-core';

function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

function utf8Decode(bytes: Uint8Array): string {
  let output = '';
  for (let i = 0; i < bytes.length; ) {
    const byte = bytes[i];
    let code: number;
    if (byte < 0x80) {
      code = byte;
      i += 1;
    } else if (byte < 0xe0) {
      code = ((byte & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      i += 2;
    } else if (byte < 0xf0) {
      code = ((byte & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
      i += 3;
    } else {
      code =
        ((byte & 0x07) << 18) |
        ((bytes[i + 1] & 0x3f) << 12) |
        ((bytes[i + 2] & 0x3f) << 6) |
        (bytes[i + 3] & 0x3f);
      i += 4;
    }
    output += String.fromCodePoint(code);
  }
  return output;
}

function assertUtf8(encoding: string): void {
  if (!/^utf-?8$/i.test(encoding)) {
    throw new Error(`Unsupported encoding: ${encoding}`);
  }
}

// tfjs-core only ships platforms for browsers and Node.js.
class PlatformQuickJS implements Platform {
  fetch(): Promise<Response> {
    throw new Error('fetch() is not available in QuickJS.');
  }

  now(): number {
    return Date.now();
  }

  encode(text: string, encoding: string): Uint8Array {
    assertUtf8(encoding);
    return utf8Encode(text);
  }

  decode(bytes: Uint8Array, encoding: string): string {
    assertUtf8(encoding);
    return utf8Decode(bytes);
  }

  isTypedArray(a: unknown): a is Float32Array | Int32Array | Uint8Array | Uint8ClampedArray {
    return (
      a instanceof Float32Array ||
      a instanceof Int32Array ||
      a instanceof Uint8Array ||
      a instanceof Uint8ClampedArray
    );
  }
}

if (env().platform == null) {
  env().setPlatform('quickjs', new PlatformQuickJS());
}
