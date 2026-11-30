import { GrammaticalGender } from './language';

/**
 * The input parameters for personal name declension.
 *
 * @example
 * ```ts
 * {
 *   gender: shevchenko.GrammaticalGender.MASCULINE,
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * }
 * ```
 */
export interface DeclensionInput {
  /** The grammatical gender of the personal name. Use {@link detectGender} if it is unknown. */
  gender: GrammaticalGender;
  /** The given name (ім'я), e.g. Тарас. */
  givenName?: string;
  /** The patronymic name (по батькові), e.g. Григорович. */
  patronymicName?: string;
  /** The family name (прізвище), e.g. Шевченко. */
  familyName?: string;
}

/**
 * The output result of personal name declension.
 *
 * @example
 * ```ts
 * {
 *   givenName: 'Тарасе',
 *   patronymicName: 'Григоровичу',
 *   familyName: 'Шевченку',
 * }
 * ```
 */
export type DeclensionOutput<T extends DeclensionInput = DeclensionInput> = Omit<T, 'gender'>;

/**
 * The input parameters for gender detection.
 *
 * @example
 * ```ts
 * {
 *   givenName: 'Тарас',
 *   patronymicName: 'Григорович',
 *   familyName: 'Шевченко',
 * }
 * ```
 */
export interface GenderDetectionInput {
  /** The given name (ім'я), e.g. Тарас. */
  givenName?: string;
  /** The patronymic name (по батькові), e.g. Григорович. */
  patronymicName?: string;
  /** The family name (прізвище), e.g. Шевченко. */
  familyName?: string;
}

/**
 * The output result of gender detection.
 *
 * @example
 * ```ts
 * 'masculine'
 * ```
 */
export type GenderDetectionOutput = GrammaticalGender | null;
