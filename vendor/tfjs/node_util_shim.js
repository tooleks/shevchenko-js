export const TextEncoder = globalThis.TextEncoder;
export const TextDecoder = globalThis.TextDecoder;
export const types = {
  isFloat32Array: (a) => a instanceof Float32Array,
  isInt32Array: (a) => a instanceof Int32Array,
  isUint8Array: (a) => a instanceof Uint8Array,
  isUint8ClampedArray: (a) => a instanceof Uint8ClampedArray,
};
