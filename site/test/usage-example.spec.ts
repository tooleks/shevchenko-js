import { describe, expect, it } from 'vitest';
import { composeUsageExample } from '~/utils/usage-example';

const body = "const name = {\n  givenName: 'Тарас'\n};\n\nconsole.log(name);";

describe('usage example', () => {
  it('wraps the body in an async main function after a require statement', () => {
    const code = composeUsageExample('commonjs', "const shevchenko = require('shevchenko');", body);

    expect(code).toBe(
      [
        "const shevchenko = require('shevchenko');",
        '',
        'async function main() {',
        '  const name = {',
        "    givenName: 'Тарас'",
        '  };',
        '',
        '  console.log(name);',
        '}',
        '',
        'main().catch((error) => console.error(error));',
      ].join('\n'),
    );
  });

  it('wraps the body in an async main function after an import statement', () => {
    const code = composeUsageExample(
      'es-modules',
      "import * as shevchenko from 'shevchenko';",
      body,
    );

    expect(code).toBe(
      [
        "import * as shevchenko from 'shevchenko';",
        '',
        'async function main() {',
        '  const name = {',
        "    givenName: 'Тарас'",
        '  };',
        '',
        '  console.log(name);',
        '}',
        '',
        'main().catch((error) => console.error(error));',
      ].join('\n'),
    );
  });

  it('puts the async main function into an inline script after the bundle script', () => {
    const bundleScript = '<script type="text/javascript" src="/shevchenko.min.js"></script>';
    const code = composeUsageExample('browser', bundleScript, body);

    expect(code).toBe(
      [
        bundleScript,
        '<script type="text/javascript">',
        '  async function main() {',
        '    const name = {',
        "      givenName: 'Тарас'",
        '    };',
        '',
        '    console.log(name);',
        '  }',
        '',
        '  main().catch((error) => console.error(error));',
        '</script>',
      ].join('\n'),
    );
  });
});
