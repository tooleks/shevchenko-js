import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

const [bundlePath, packageListPath, quickjsDir, libcLicensesDir, outputPath] =
  process.argv.slice(2);
if (!outputPath) {
  console.error(
    'Usage: node third-party-licenses.mjs <bundle> <package list> <QuickJS-NG dir> <wasi-libc licenses dir> <output>',
  );
  process.exit(1);
}

const read = (file) => readFileSync(file, 'utf-8').trim();
const libcLicense = (name) => read(path.join(libcLicensesDir, name));

function section(title, ...parts) {
  const rule = '='.repeat(80);
  return [rule, title, rule, '', parts.join('\n\n')].join('\n');
}

// The npm packages ship no license files: their notices live in comments, which the bytecode drops.
function sourceNotices(bundle) {
  const notices = new Set();
  for (const [comment] of bundle.matchAll(/^\/\*[\s\S]*?\*\//gm)) {
    if (!/@license|copyright/i.test(comment) || comment.includes('@module shevchenko')) {
      continue;
    }
    const text = comment
      .replace(/^\/\*+|\*+\/$/g, '')
      .split('\n')
      .map((line) => line.replace(/^\s*\*? ?/, '').trimEnd())
      .join('\n')
      .trim();
    notices.add(text);
  }
  return [...notices].join('\n\n' + '-'.repeat(80) + '\n\n');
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
  section('npm packages', read(packageListPath)),
  section('Notices from the source code of the npm packages', sourceNotices(read(bundlePath))),
  section('MIT License', libcLicense('LICENSE-MIT')),
  section('Apache License 2.0', libcLicense('LICENSE-APACHE')),
].join('\n\n\n');

writeFileSync(outputPath, output + '\n');
