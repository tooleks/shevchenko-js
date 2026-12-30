import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

const [quickjsDir, libcLicensesDir, outputPath] = process.argv.slice(2);
if (!outputPath) {
  console.error(
    'Usage: node third-party-licenses.mjs <QuickJS-NG dir> <wasi-libc licenses dir> <output>',
  );
  process.exit(1);
}

const read = (file) => readFileSync(file, 'utf-8').trim();
const libcLicense = (name) => read(path.join(libcLicensesDir, name));

function section(title, ...parts) {
  const rule = '='.repeat(80);
  return [rule, title, rule, '', parts.join('\n\n')].join('\n');
}

const output = [
  'shevchenko.wasm contains the following software.',
  section('shevchenko.js\nhttps://github.com/tooleks/shevchenko-js', read('LICENSE')),
  section(
    'QuickJS-NG\nhttps://github.com/quickjs-ng/quickjs',
    read(path.join(quickjsDir, 'LICENSE')),
  ),
  section(
    'wasi-libc\nhttps://github.com/WebAssembly/wasi-libc',
    libcLicense('LICENSE'),
    libcLicense('LICENSE-MIT'),
    'libc-top-half/musl/COPYRIGHT:\n\n' + libcLicense('musl-COPYRIGHT'),
    'libc-bottom-half/cloudlibc/LICENSE:\n\n' + libcLicense('cloudlibc-LICENSE'),
  ),
].join('\n\n\n');

writeFileSync(outputPath, output + '\n');
