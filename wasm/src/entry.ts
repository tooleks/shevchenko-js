import './quickjs-shims';
import './quickjs-platform';
import * as library from '../../src';
import {
  detectGender,
  ExtensionFactory,
  inAccusative,
  inDative,
  inGenitive,
  inInstrumental,
  inLocative,
  inNominative,
  InputValidationError,
  inVocative,
  registerExtension,
  ShevchenkoExtension,
} from '../../src';

const enum Status {
  Ok = 0,
  InvalidInput = 1,
  InternalError = 2,
}

const functions: Record<string, (input: never) => Promise<unknown>> = {
  in_nominative: inNominative,
  in_genitive: inGenitive,
  in_dative: inDative,
  in_accusative: inAccusative,
  in_instrumental: inInstrumental,
  in_locative: inLocative,
  in_vocative: inVocative,
  detect_gender: detectGender,
};

class ExtensionError extends Error {
  override name = 'ExtensionError';

  constructor(message: string) {
    super(message);
    // The stack would show only the bundle's code, which does not help the extension's author.
    this.stack = '';
  }
}

// Hosts often serialize a missing value as null, while the library only accepts a missing field.
function withoutNullFields(input: unknown): unknown {
  if (typeof input !== 'object' || input == null || Array.isArray(input)) {
    return input;
  }
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null));
}

function describeError(error: unknown, withStack: boolean): string {
  // An extension can throw anything, including values whose conversion to a string throws.
  try {
    if (!(error instanceof Error)) {
      // A stack taken here would point into the bundle, not to the code that threw the value.
      return JSON.stringify({ name: 'Error', message: String(error) });
    }
    const { name, message, stack } = error;
    return JSON.stringify(withStack && stack ? { name, message, stack } : { name, message });
  } catch {
    return JSON.stringify({ name: 'Error', message: 'The thrown value could not be read.' });
  }
}

async function invoke(functionName: string, json: string): Promise<[Status, string]> {
  const fn = functions[functionName];
  if (fn == null) {
    return [
      Status.InternalError,
      describeError(new Error(`Unknown function: ${functionName}`), true),
    ];
  }

  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch (error) {
    return [Status.InvalidInput, describeError(error, false)];
  }

  try {
    const output = await fn(withoutNullFields(input) as never);
    return [Status.Ok, JSON.stringify(output)];
  } catch (error) {
    if (error instanceof InputValidationError) {
      return [Status.InvalidInput, describeError(error, false)];
    }
    return [Status.InternalError, describeError(error, true)];
  }
}

// An extension registers itself through its default export only, so a failed load registers nothing.
const extensionLibrary = Object.fromEntries(
  Object.entries(library).filter(([name]) => name !== 'registerExtension'),
);

// The source of the 'shevchenko' module that extensions import: the library bundled into this module.
function libraryModuleSource(): string {
  const names = Object.keys(extensionLibrary);
  return [
    'const library = globalThis.__shevchenko.extensionLibrary;',
    'export default library;',
    `export const { ${names.join(', ')} } = library;`,
  ].join('\n');
}

function isExtension(value: unknown): value is ShevchenkoExtension {
  if (typeof value !== 'object' || value == null) {
    return false;
  }
  const { fieldNames, afterInflect } = value as Record<string, unknown>;
  return (
    Array.isArray(fieldNames) &&
    fieldNames.every((fieldName) => typeof fieldName === 'string') &&
    (afterInflect === undefined || typeof afterInflect === 'function')
  );
}

function loadExtension(factory: unknown): [Status, string] {
  if (typeof factory !== 'function') {
    const error = new ExtensionError(
      'The default export of the extension must be a function that creates the extension.',
    );
    return [Status.InvalidInput, describeError(error, false)];
  }

  let extension: ShevchenkoExtension | undefined;
  try {
    // The check runs inside the factory that registerExtension calls, so a wrong result is not registered.
    registerExtension((context) => {
      const created: unknown = (factory as ExtensionFactory)(context);
      if (!isExtension(created)) {
        throw new ExtensionError(
          'The extension factory must return { fieldNames: string[], afterInflect?: function }.',
        );
      }
      extension = created;
      return created;
    });
  } catch (error) {
    return [Status.InvalidInput, describeError(error, true)];
  }

  return [Status.Ok, JSON.stringify({ fieldNames: extension?.fieldNames ?? [] })];
}

(globalThis as unknown as { __shevchenko: unknown }).__shevchenko = {
  invoke,
  extensionLibrary,
  libraryModuleSource,
  loadExtension,
  extensionError: (message: string) => new ExtensionError(message),
};
