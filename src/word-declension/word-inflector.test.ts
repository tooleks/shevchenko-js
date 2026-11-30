import { describe, expect, it } from 'vitest';
import { GrammaticalCase, GrammaticalGender, WordClass } from '../language';
import { wordInflector } from './bootstrap';
import { DeclensionRule, InflectionCommandAction } from './declension-types';
import { WordInflector } from './word-inflector';

describe('WordInflector', () => {
  const params = {
    grammaticalCase: GrammaticalCase.GENITIVE,
    gender: GrammaticalGender.MASCULINE,
    wordClass: WordClass.NOUN,
  };

  it('should prefer the rule for the requested application type over a general rule of equal priority', async () => {
    expect(
      await wordInflector.inflect('Гайдар', { ...params, applicationType: 'familyName' }),
    ).toBe('Гайдара');
    expect(
      await wordInflector.inflect('Гончар', { ...params, applicationType: 'familyName' }),
    ).toBe('Гончара');
  });

  it('should ignore application-specific rules when no application type is requested', async () => {
    expect(await wordInflector.inflect('гайдар', params)).toBe('гайдаря');
    expect(await wordInflector.inflect('гончар', params)).toBe('гончаря');
    expect(
      await wordInflector.inflect('улов', {
        ...params,
        grammaticalCase: GrammaticalCase.INSTRUMENTAL,
      }),
    ).toBe('уловом');
  });

  it('should inflect in instrumental grammatical case when given the deprecated ablative value', async () => {
    expect(GrammaticalCase.ABLATIVE).toBe(GrammaticalCase.INSTRUMENTAL);
    expect(
      await wordInflector.inflect('улов', {
        ...params,
        grammaticalCase: 'ablative' as GrammaticalCase,
      }),
    ).toBe('уловом');
  });

  it('should return the word unchanged when the rule has no commands for the grammatical case', async () => {
    const declensionRule = {
      description: '',
      examples: [],
      wordClass: WordClass.NOUN,
      gender: [GrammaticalGender.MASCULINE],
      priority: 1,
      applicationType: [],
      pattern: { find: 'в$', modify: '(в)$' },
      grammaticalCases: {
        [GrammaticalCase.GENITIVE]: [{ 0: { action: InflectionCommandAction.APPEND, value: 'а' } }],
      },
    } as unknown as DeclensionRule;
    const customWordInflector = new WordInflector([declensionRule]);

    expect(await customWordInflector.inflect('улов', params)).toBe('улова');
    expect(
      await customWordInflector.inflect('улов', {
        ...params,
        grammaticalCase: GrammaticalCase.INSTRUMENTAL,
      }),
    ).toBe('улов');
  });

  it('should apply general adjective rules when no application type is requested', async () => {
    expect(
      await wordInflector.inflect('старший', { ...params, wordClass: WordClass.ADJECTIVE }),
    ).toBe('старшого');
    expect(
      await wordInflector.inflect('головна', {
        ...params,
        gender: GrammaticalGender.FEMININE,
        wordClass: WordClass.ADJECTIVE,
      }),
    ).toBe('головної');
  });
});
