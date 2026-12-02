# shevchenko.wasm

`shevchenko.wasm` is shevchenko.js built as a WebAssembly module. It lets other languages, such as Python, Go, Rust or PHP, decline Ukrainian personal names without Node.js. The module contains the [QuickJS-NG](https://github.com/quickjs-ng/quickjs) engine and the library compiled to its bytecode, so it gives the same results as the npm package of the same version.

The module is an interpreter inside WebAssembly, so it is about 20 times slower than the npm package in Node.js (see [Performance](#performance)). In JavaScript, use the npm package.

## Download

Every [release](https://github.com/tooleks/shevchenko-js/releases) has these files:

| File | Contents |
| --- | --- |
| `shevchenko.wasm` | The module |
| `shevchenko.wasm.sha256` | The SHA-256 checksum of the module |
| `THIRD_PARTY_LICENSES.txt` | The licenses of the code built into the module |

The latest version is always at `https://github.com/tooleks/shevchenko-js/releases/latest/download/shevchenko.wasm`. A specific version is at `https://github.com/tooleks/shevchenko-js/releases/download/v<version>/shevchenko.wasm`.

Check the download against the checksum.

```bash
sha256sum -c shevchenko.wasm.sha256
```

Check that the module was built from this repository by its release workflow.

```bash
gh attestation verify shevchenko.wasm --repo tooleks/shevchenko-js
```

If you redistribute `shevchenko.wasm`, for example inside your own package, include `THIRD_PARTY_LICENSES.txt` with it.

## Examples

* [Python](examples/python) — a wrapper for [wasmtime-py](https://github.com/bytecodealliance/wasmtime-py) to copy into your project

## Interface

The module is a [WASI](https://wasi.dev) preview 1 reactor: it has no `main` function and exports functions instead. It imports nothing but `wasi_snapshot_preview1` and needs no files, network access or threads.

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

These functions take a JSON document and return a [status code](#errors). Their result is a JSON document too.

#### Memory and results

| Export | Signature | Description |
| --- | --- | --- |
| `memory` | memory | The module's memory |
| `alloc` | `(size: i32) -> i32` | Allocates `size` bytes in the module's memory |
| `free` | `(ptr: i32) -> ()` | Frees memory from `alloc` |
| `result_ptr` | `() -> i32` | The address of the last result |
| `result_len` | `() -> i32` | The length of the last result in bytes |

#### Lifecycle

| Export | Signature | Description |
| --- | --- | --- |
| `_initialize` | `() -> ()` | Prepares the C runtime. Call it once, before anything else |
| `init` | `() -> i32` | Loads the library ahead of the first call. Optional |
| `abi_version` | `() -> i32` | The version of this interface, see [Versioning](#versioning) |
| `version` | `() -> i32` | Returns status `0`. The result is the library version as a JSON string, e.g. `"3.6.0"` |
| `load_extension` | `(ptr: i32, len: i32) -> i32` | Loads an extension, see [Extensions](#extensions) |

### Initialization

Call `_initialize` once after creating an instance, as with any WASI reactor. Some hosts call it themselves, for example `wasi.initialize(instance)` in Node.js.

The library loads on the first call. Call `init` at startup to load it ahead of time and to find out early if it fails. `init` returns a status code like the other functions, and calling it again does nothing. `abi_version` and `version` work before the library loads.

### Calling a function

WebAssembly functions only take and return numbers, so JSON travels through the module's memory.

1. Encode the input JSON as UTF-8, without a terminating zero byte.
2. Call `alloc` with its length in bytes and copy the bytes to the returned address. If `alloc` returns 0, the module is out of memory: do not write anything, drop the instance and create a new one.
3. Call the function with the address and the length, and keep the returned status code.
4. Call `free` with the address.
5. Read `result_len()` bytes at `result_ptr()`, and decode them as UTF-8 JSON.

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

* Lengths are in bytes, not characters. A Cyrillic letter takes 2 bytes.
* The module's memory can grow during a call. Get a new view of the memory after every call instead of keeping one, for example a new `Uint8Array` over `memory.buffer` in JavaScript.
* The result belongs to the module. Do not free it. It stays valid until the next call of any export, so copy it first.

### Input and output

The JSON documents follow the [JavaScript API](https://shevchenko-js.tooleks.com/api-spec/).

The declension functions take an object with these fields and return the same names in the requested case.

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

`detect_gender` takes the same object without `gender` and returns `"masculine"`, `"feminine"` or `null` when the gender is unknown.

```json
{"givenName": "Лариса", "patronymicName": "Петрівна"}
```

```json
"feminine"
```

* At least one name is required. The names must be in Ukrainian and in the nominative case.
* `null` in a name field means the same as a missing field.
* The output has only the names given in the input. Missing names are left out, not set to `null`.
* The module ignores unknown input fields.
* The output names are in Unicode NFC form.

### Errors

| Status | Meaning | What to do |
| --- | --- | --- |
| `0` | Success. The result is the output JSON | |
| `1` | Invalid input: not UTF-8, not JSON, rejected by the library, or an extension that cannot be loaded | Fix the input or the extension |
| `2` | Internal error | Report a bug |

Treat any other non-zero status as an internal error.

On an error, the result is a JSON object with the error's `name` and `message`. It may also have a `stack`, for internal errors and for errors in an extension's code.

```json
{"name": "InputValidationError", "message": "The \"gender\" parameter must be one of the following: \"masculine\", \"feminine\"."}
```

Branch on the status code, not on `name`. The messages of the library's validation errors match the ones the JavaScript API throws.

A trap, for example a memory access out of bounds, means a bug in the module or in the wrapper, such as a wrong address. After a trap, the instance is broken: drop it and create a new one.

## Extensions

Extensions add fields that the module declines together with the name. The module contains none of them: load an extension into an instance with `load_extension`.

### Extension format

An extension is one file that meets these requirements:

* It is an ES module in UTF-8.
* Its default export is the extension factory, the same function that `registerExtension` takes in JavaScript. The factory returns `{ fieldNames, afterInflect }`.
* It imports only `shevchenko`: the default export and the same named exports as the npm package, except `registerExtension`. Everything else is bundled into the file.
* It uses only standard JavaScript, without Node.js or browser APIs such as `process`, `Buffer` or `fetch`.
* Its `peerDependencies` say which versions of the module it supports.

### Loading an extension

Call `load_extension` like the other functions, with the module's source code as the input instead of JSON. The result lists the fields the extension adds.

```json
{"fieldNames": ["customField"]}
```

After that, the declension functions take these fields in the input and return them in the output.

```json
{"gender": "masculine", "givenName": "Тарас", "customField": "друг"}
```

```json
{"givenName": "Тарасом", "customField": "другом"}
```

* An extension works for the calls after it is loaded, in this instance only. Load your extensions into every instance you create, including the one that replaces an instance after a trap.
* Load each extension once. There is no way to unload one: create a new instance instead.
* Extensions run in the order they were loaded. If two of them return the same field, the output has the value of the later one.

### Extension errors

If the extension cannot be loaded, `load_extension` returns status `1` and registers nothing, so the instance keeps working. The error has a `stack` when it points to the extension's code.

* **Nothing stays in memory** when the module has a syntax error or imports something other than `shevchenko`.
* **The compiled module stays in memory** until the instance is replaced when the module imports a name that `shevchenko` does not export, throws while it runs, has no default export that is a function, or when the factory throws or returns something other than `{ fieldNames, afterInflect }`. Do not retry such an extension in a loop.

If an extension throws during a declension call, the call returns status `2`. The `stack` shows the extension as `extension-<n>.js`, where `n` counts the calls of `load_extension` in the instance, failed ones included.

### Trust

An extension runs inside the module, without access to files, the network or other processes. It can still change any result of the instance it is loaded into, so load only extensions you trust, and check their checksums when their authors publish them. An extension can also loop forever or use a lot of memory. Limit its time with your host's limits, for example fuel or epoch interruption in wasmtime, limit its memory as described in [Memory](#memory), and treat a trap like any other trap.

## Usage notes

### Threads

An instance handles one call at a time, so do not call it from several threads at once. Use one instance per thread. Compile the module once and create the instances from it: a new instance takes milliseconds, the compilation takes longer.

### Memory

An instance uses about 5 MB of memory, and it does not grow with the number of calls. Loaded extensions add to it, and so do some failed ones, see [Extension errors](#extension-errors). The module sets no memory limit of its own. To limit it, use your host's limits, for example `StoreLimits` in wasmtime, and treat a trap from the limit like any other trap.

### Performance

The time of one call, measured with version 3.5.1 on one machine, one call at a time.

| | npm package in Node.js | `shevchenko.wasm` in Node.js | `shevchenko.wasm` in Python |
| --- | --- | --- | --- |
| Full name | 0.4 ms | 6 ms | 8 ms |
| Given name only | 0.03 ms | 0.5 ms | 0.7 ms |
| Start, until the first result | 100 ms | 45 ms | 370 ms |

Most of the time goes to family names: a small neural network decides how to decline each of them. In Python, the start includes compiling the module, which happens once per process.

## Versioning

The module is released together with the library and has the same version, which `version` returns.

`abi_version` returns the version of the interface described above. It changes only when the interface changes in an incompatible way:

* an export is renamed or removed, or its signature changes;
* the meaning of a status code changes;
* the way of calling a function changes;
* an existing JSON field is renamed or removed, or its type changes.

New exports and new output fields do not change `abi_version`. Check `abi_version` when you create an instance, and ignore unknown fields in the output.

## Building

The build needs Node.js and Linux or macOS. It downloads the pinned [wasi-sdk](https://github.com/WebAssembly/wasi-sdk) and QuickJS-NG versions from [toolchain.env](toolchain.env) into `wasm/.toolchain` and checks their checksums.

```bash
npm ci
npm run build:wasm
npm run test:wasm
```

The module is written to `dist/wasm/shevchenko.wasm`.
