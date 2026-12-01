import { beforeAll, describe, expect, it } from 'vitest';
import { detectGender, GrammaticalCase } from '../../src';
import testData from '../../src/anthroponym-declension/anthroponym-inflector.test-data.json';
import { WasmHost } from './wasm-host';

let host: WasmHost;

beforeAll(async () => {
  host = await WasmHost.load();
});

describe('WebAssembly declension', () => {
  describe.for(testData)('"$grammaticalCases.nominative" ($gender)', (dataItem) => {
    const [familyName, givenName, patronymicName] = dataItem.grammaticalCases.nominative.split(' ');

    it.for(Object.values(GrammaticalCase))(
      'should inflect in %s grammatical case',
      (grammaticalCase) => {
        const output = host.callJson(`in_${grammaticalCase}`, {
          gender: dataItem.gender,
          familyName,
          givenName,
          patronymicName,
        }) as Record<string, string>;

        expect(`${output.familyName} ${output.givenName} ${output.patronymicName}`).toBe(
          dataItem.grammaticalCases[grammaticalCase],
        );
      },
    );

    it('should detect the gender as the library does', async () => {
      const input = { familyName, givenName, patronymicName };

      expect(host.callJson('detect_gender', input)).toBe(await detectGender(input));
    });
  });
});
