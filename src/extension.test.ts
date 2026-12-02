import { describe, expect, it } from 'vitest';
import { ExtensionFactory, getCustomFieldNames, registerExtension } from './extension';

describe('registerExtension', () => {
  it.for<[string, () => unknown]>([
    ['nothing', () => undefined],
    ['null', () => null],
    ['field names that are not an array', () => ({ fieldNames: 'x' })],
    ['field names that are not strings', () => ({ fieldNames: [1] })],
    ['no afterInflect', () => ({ fieldNames: ['x'] })],
    ['an afterInflect that is not a function', () => ({ fieldNames: ['x'], afterInflect: 1 })],
    ['a promise', async () => ({ fieldNames: ['x'] })],
  ])('should reject a factory that returns %s', ([, factory]) => {
    expect(() => registerExtension(factory as unknown as ExtensionFactory)).toThrow(
      new TypeError(
        'The extension factory must return { fieldNames: string[], afterInflect: function }.',
      ),
    );
    expect(getCustomFieldNames()).toStrictEqual([]);
  });

  it('should register an extension', () => {
    registerExtension(() => ({
      fieldNames: ['customField' as never],
      afterInflect: async () => ({} as never),
    }));

    expect(getCustomFieldNames()).toStrictEqual(['customField']);
  });
});
