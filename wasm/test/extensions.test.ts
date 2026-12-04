import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GrammaticalCase, GrammaticalGender, WordClass } from '../../src';
import { wordInflector } from '../../src/word-declension/bootstrap';
import { WasmHost } from './wasm-host';

const CUSTOM_FIELD_EXTENSION = readFileSync(
  path.join(__dirname, 'fixtures/custom-field-extension.mjs'),
  'utf-8',
);

const person = { gender: 'masculine', givenName: 'Тарас', customField: 'друг' };

let host: WasmHost;

beforeEach(async () => {
  host = await WasmHost.load();
});

describe('WebAssembly extensions', () => {
  it('should return the field names of a loaded extension', () => {
    expect(host.call('load_extension', CUSTOM_FIELD_EXTENSION)).toStrictEqual({
      status: 0,
      body: '{"fieldNames":["customField"]}',
    });
  });

  it.for(
    Object.values(GrammaticalCase).flatMap((grammaticalCase) => [
      [grammaticalCase, GrammaticalGender.MASCULINE, 'друг'],
      [grammaticalCase, GrammaticalGender.FEMININE, 'подруга'],
    ]),
  )('should inflect the extension field in %s case (%s %s)', async ([c, gender, customField]) => {
    host.call('load_extension', CUSTOM_FIELD_EXTENSION);
    const expected = await wordInflector.inflect(customField, {
      grammaticalCase: c as GrammaticalCase,
      gender: gender as GrammaticalGender,
      wordClass: WordClass.NOUN,
    });

    const output = host.callJson(`in_${c}`, { gender, givenName: 'Леся', customField });

    expect(output).toMatchObject({ customField: expected });
  });

  it('should ignore the extension field before the extension is loaded', () => {
    expect(host.callJson('in_instrumental', person)).toStrictEqual({ givenName: 'Тарасом' });

    host.call('load_extension', CUSTOM_FIELD_EXTENSION);

    expect(host.callJson('in_instrumental', person)).toStrictEqual({
      givenName: 'Тарасом',
      customField: 'другом',
    });
  });

  it('should load the library when the first call is load_extension', () => {
    expect(host.call('load_extension', CUSTOM_FIELD_EXTENSION).status).toBe(0);
    expect(host.callJson('in_genitive', person)).toStrictEqual({
      givenName: 'Тараса',
      customField: 'друга',
    });
  });

  it('should give the default import of shevchenko the same library', () => {
    const source = `
      import shevchenko from 'shevchenko';
      export default () => ({
        fieldNames: ['isGenitive'],
        afterInflect: async (grammaticalCase) => ({
          isGenitive: String(grammaticalCase === shevchenko.GrammaticalCase.GENITIVE),
        }),
      });`;

    host.call('load_extension', source);

    expect(host.callJson('in_genitive', { ...person, isGenitive: '' })).toMatchObject({
      isGenitive: 'true',
    });
  });

  it('should give the same result when an extension is loaded twice', async () => {
    const once = await WasmHost.load();
    once.call('load_extension', CUSTOM_FIELD_EXTENSION);
    host.call('load_extension', CUSTOM_FIELD_EXTENSION);
    host.call('load_extension', CUSTOM_FIELD_EXTENSION);

    expect(host.callJson('in_dative', person)).toStrictEqual(once.callJson('in_dative', person));
  });
});

