const globals = globalThis as unknown as Record<string, unknown>;

// tfjs-core looks for window, global, process or self as its global namespace and throws without one.
if (typeof globals.self === 'undefined') {
  globals.self = globalThis;
}

// The model bundle loader decodes the model weights with atob() when Buffer is missing.
if (typeof globals.atob === 'undefined') {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  globals.atob = (input: string): string => {
    const clean = String(input).replace(/[^A-Za-z0-9+/]/g, '');
    let output = '';
    let bits = 0;
    let bitCount = 0;
    for (let i = 0; i < clean.length; i += 1) {
      bits = (bits << 6) | alphabet.indexOf(clean[i]);
      bitCount += 6;
      if (bitCount >= 8) {
        bitCount -= 8;
        output += String.fromCharCode((bits >> bitCount) & 0xff);
      }
    }
    return output;
  };
}
