import { anthroponymInflector } from './anthroponym-declension/bootstrap';
import {
  DeclensionInput,
  DeclensionOutput,
  GenderDetectionInput,
  GenderDetectionOutput,
} from './contracts';
import { afterInflect } from './extension';
import { detectGender as autoDetectGender } from './gender-detection';
import {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  InputValidationError,
  validateDeclensionInput,
  validateGenderDetectionInput,
} from './input-validation';
import { GrammaticalCase } from './language';

export {
  DeclensionInput,
  DeclensionOutput,
  GenderDetectionInput,
  GenderDetectionOutput,
} from './contracts';
export { InputValidationError } from './input-validation';
export { GrammaticalCase, GrammaticalGender, WordClass } from './language';
export { WordInflector } from './word-declension';
export {
  registerExtension,
  ShevchenkoExtension,
  ExtensionFactory,
  AfterInflectHook,
} from './extension';

/**
 * Inflects a personal name in the given grammatical case.
 *
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
async function inGrammaticalCase<T extends DeclensionInput>(
  grammaticalCase: GrammaticalCase,
  input: T,
): Promise<DeclensionOutput<T>> {
  const validInput = validateDeclensionInput(input);
  const output = await anthroponymInflector.inflect(validInput, validInput.gender, grammaticalCase);
  const afterOutput = await afterInflect(grammaticalCase, validInput);
  return { ...output, ...afterOutput };
}

/**
 * Inflects a personal name in the nominative (називний) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const nominative = await shevchenko.inNominative({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тарас', patronymicName: 'Григорович', familyName: 'Шевченко' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inNominative<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.NOMINATIVE, input);
}

/**
 * Inflects a personal name in the genitive (родовий) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const genitive = await shevchenko.inGenitive({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тараса', patronymicName: 'Григоровича', familyName: 'Шевченка' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inGenitive<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.GENITIVE, input);
}

/**
 * Inflects a personal name in the dative (давальний) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const dative = await shevchenko.inDative({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тарасу', patronymicName: 'Григоровичу', familyName: 'Шевченку' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inDative<T extends DeclensionInput>(input: T): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.DATIVE, input);
}

/**
 * Inflects a personal name in the accusative (знахідний) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const accusative = await shevchenko.inAccusative({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тараса', patronymicName: 'Григоровича', familyName: 'Шевченка' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inAccusative<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.ACCUSATIVE, input);
}

/**
 * Inflects a personal name in the instrumental (орудний) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const instrumental = await shevchenko.inInstrumental({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тарасом', patronymicName: 'Григоровичем', familyName: 'Шевченком' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inInstrumental<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.INSTRUMENTAL, input);
}

/**
 * Inflects a personal name in the instrumental (орудний) case.
 *
 * @deprecated Use {@link inInstrumental} instead.
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inAblative<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inInstrumental(input);
}

/**
 * Inflects a personal name in the locative (місцевий) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const locative = await shevchenko.inLocative({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тарасові', patronymicName: 'Григоровичу', familyName: 'Шевченкові' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inLocative<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.LOCATIVE, input);
}

/**
 * Inflects a personal name in the vocative (кличний) case.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 * The names missing from the input are missing from the output too.
 *
 * @example
 * ```ts
 * const vocative = await shevchenko.inVocative({
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // { givenName: 'Тарасе', patronymicName: 'Григоровичу', familyName: 'Шевченку' }
 * ```
 * @throws {InputValidationError} If the input is not an object, the gender is not a valid
 * grammatical gender, none of the names is given, or a name is not a string.
 */
export async function inVocative<T extends DeclensionInput>(
  input: T,
): Promise<DeclensionOutput<T>> {
  return inGrammaticalCase(GrammaticalCase.VOCATIVE, input);
}

/**
 * Returns the grammatical gender of a personal name.
 * Returns null if the grammatical gender cannot be detected.
 *
 * The names must be in Ukrainian and in the nominative (називний) case.
 *
 * @example
 * ```ts
 * const gender = await shevchenko.detectGender({
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * });
 * // 'masculine'
 * ```
 * @throws {InputValidationError} If the input is not an object, none of the names is given,
 * or a name is not a string.
 */
export async function detectGender(input: GenderDetectionInput): Promise<GenderDetectionOutput> {
  const validInput = validateGenderDetectionInput(input);
  return autoDetectGender(validInput);
}
