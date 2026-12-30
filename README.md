# shevchenko.js

JavaScript library for the declension of Ukrainian personal names.

[![NPM Version](https://img.shields.io/npm/v/shevchenko?label=release)](https://github.com/tooleks/shevchenko-js/releases)
[![NPM Downloads](https://img.shields.io/npm/dm/shevchenko?label=npm%20downloads)](https://www.npmjs.com/package/shevchenko)
[![Docker Pulls](https://img.shields.io/docker/pulls/tooleks/shevchenko)](https://hub.docker.com/r/tooleks/shevchenko)

## Links

* [Try it out](https://shevchenko-js.tooleks.com/en-US/) / [Демонстрація](https://shevchenko-js.tooleks.com)
* [API specification](https://shevchenko-js.tooleks.com/api-spec/)
* [Source code](https://github.com/tooleks/shevchenko-js)
* [License](https://github.com/tooleks/shevchenko-js/blob/main/LICENSE)

## Other platforms

* [HTTP API](https://hub.docker.com/r/tooleks/shevchenko) — a Docker image that runs the library as a web service
* [WebAssembly](https://github.com/tooleks/shevchenko-js/tree/main/wasm) — a module for Python, Go, Rust and other languages
* [.NET](https://github.com/Alrighter/vidminok) — a community port to C#

## Extensions

* [Military extension](https://github.com/tooleks/shevchenko-ext-military) — declension of Ukrainian military ranks and appointments

## User guide

### Installation

Install the library with [npm](https://docs.npmjs.com):

```bash
npm install shevchenko
```

### Import

The library is available as a CommonJS module, an ECMAScript module and a minified UMD bundle.

#### CommonJS

```JavaScript
const shevchenko = require('shevchenko');
```

#### ECMAScript module

```JavaScript
import * as shevchenko from 'shevchenko';
```

#### UMD

Load `dist/umd/shevchenko.min.js` from the package with a `<script>` tag. It exposes the library as the global `shevchenko` variable.

```HTML
<script type="text/javascript" src="/path/to/shevchenko.min.js"></script>
```

### Use cases

#### Declining names

Declines a full name in the vocative case.

```JavaScript
const shevchenko = require('shevchenko');

async function main() {
  const name = {
    givenName: 'Тарас',
    patronymicName: 'Григорович',
    familyName: 'Шевченко'
  };

  const vocative = await shevchenko.inVocative({ ...name, gender: 'masculine' });

  console.log(vocative); // { givenName: "Тарасе", patronymicName: "Григоровичу", familyName: "Шевченку" }
}

main().catch((error) => console.error(error));
```

#### Detecting grammatical gender

Detects the grammatical gender before declining a name.

```JavaScript
const shevchenko = require('shevchenko');

async function main() {
  const name = {
    givenName: 'Лариса',
    patronymicName: 'Петрівна',
    familyName: 'Косач-Квітка'
  };

  const gender = await shevchenko.detectGender(name); // "feminine"
  if (gender == null) {
    throw new Error('Failed to detect grammatical gender.');
  }

  const vocative = await shevchenko.inVocative({ ...name, gender });

  console.log(vocative); // { givenName: "Ларисо", patronymicName: "Петрівно", familyName: "Косач-Квітко" }
}

main().catch((error) => console.error(error));
```
