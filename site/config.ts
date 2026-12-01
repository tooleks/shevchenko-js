import pkg from './node_modules/shevchenko/package.json';

export default {
  library: {
    displayName: `${pkg.name}.js`,
    name: pkg.name,
    version: pkg.version,
    apiSpecPath: '/api-spec/',
    npmUrl: 'https://www.npmjs.com/package/shevchenko',
    gitHubUrl: 'https://github.com/tooleks/shevchenko-js',
    dockerHubUrl: 'https://hub.docker.com/r/tooleks/shevchenko',
    wasmGuideUrl: 'https://github.com/tooleks/shevchenko-js/tree/main/wasm',
    issuesUrl: 'https://github.com/tooleks/shevchenko-js/issues',
    licenseUrl: 'https://github.com/tooleks/shevchenko-js/blob/main/LICENSE',
    umdBundlePath: '/path/to/shevchenko.min.js',
  },
  militaryExtension: {
    name: 'shevchenko-ext-military',
    gitHubUrl: 'https://github.com/tooleks/shevchenko-ext-military',
  },
  content: {
    gitHubRepository: 'tooleks/shevchenko-js',
    gitHubIssueSearchUrl: 'https://api.github.com/search/issues',
  },
};
