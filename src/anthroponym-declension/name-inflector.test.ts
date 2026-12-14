import { describe, expect, it } from 'vitest';
import { GrammaticalCase, GrammaticalGender } from '../language';
import { NameInflector } from './name-inflector';

class RecordingNameInflector extends NameInflector {
  readonly parts: string[] = [];

  protected async inflectNamePart(word: string): Promise<string> {
    this.parts.push(word);
    return word;
  }
}

describe('NameInflector', () => {
  it.for([
    ['Анна-Марія', ['Анна', 'Марія']],
    ['3-й', ['3-й']],
    ['12-13-й', ['12-13-й']],
    ['Петренко-3-й', ['Петренко', '3-й']],
    ['Петренко-Іваненко-3-й', ['Петренко', 'Іваненко', '3-й']],
  ] as const)('should split "%s" into name parts', async ([name, expectedParts]) => {
    const inflector = new RecordingNameInflector();

    const result = await inflector.inflect(
      name,
      GrammaticalGender.MASCULINE,
      GrammaticalCase.GENITIVE,
    );

    expect(inflector.parts).toEqual(expectedParts);
    expect(result).toBe(name);
  });
});
