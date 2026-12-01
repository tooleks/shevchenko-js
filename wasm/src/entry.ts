import './quickjs-shims';
import './quickjs-platform';
import {
  detectGender,
  inAccusative,
  inDative,
  inGenitive,
  inInstrumental,
  inLocative,
  inNominative,
  InputValidationError,
  inVocative,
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

// Hosts often serialize a missing value as null, while the library only accepts a missing field.
function withoutNullFields(input: unknown): unknown {
  if (typeof input !== 'object' || input == null || Array.isArray(input)) {
    return input;
  }
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null));
}

function describeError(error: unknown, withStack: boolean): string {
  const { name, message, stack } = error instanceof Error ? error : new Error(String(error));
  return JSON.stringify(withStack && stack ? { name, message, stack } : { name, message });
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

(globalThis as unknown as { __shevchenkoInvoke: typeof invoke }).__shevchenkoInvoke = invoke;
