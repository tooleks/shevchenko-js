/**
 * Grammatical case (відмінок).
 */
export enum GrammaticalCase {
  /** Називний відмінок (хто?). */
  NOMINATIVE = 'nominative',
  /** Родовий відмінок (кого?). */
  GENITIVE = 'genitive',
  /** Давальний відмінок (кому?). */
  DATIVE = 'dative',
  /** Знахідний відмінок (кого?). */
  ACCUSATIVE = 'accusative',
  /** Орудний відмінок (ким?). */
  INSTRUMENTAL = 'instrumental',
  /** Місцевий відмінок (при кому?). */
  LOCATIVE = 'locative',
  /** Кличний відмінок. */
  VOCATIVE = 'vocative',
}

/**
 * Deprecated aliases of the grammatical cases, kept for backward compatibility.
 */
// eslint-disable-next-line @typescript-eslint/no-namespace
export declare namespace GrammaticalCase {
  /**
   * Орудний відмінок (ким?).
   *
   * @deprecated Use {@link GrammaticalCase.INSTRUMENTAL} instead.
   */
  export const ABLATIVE: GrammaticalCase.INSTRUMENTAL;
  /**
   * Орудний відмінок (ким?).
   *
   * @deprecated Use {@link GrammaticalCase.INSTRUMENTAL} instead.
   */
  export type ABLATIVE = GrammaticalCase.INSTRUMENTAL;
}

// Non-enumerable, so that Object.values(GrammaticalCase) lists every grammatical case once.
Object.defineProperty(GrammaticalCase, 'ABLATIVE', { value: GrammaticalCase.INSTRUMENTAL });

const LEGACY_ABLATIVE = 'ablative';

/**
 * Accepts the "ablative" value of the earlier versions as the instrumental (орудний) case.
 */
export function normalizeGrammaticalCase(grammaticalCase: GrammaticalCase): GrammaticalCase {
  return (grammaticalCase as string) === LEGACY_ABLATIVE
    ? GrammaticalCase.INSTRUMENTAL
    : grammaticalCase;
}
