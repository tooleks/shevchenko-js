import {
  GrammaticalCase,
  GrammaticalGender,
  normalizeGrammaticalCase,
  WordClass,
} from '../language';
import { DeclensionRuleInflector } from './declension-rule-inflector';
import { ApplicationType, DeclensionRule } from './declension-types';

/**
 * Returns true if the declension rule may be applied.
 */
export type CustomRuleFilter = (
  declensionRule: DeclensionRule,
  index: number,
  declensionRules: DeclensionRule[],
) => boolean;

/**
 * The parameters for word declension.
 */
export type DeclensionParams = {
  /** The grammatical case to inflect the word in. */
  grammaticalCase: GrammaticalCase;
  /** Applies only the rules for this grammatical gender. */
  gender?: GrammaticalGender;
  /** Applies only the rules for this word class. */
  wordClass?: WordClass;
  /** Also applies the rules specific to this part of a personal name. */
  applicationType?: ApplicationType;
  /** Applies only the rules the filter accepts. */
  customRuleFilter?: CustomRuleFilter;
};

/**
 * Inflects single words using declension rules.
 * Extensions receive an instance with the built-in declension rules.
 */
export class WordInflector {
  private readonly declensionRules: DeclensionRule[];

  /**
   * @param declensionRules - The declension rules to inflect words with.
   */
  constructor(declensionRules: DeclensionRule[]) {
    this.declensionRules = [...declensionRules].sort(
      (firstRule, lastRule) => lastRule.priority - firstRule.priority,
    );
  }

  /**
   * Inflects the word using the matching declension rule with the highest priority.
   * Returns the word unchanged if no declension rule matches.
   *
   * @example
   * ```ts
   * const word = await wordInflector.inflect('письменник', {
   *   grammaticalCase: shevchenko.GrammaticalCase.INSTRUMENTAL,
   *   gender: shevchenko.GrammaticalGender.MASCULINE,
   *   wordClass: shevchenko.WordClass.NOUN,
   * });
   * // 'письменником'
   * ```
   */
  async inflect(word: string, params: DeclensionParams): Promise<string> {
    const [matchingRule] = await this.findMatchingRules(word, params);

    if (matchingRule == null) {
      return word;
    }

    return new DeclensionRuleInflector(matchingRule).inflect(
      word,
      normalizeGrammaticalCase(params.grammaticalCase),
    );
  }

  /**
   * Finds matching declension rules for the given word.
   */
  private async findMatchingRules(
    word: string,
    params: DeclensionParams,
  ): Promise<DeclensionRule[]> {
    const matchingRules = this.declensionRules
      .filter((declensionRule) => {
        return !params.gender || declensionRule.gender.includes(params.gender);
      })
      .filter((declensionRule) => {
        return (
          declensionRule.applicationType.length === 0 ||
          (!!params.applicationType &&
            declensionRule.applicationType.includes(params.applicationType))
        );
      })
      .filter((declensionRule) => {
        return new RegExp(declensionRule.pattern.find, 'gi').test(word);
      })
      .filter((declensionRule) => {
        return !params.wordClass || declensionRule.wordClass === params.wordClass;
      })
      .filter((declensionRule, index, declensionRules) => {
        return (
          !params.customRuleFilter ||
          params.customRuleFilter(declensionRule, index, declensionRules)
        );
      });

    return matchingRules.sort(
      (firstRule, lastRule) =>
        lastRule.priority - firstRule.priority ||
        this.rankApplicationType(lastRule, params.applicationType) -
          this.rankApplicationType(firstRule, params.applicationType),
    );
  }

  /**
   * Breaks ties between rules of equal priority in favour of rules for the requested application type.
   */
  private rankApplicationType(
    declensionRule: DeclensionRule,
    applicationType?: ApplicationType,
  ): number {
    return applicationType && declensionRule.applicationType.includes(applicationType) ? 1 : 0;
  }
}
