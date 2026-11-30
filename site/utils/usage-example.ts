export type ModuleFormat = 'commonjs' | 'es-modules' | 'browser';

function indent(code: string): string {
  return code
    .split('\n')
    .map((line) => (line ? `  ${line}` : line))
    .join('\n');
}

export function composeUsageExample(
  format: ModuleFormat,
  importCode: string,
  body: string,
): string {
  const main = [
    `async function main() {\n${indent(body)}\n}`,
    'main().catch((error) => console.error(error));',
  ].join('\n\n');

  if (format === 'browser') {
    return `${importCode}\n<script type="text/javascript">\n${indent(main)}\n</script>`;
  }

  return `${importCode}\n\n${main}`;
}
