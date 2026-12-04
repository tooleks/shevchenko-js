import { beforeAll, describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { inVocative } from '../../src';
import { WasmHost } from './wasm-host';

const DECLENSION_FUNCTIONS = [
  'in_nominative',
  'in_genitive',
  'in_dative',
  'in_accusative',
  'in_instrumental',
  'in_locative',
  'in_vocative',
];

const taras = {
  gender: 'masculine',
  givenName: 'Тарас',
  patronymicName: 'Григорович',
  familyName: 'Шевченко',
};

let host: WasmHost;

beforeAll(async () => {
  host = await WasmHost.load();
});

async function libraryError(input: unknown): Promise<{ name: string; message: string }> {
  const error = await inVocative(input as never).then(
    () => expect.unreachable('the library accepted the input'),
    (e: Error) => e,
  );
  return { name: error.name, message: error.message };
}

describe('WebAssembly module interface', () => {
  it('should export exactly the documented functions', () => {
    const exports = WebAssembly.Module.exports(host.module).map(({ name }) => name);

    expect(exports.sort()).toStrictEqual(
      [
        'memory',
        '_initialize',
        'alloc',
        'free',
        'result_ptr',
        'result_len',
        'abi_version',
        'version',
        'init',
        'load_extension',
        ...DECLENSION_FUNCTIONS,
        'detect_gender',
      ].sort(),
    );
  });

  it('should import nothing but WASI preview 1', () => {
    const modules = new Set(WebAssembly.Module.imports(host.module).map(({ module }) => module));

    expect([...modules]).toStrictEqual(['wasi_snapshot_preview1']);
  });

  it('should report the versions without initializing the library', async () => {
    const fresh = await WasmHost.load();

    expect(fresh.exports.abi_version()).toBe(1);
    expect(fresh.exports.version()).toBe(0);
    expect(JSON.parse(fresh.readResult())).toBe(pkg.version);
  });

  it('should allow init to be called more than once', async () => {
    const fresh = await WasmHost.load();

    expect(fresh.exports.init()).toBe(0);
    expect(fresh.exports.init()).toBe(0);
    expect(fresh.callJson('in_vocative', taras)).toStrictEqual({
      givenName: 'Тарасе',
      patronymicName: 'Григоровичу',
      familyName: 'Шевченку',
    });
  });
});

describe('WebAssembly JSON format', () => {
  it.for(DECLENSION_FUNCTIONS)('%s should return only the names from the input', (fn) => {
    const output = host.callJson(fn, { gender: 'feminine', givenName: 'Леся' });

    expect(Object.keys(output as object)).toStrictEqual(['givenName']);
  });

  it('should treat null names as missing', () => {
    const output = host.callJson('in_vocative', {
      gender: 'masculine',
      givenName: 'Тарас',
      patronymicName: null,
      familyName: null,
    });

    expect(output).toStrictEqual({ givenName: 'Тарасе' });
  });

  it('should ignore unknown fields', () => {
    const output = host.callJson('in_vocative', { ...taras, unknownField: 'поле', age: 30 });

    expect(output).toStrictEqual({
      givenName: 'Тарасе',
      patronymicName: 'Григоровичу',
      familyName: 'Шевченку',
    });
  });

  it('should return the names in NFC form', () => {
    const decomposed = 'Андрій'.normalize('NFD');
    const output = host.callJson('in_vocative', { gender: 'masculine', givenName: decomposed });

    expect(output).toStrictEqual({ givenName: 'Андрію' });
  });

  it('should return the detected gender as a bare string', () => {
    expect(
      host.call('detect_gender', { givenName: 'Лариса', patronymicName: 'Петрівна' }),
    ).toStrictEqual({
      status: 0,
      body: '"feminine"',
    });
  });

  it('should return null when the gender cannot be detected', () => {
    expect(host.call('detect_gender', { familyName: 'Ковальчук' })).toStrictEqual({
      status: 0,
      body: 'null',
    });
  });
});

describe('WebAssembly errors', () => {
  it.for([
    ['an invalid gender', { gender: 'neuter', givenName: 'Тарас' }],
    ['no names', { gender: 'masculine' }],
    ['a name that is not a string', { gender: 'masculine', givenName: 42 }],
    ['an array', []],
    ['null', null],
    ['a string', 'Тарас'],
  ])('should reject %s with the library error', async ([, input]) => {
    const { status, body } = host.call('in_vocative', JSON.stringify(input));
    const error = JSON.parse(body);

    expect(status).toBe(1);
    expect(error).toStrictEqual(await libraryError(input));
    expect(error.name).toBe('InputValidationError');
  });

  it('should reject input with only null names as input without names', async () => {
    const { status, body } = host.call('in_vocative', { gender: 'masculine', givenName: null });

    expect(status).toBe(1);
    expect(JSON.parse(body)).toStrictEqual(await libraryError({ gender: 'masculine' }));
  });

  it('should reject detect_gender input without names', () => {
    const { status, body } = host.call('detect_gender', {});

    expect(status).toBe(1);
    expect(JSON.parse(body).name).toBe('InputValidationError');
  });

  it.for(['', '{"gender": "masc', 'undefined'])('should reject invalid JSON %j', (json) => {
    const { status, body } = host.call('in_vocative', json);

    expect(status).toBe(1);
    expect(JSON.parse(body)).toMatchObject({ name: 'SyntaxError' });
    expect(JSON.parse(body)).not.toHaveProperty('stack');
  });

  it.for(['[', '{"a":'])('should reject input nested deeper than 64 levels (%s)', (open) => {
    const { status, body } = host.call('in_vocative', open.repeat(100_000));

    expect(status).toBe(1);
    expect(JSON.parse(body)).toStrictEqual({
      name: 'InputValidationError',
      message: 'The input is nested deeper than 64 levels.',
    });
    expect(host.call('in_vocative', taras).status).toBe(0);
  });

  it('should accept input nested 64 levels deep', () => {
    const nested = '['.repeat(63) + ']'.repeat(63);
    const { body } = host.call(
      'in_vocative',
      `{"gender":"masculine","givenName":"Тарас","x":${nested}}`,
    );

    expect(JSON.parse(body)).toStrictEqual({ givenName: 'Тарасе' });
  });

  it('should not count brackets inside strings as nesting', () => {
    const brackets = '[{\\"'.repeat(100);

    expect(
      host.callJson('in_vocative', `{"gender":"masculine","givenName":"Тарас","x":"${brackets}"}`),
    ).toStrictEqual({ givenName: 'Тарасе' });
  });

  it.for([
    ['a lone continuation byte', [0x80]],
    ['an overlong encoding', [0xc0, 0xaf]],
    ['a surrogate', [0xed, 0xa0, 0x80]],
    ['a truncated sequence', [0xe2, 0x82]],
    ['a code point above U+10FFFF', [0xf4, 0x90, 0x80, 0x80]],
  ])('should reject %s as invalid UTF-8', ([, bytes]) => {
    const { status, body } = host.callBytes('in_vocative', Uint8Array.from(bytes as number[]));

    expect(status).toBe(1);
    expect(JSON.parse(body)).toStrictEqual({
      name: 'EncodingError',
      message: 'The input is not valid UTF-8.',
    });
  });
});

describe('WebAssembly memory', () => {
  it('should keep the result until the next call', () => {
    const first = host.call('in_genitive', taras).body;

    expect(host.readResult()).toBe(first);

    host.call('in_dative', taras);

    expect(host.readResult()).not.toBe(first);
  });

  it('should not grow the memory with repeated calls', { timeout: 120_000 }, () => {
    const call = (i: number) =>
      host.callJson(DECLENSION_FUNCTIONS[i % DECLENSION_FUNCTIONS.length], taras);
    for (let i = 0; i < 200; i += 1) call(i);
    const before = host.exports.memory.buffer.byteLength;

    for (let i = 0; i < 2000; i += 1) call(i);

    expect(host.exports.memory.buffer.byteLength).toBe(before);
  });
});
