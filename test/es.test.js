import { describe, expect, it } from 'vitest';
// Vitest loads this file through Vite, so it does not catch issues specific to native Node.js ESM.
import * as shevchenko from '../dist/es/shevchenko.js';

describe('ES module', () => {
  it('should export public API', () => {
    expect(shevchenko.GrammaticalGender).toBeDefined();
    expect(shevchenko.GrammaticalCase).toBeDefined();
    expect(shevchenko.inNominative).toBeDefined();
    expect(shevchenko.inGenitive).toBeDefined();
    expect(shevchenko.inDative).toBeDefined();
    expect(shevchenko.inAccusative).toBeDefined();
    expect(shevchenko.inInstrumental).toBeDefined();
    expect(shevchenko.inLocative).toBeDefined();
    expect(shevchenko.inVocative).toBeDefined();
    expect(shevchenko.detectGender).toBeDefined();
  });

  it.each([
    {
      input: { familyName: 'Шевченко', givenName: 'Тарас', patronymicName: 'Григорович' },
      expected: { familyName: 'Шевченку', givenName: 'Тарасе', patronymicName: 'Григоровичу' },
    },
    {
      input: { familyName: 'Кобилянська', givenName: 'Ольга', patronymicName: 'Юліанівна' },
      expected: { familyName: 'Кобилянська', givenName: 'Ольго', patronymicName: 'Юліанівно' },
    },
  ])(
    'should perform the declension of $input.familyName $input.givenName $input.patronymicName',
    async ({ input, expected }) => {
      const result = await shevchenko.inVocative({
        gender: await shevchenko.detectGender(input),
        ...input,
      });

      expect(result).toStrictEqual(expected);
    },
  );

  it('should keep the deprecated ablative aliases', async () => {
    const result = await shevchenko.inAblative({
      gender: shevchenko.GrammaticalGender.MASCULINE,
      familyName: 'Шевченко',
      givenName: 'Тарас',
      patronymicName: 'Григорович',
    });

    expect(result).toStrictEqual({
      familyName: 'Шевченком',
      givenName: 'Тарасом',
      patronymicName: 'Григоровичем',
    });
    expect(shevchenko.GrammaticalCase.ABLATIVE).toBe(shevchenko.GrammaticalCase.INSTRUMENTAL);
    expect(Object.values(shevchenko.GrammaticalCase)).toHaveLength(7);
  });
});
