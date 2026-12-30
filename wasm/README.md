# shevchenko.wasm

`shevchenko.wasm` is shevchenko.js built as a WebAssembly module. Use it to decline Ukrainian personal names in other languages, such as Python, Go, Rust or PHP, without Node.js. The module contains the [QuickJS-NG](https://github.com/quickjs-ng/quickjs) engine and the library compiled to QuickJS bytecode. It gives the same results as the npm package of the same version.

The module runs an interpreter inside WebAssembly, so it is about 40 times slower than the npm package in Node.js (see [Performance](#performance)). In JavaScript, use the npm package.

## Download

Each [release](https://github.com/tooleks/shevchenko-js/releases) has these files:

| File | Contents |
| --- | --- |
| `shevchenko.wasm` | The module |
| `shevchenko.wasm.sha256` | The SHA-256 checksum of the module |
| `THIRD_PARTY_LICENSES.txt` | The licenses of the code in the module |

The latest version is at `https://github.com/tooleks/shevchenko-js/releases/latest/download/shevchenko.wasm`. A specific version is at `https://github.com/tooleks/shevchenko-js/releases/download/v<version>/shevchenko.wasm`.

Check the file against the checksum:

```bash
sha256sum -c shevchenko.wasm.sha256
```

Check that the release workflow of this repository built the file:

```bash
gh attestation verify shevchenko.wasm --repo tooleks/shevchenko-js
```

If you distribute `shevchenko.wasm`, for example in your own package, include `THIRD_PARTY_LICENSES.txt` with it.

## Examples

* [Python](examples/python): a wrapper for [wasmtime-py](https://github.com/bytecodealliance/wasmtime-py). Copy it into your project.

## Interface

The module is a [WASI](https://wasi.dev) preview 1 reactor. It has no `main` function. Instead, it exports functions. It imports only `wasi_snapshot_preview1`. It does not need files, network access or threads.

### Exports

#### Declension

| Export | Signature | Description |
| --- | --- | --- |
| `in_nominative` | `(ptr: i32, len: i32) -> i32` | Declines a name in the nominative case |
| `in_genitive` | `(ptr: i32, len: i32) -> i32` | Declines a name in the genitive case |
| `in_dative` | `(ptr: i32, len: i32) -> i32` | Declines a name in the dative case |
| `in_accusative` | `(ptr: i32, len: i32) -> i32` | Declines a name in the accusative case |
| `in_instrumental` | `(ptr: i32, len: i32) -> i32` | Declines a name in the instrumental case |
| `in_locative` | `(ptr: i32, len: i32) -> i32` | Declines a name in the locative case |
| `in_vocative` | `(ptr: i32, len: i32) -> i32` | Declines a name in the vocative case |
| `detect_gender` | `(ptr: i32, len: i32) -> i32` | Detects the grammatical gender of a name |

Each function takes a JSON document and returns a [status code](#errors). The result is also a JSON document.

#### Memory and results

| Export | Signature | Description |
| --- | --- | --- |
| `memory` | memory | The memory of the module |
| `alloc` | `(size: i32) -> i32` | Allocates `size` bytes in the module memory |
| `free` | `(ptr: i32) -> ()` | Frees memory that `alloc` returned |
| `result_ptr` | `() -> i32` | The address of the last result |
| `result_len` | `() -> i32` | The length of the last result in bytes |

#### Lifecycle

| Export | Signature | Description |
| --- | --- | --- |
| `_initialize` | `() -> ()` | Prepares the C runtime. Call it once, before any other export |
| `init` | `() -> i32` | Loads the library before the first call. Optional |
| `abi_version` | `() -> i32` | The version of this interface. See [Versioning](#versioning) |
| `version` | `() -> i32` | Returns status `0`. The result is the library version as a JSON string, for example `"3.6.0"` |
| `load_extension` | `(ptr: i32, len: i32) -> i32` | Loads an extension. See [Extensions](#extensions) |

### Initialization

Call `_initialize` once after you create an instance. This is the same for all WASI reactors. Some hosts call it for you, for example `wasi.initialize(instance)` in Node.js.

The library loads on the first call. To load it at startup and see load errors early, call `init`. `init` returns a status code like the other functions. A second call to `init` does nothing. `abi_version` and `version` work before the library loads.

### Calling a function

WebAssembly functions take and return only numbers, so JSON goes through the module memory.

1. Encode the input JSON as UTF-8. Do not add a terminating zero byte.
2. Call `alloc` with the length in bytes, and copy the bytes to the returned address. If `alloc` returns 0, the module is out of memory. Do not write anything. Drop the instance and create a new one.
3. Call the function with the address and the length. Keep the returned status code.
4. Call `free` with the address.
5. Read `result_len()` bytes at `result_ptr()` and decode them as UTF-8 JSON.

```text
instance = instantiate("shevchenko.wasm", WASI preview 1)
instance._initialize()
assert instance.abi_version() == 1

input = utf8('{"gender":"masculine","givenName":"Тарас","familyName":"Шевченко"}')
ptr = instance.alloc(length(input))
assert ptr != 0  # out of memory
instance.memory[ptr : ptr + length(input)] = input
status = instance.in_vocative(ptr, length(input))
instance.free(ptr)

start = instance.result_ptr()
output = utf8_decode(instance.memory[start : start + instance.result_len()])
# status == 0, output == '{"givenName":"Тарасе","familyName":"Шевченку"}'
```

* Lengths are in bytes, not characters. A Cyrillic letter is 2 bytes.
* The module memory can grow during a call. After each call, get a new view of the memory. Do not keep an old one. For example, in JavaScript, create a new `Uint8Array` over `memory.buffer`.
* The result belongs to the module. Do not free it. It is valid until the next call of any export, so copy it first.

### Input and output

The JSON documents follow the [JavaScript API](https://shevchenko-js.tooleks.com/api-spec/).

The declension functions take an object with these fields. They return the same names in the requested case.

| Field | Type | Description |
| --- | --- | --- |
| `gender` | `"masculine"` or `"feminine"` | The grammatical gender. Required |
| `givenName` | string | The given name (ім'я) |
| `patronymicName` | string | The patronymic name (по батькові) |
| `familyName` | string | The family name (прізвище) |

```json
{"gender": "masculine", "givenName": "Тарас", "patronymicName": "Григорович", "familyName": "Шевченко"}
```

```json
{"givenName": "Тарасе", "patronymicName": "Григоровичу", "familyName": "Шевченку"}
```

`detect_gender` takes the same object without `gender`. It returns `"masculine"`, `"feminine"`, or `null` if it cannot detect the gender.

```json
{"givenName": "Лариса", "patronymicName": "Петрівна"}
```

```json
"feminine"
```

* The input must have at least one name. The names must be in Ukrainian and in the nominative case.
* A name field with `null` is the same as a missing field.
* The output has only the names from the input. It does not include missing names, and it does not set them to `null`.
* The module ignores unknown input fields.
* The input can have at most 64 levels of nesting. The module rejects deeper input with status `1`.
* The output names are in Unicode NFC form.

### Errors

| Status | Meaning | What to do |
| --- | --- | --- |
| `0` | Success. The result is the output JSON | |
| `1` | Invalid input: not UTF-8, not JSON, rejected by the library, or an extension that cannot load | Fix the input or the extension |
| `2` | Internal error | Report a bug |

Treat any other non-zero status as an internal error.

If there is an error, the result is a JSON object with the `name` and `message` of the error. Internal errors and errors in extension code can also have a `stack`.

```json
{"name": "InputValidationError", "message": "The \"gender\" parameter must be one of the following: \"masculine\", \"feminine\"."}
```

Use the status code in your logic, not `name`. The messages of the library validation errors are the same as in the JavaScript API.

A trap, for example a memory access out of bounds, means a bug in the module or in the wrapper, such as a wrong address. After a trap, the instance is broken. Drop it and create a new one.

## Extensions

An extension adds fields that the module declines together with the name. The module does not contain extensions. To add one to an instance, call `load_extension`.

### Extension format

An extension is a single JavaScript file with these properties:

* It is an ES module in UTF-8.
* Its default export is the extension factory. This is the same function that `registerExtension` takes in JavaScript. The factory returns `{ fieldNames, afterInflect }`.
* It imports only `shevchenko`. This module has the default export and the same named exports as the npm package, but not `registerExtension`. The file must include all other code.
* It uses only standard JavaScript. It does not use Node.js or browser APIs such as `process`, `Buffer` or `fetch`.
* Its `peerDependencies` show which versions of the module it supports.

### Loading an extension

Call `load_extension` like the other functions. As the input, give the source code of the extension instead of JSON. The result lists the fields that the extension adds.

```json
{"fieldNames": ["customField"]}
```

After this, the declension functions accept these fields in the input and return them in the output.

```json
{"gender": "masculine", "givenName": "Тарас", "customField": "друг"}
```

```json
{"givenName": "Тарасом", "customField": "другом"}
```

* An extension works only in the instance that loaded it, and only for later calls. Load your extensions into each new instance, including an instance that replaces one after a trap.
* Load each extension only once. You cannot unload an extension. To remove it, create a new instance.
* Extensions run in the order that you loaded them. If two extensions return the same field, the output has the value from the extension that loaded last.
* Deep recursion in the JavaScript functions of an extension throws a `RangeError`. Deep recursion inside `JSON.parse`, `JSON.stringify` or `eval` that an extension calls causes a trap.

### Extension errors

If an extension cannot load, `load_extension` returns status `1` and registers nothing. The instance continues to work, unless the extension changed built-in objects (see [Trust](#trust)). The error has a `stack` if the error is in the extension code.

* **No memory stays in use** if the module has a syntax error or imports something other than `shevchenko`.
* **The compiled module stays in memory** until you replace the instance in these cases: the module imports a name that `shevchenko` does not export, the module throws while it runs, the module has no default export that is a function, or the factory throws or returns something other than `{ fieldNames, afterInflect }`. Do not try to load such an extension again in a loop.

If an extension throws during a declension call, the call returns status `2`. The `stack` shows the extension as `extension-<n>.js`. Here `n` is the number of `load_extension` calls in the instance, including failed calls.

### Trust

An extension runs inside the module. It cannot access files, the network or other processes. But it runs in the same JavaScript environment as the library, so it can change any result of its instance. It can also change built-in objects such as `Object.prototype`, and these changes stay even if the extension fails to load. Load only extensions that you trust, and check their checksums if the authors publish them.

An extension can also run forever or use a lot of memory. Limit its time with the limits of your host, for example fuel or epoch interruption in wasmtime. Limit its memory as described in [Memory](#memory). Handle a trap from a limit like any other trap.

## Usage notes

### Threads

An instance handles one call at a time. Do not call it from more than one thread at the same time. Use one instance per thread. Compile the module once and create all instances from it. Creating an instance takes milliseconds. Compiling the module takes longer.

### Memory

An instance uses about 3 MB of memory. This does not grow with the number of calls. Loaded extensions use more memory, and so do some failed extensions (see [Extension errors](#extension-errors)). The module does not set a memory limit. To set one, use the limits of your host, for example `StoreLimits` in wasmtime. Handle a trap from the limit like any other trap.

### Performance

The time of one call, measured on one machine, one call at a time:

| | npm package in Node.js | `shevchenko.wasm` in Node.js | `shevchenko.wasm` in Python |
| --- | --- | --- | --- |
| Full name | 0.25 ms | 10 ms | 11 ms |
| Given name only | 0.02 ms | 0.3 ms | 0.5 ms |
| Start, until the first result | 40 ms | 70 ms | 300 ms |

Most of the time is for family names. A small neural network decides how to decline feminine family names ending in `-а`, `-я` and masculine family names ending in `-ой`, `-ий`, `-ій`, `-их`. Other full names take less time. In Python, the start time includes the compilation of the module. This happens once per process.

## Versioning

The module has the same version as the library and is released with it. `version` returns this version.

`abi_version` returns the version of the interface in this document. It changes only when the interface changes in an incompatible way:

* an export gets a new name, is removed, or gets a new signature;
* the meaning of a status code changes;
* the way to call a function changes;
* an existing JSON field gets a new name, is removed, or gets a new type.

New exports and new output fields do not change `abi_version`. Check `abi_version` when you create an instance, and ignore unknown fields in the output.

## Building

The build needs Node.js and Linux or macOS. It downloads the pinned versions of [wasi-sdk](https://github.com/WebAssembly/wasi-sdk) and QuickJS-NG from [toolchain.env](toolchain.env) into `wasm/.toolchain` and checks their checksums.

```bash
npm ci
npm run build:wasm
npm run test:wasm
```

The build writes the module to `dist/wasm/shevchenko.wasm`.
