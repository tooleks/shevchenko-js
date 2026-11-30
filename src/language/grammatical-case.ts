/**
 * Enum representing the possible grammatical cases.
 */
export enum GrammaticalCase {
  NOMINATIVE = 'nominative',
  GENITIVE = 'genitive',
  DATIVE = 'dative',
  ACCUSATIVE = 'accusative',
  INSTRUMENTAL = 'instrumental',
  LOCATIVE = 'locative',
  VOCATIVE = 'vocative',
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export declare namespace GrammaticalCase {
  /**
   * @deprecated Use {@link GrammaticalCase.INSTRUMENTAL} instead.
   */
  export const ABLATIVE: GrammaticalCase.INSTRUMENTAL;
  /**
   * @deprecated Use {@link GrammaticalCase.INSTRUMENTAL} instead.
   */
  export type ABLATIVE = GrammaticalCase.INSTRUMENTAL;
}

// Non-enumerable, so that Object.values(GrammaticalCase) lists every grammatical case once.
Object.defineProperty(GrammaticalCase, 'ABLATIVE', { value: GrammaticalCase.INSTRUMENTAL });

const LEGACY_ABLATIVE = 'ablative';

/**
 * Accepts the "ablative" value of the earlier versions as the instrumental grammatical case.
 */
export function normalizeGrammaticalCase(grammaticalCase: GrammaticalCase): GrammaticalCase {
  return (grammaticalCase as string) === LEGACY_ABLATIVE
    ? GrammaticalCase.INSTRUMENTAL
    : grammaticalCase;
}