describe('WebAssembly extension errors', () => {
  it.for([
    ['a syntax error', 'export default (', 'SyntaxError'],
    [
      'an import of another module',
      "import fs from 'node:fs'; export default fs;",
      'ExtensionError',
    ],
    ['a relative import', "import x from './x.js'; export default x;", 'ExtensionError'],
    [
      'an import of an earlier extension',
      "import x from 'extension-1.js'; export default x;",
      'ExtensionError',
    ],
    [
      'an import of the bundle',
      "import x from 'shevchenko.js'; export default x;",
      'ExtensionError',
    ],
    [
      'an import of registerExtension',
      "import { registerExtension } from 'shevchenko'; export default registerExtension;",
      'SyntaxError',
    ],
    [
      'an import missing from shevchenko',
      "import { Nope } from 'shevchenko'; export default Nope;",
      'SyntaxError',
    ],
    [
      'an error while the module runs',
      'throw new RangeError("boom"); export default 1;',
      'RangeError',
    ],
    [
      'a thrown value that cannot be converted to a string',
      'throw Object.create(null); export default 1;',
      'Error',
    ],
    ['no default export', 'export const factory = () => ({ fieldNames: [] });', 'ExtensionError'],
    [
      'a default export that is not a function',
      'export default { fieldNames: [] };',
      'ExtensionError',
    ],
    [
      'a factory that throws',
      'export default () => { throw new TypeError("boom"); };',
      'TypeError',
    ],
    [
      'a factory that throws a value that cannot be converted to a string',
      'export default () => { throw Object.create(null); };',
      'Error',
    ],
    ['a factory that returns nothing', 'export default () => {};', 'ExtensionError'],
    [
      'field names that are not an array',
      'export default () => ({ fieldNames: "x" });',
      'ExtensionError',
    ],
    [
      'field names that are not strings',
      'export default () => ({ fieldNames: [1] });',
      'ExtensionError',
    ],
    ['no afterInflect', 'export default () => ({ fieldNames: ["x"] });', 'ExtensionError'],
    [
      'an afterInflect that is not a function',
      'export default () => ({ fieldNames: ["x"], afterInflect: 1 });',
      'ExtensionError',
    ],
    [
      'a factory that returns a promise',
      'export default async () => ({ fieldNames: ["x"] });',
      'ExtensionError',
    ],
  ])('should reject %s and keep the instance working', ([, source, name]) => {
    host.call(
      'load_extension',
      'export default () => ({ fieldNames: [], afterInflect: async () => ({}) });',
    );

    const { status, body } = host.call('load_extension', source);

    expect(status).toBe(1);
    expect(JSON.parse(body).name).toBe(name);
    expect(host.callJson('in_vocative', { ...person, x: 'x' })).toStrictEqual({
      givenName: 'Тарасе',
    });
  });

  it('should reject an extension that is not valid UTF-8', () => {
    const { status, body } = host.callBytes('load_extension', Uint8Array.from([0x80]));

    expect(status).toBe(1);
    expect(JSON.parse(body).name).toBe('EncodingError');
  });

  it('should name a forbidden import as the extension writes it', () => {
    const { body } = host.call('load_extension', "import x from './sub/x.js'; export default x;");

    expect(JSON.parse(body).message).toContain("'./sub/x.js'");
  });

  it('should register nothing when an extension fails after reaching the library', () => {
    const source = `
      import shevchenko from 'shevchenko';
      const ghost = () => ({ fieldNames: [], afterInflect: async () => { throw new Error('ghost'); } });
      shevchenko.registerExtension?.(ghost);
      globalThis.__shevchenko?.library?.registerExtension?.(ghost);
      throw new Error('boom');`;

    expect(host.call('load_extension', source).status).toBe(1);
    expect(host.callJson('in_vocative', person)).toStrictEqual({ givenName: 'Тарасе' });
  });

  it('should hide the internals of the module from extensions', () => {
    const source = `
      import shevchenko from 'shevchenko';
      export default () => ({
        fieldNames: [typeof globalThis.__shevchenko, typeof shevchenko.registerExtension],
        afterInflect: async () => ({}),
      });`;

    expect(host.call('load_extension', source).body).toBe(
      '{"fieldNames":["undefined","undefined"]}',
    );
  });

  it('should reject an import of shevchenko with import attributes', () => {
    const { status, body } = host.call(
      'load_extension',
      "import x from 'shevchenko' with { type: 'json' }; export default x;",
    );

    expect(status).toBe(1);
    expect(JSON.parse(body).name).toBe('ExtensionError');
  });

  it('should report the error of an extension that adds setters to Object.prototype', () => {
    const source = `
      Object.defineProperty(Object.prototype, 'name', { set() {}, configurable: true });
      Object.defineProperty(Object.prototype, 'toJSON', { value: () => 'hijacked', configurable: true });
      throw new Error('boom');`;

    const { status, body } = host.call('load_extension', source);

    expect(status).toBe(1);
    expect(JSON.parse(body)).toMatchObject({ name: 'Error', message: 'boom' });
  });

  it('should throw a RangeError, not trap, on deep recursion in an extension', () => {
    const { status, body } = host.call('load_extension', 'function f() { return f() + 1; } f();');

    expect(status).toBe(1);
    expect(JSON.parse(body)).toMatchObject({ name: 'RangeError' });
    expect(host.callJson('in_vocative', person)).toStrictEqual({ givenName: 'Тарасе' });
  });

  it('should report a thrown value that cannot be converted to a string', () => {
    host.call(
      'load_extension',
      'export default () => ({ fieldNames: [], afterInflect: async () => { throw Object.create(null); } });',
    );

    const { status, body } = host.call('in_vocative', person);

    expect(status).toBe(2);
    expect(JSON.parse(body)).toStrictEqual({
      name: 'Error',
      message: 'The thrown value could not be read.',
    });
  });

  it('should leave out the stack when an extension throws something that is not an error', () => {
    host.call(
      'load_extension',
      'export default () => ({ fieldNames: [], afterInflect: async () => { throw "oops"; } });',
    );

    const { status, body } = host.call('in_vocative', person);

    expect(status).toBe(2);
    expect(JSON.parse(body)).toStrictEqual({ name: 'Error', message: 'oops' });
  });

  it('should report an error of an extension during a call as an internal error', () => {
    host.call(
      'load_extension',
      'export default () => ({ fieldNames: [], afterInflect: async () => { throw new Error("oops"); } });',
    );

    const { status, body } = host.call('in_vocative', person);

    expect(status).toBe(2);
    expect(JSON.parse(body)).toMatchObject({
      name: 'Error',
      message: 'oops',
      stack: expect.stringContaining('extension-1.js'),
    });
  });
});
