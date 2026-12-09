import * as path from 'node:path';
import alias from '@rollup/plugin-alias';
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import resolve from '@rollup/plugin-node-resolve';
import terser from '@rollup/plugin-terser';
import typescript from '@rollup/plugin-typescript';
import license from 'rollup-plugin-license';
import pkg from './package.json';

const banner = `
/**
 * @file ${pkg.description}
 * @module ${pkg.name}
 * @version ${pkg.version}
 * @author ${pkg.author}
 * @license ${pkg.license}
 * @copyright 2017-${new Date().getFullYear()} ${pkg.author}
 * @see {@link ${pkg.repository.url}}
 */
`;

const customTfjsBackends = () =>
  alias({
    entries: [
      {
        find: /@tensorflow\/tfjs-backend-cpu$/,
        replacement: path.resolve(__dirname, './vendor/tfjs/custom_tfjs_backend_cpu.js'),
      },
      {
        find: /@tensorflow\/tfjs-backend-webgl$/,
        replacement: path.resolve(__dirname, './vendor/tfjs/custom_tfjs_backend_webgl.js'),
      },
    ],
  });

const withoutNodeBuiltins = () =>
  alias({
    entries: [
      {
        find: /^util$/,
        replacement: path.resolve(__dirname, './vendor/tfjs/node_util_shim.js'),
      },
      {
        find: /^(crypto|node-fetch)$/,
        replacement: path.resolve(__dirname, './vendor/tfjs/node_empty_module.js'),
      },
    ],
  });

export default [
  {
    input: './src/index.ts',
    output: {
      name: pkg.name,
      file: pkg.browser,
      format: 'umd',
      exports: 'named',
      banner: banner.trim(),
      sourcemap: false,
    },
    plugins: [
      customTfjsBackends(),
      withoutNodeBuiltins(),
      json(),
      typescript({ tsconfig: './tsconfig.module.json', target: 'ES2015' }),
      resolve(),
      commonjs({ transformMixedEsModules: true, ignoreTryCatch: false }),
      terser(),
    ],
  },
  {
    input: './src/index.ts',
    output: {
      dir: path.dirname(pkg.main),
      format: 'cjs',
      exports: 'named',
      banner: banner.trim(),
      sourcemap: false,
      preserveModules: true,
    },
    plugins: [json(), typescript({ tsconfig: './tsconfig.module.json' })],
    external: Object.getOwnPropertyNames(pkg.dependencies),
  },
  {
    input: './src/index.ts',
    output: {
      dir: path.dirname(pkg.module),
      format: 'es',
      banner: banner.trim(),
      sourcemap: false,
      preserveModules: true,
    },
    plugins: [
      json(),
      typescript({
        tsconfig: './tsconfig.module.json',
        declaration: true,
        declarationMap: false,
        declarationDir: path.dirname(pkg.module),
      }),
    ],
    external: Object.getOwnPropertyNames(pkg.dependencies),
  },
  {
    input: './wasm/src/entry.ts',
    output: {
      file: './dist/wasm/shevchenko.qjs.js',
      format: 'es',
      banner: banner.trim(),
      sourcemap: false,
    },
    plugins: [
      customTfjsBackends(),
      json(),
      typescript({ tsconfig: './wasm/tsconfig.json' }),
      resolve(),
      commonjs(),
      license({ thirdParty: { output: path.resolve(__dirname, './dist/wasm/js-licenses.txt') } }),
    ],
  },
];
