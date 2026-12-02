# Python example

`shevchenko_wasm.py` declines Ukrainian personal names in Python with [shevchenko.wasm](../../README.md) and [wasmtime-py](https://github.com/bytecodealliance/wasmtime-py). It is not published as a package: copy it into your project.

## Setup

The example needs Python 3.11 or newer.

1. Copy `shevchenko_wasm.py` into your project.
2. Download `shevchenko.wasm` from the [latest release](https://github.com/tooleks/shevchenko-js/releases/latest/download/shevchenko.wasm) and put it next to `shevchenko_wasm.py`.
3. Install wasmtime.

```bash
pip install "wasmtime~=51.0.0"
```

## Usage

Declines a name in the vocative case.

```python
from shevchenko_wasm import GrammaticalGender, in_vocative

name = in_vocative(
    gender=GrammaticalGender.MASCULINE,
    given_name="Тарас",
    patronymic_name="Григорович",
    family_name="Шевченко",
)
print(name)  # DeclensionOutput(given_name='Тарасе', patronymic_name='Григоровичу', family_name='Шевченку')
```

Detects the grammatical gender before declining a name.

```python
from shevchenko_wasm import detect_gender, in_vocative

name = {"given_name": "Лариса", "patronymic_name": "Петрівна", "family_name": "Косач-Квітка"}

gender = detect_gender(**name)  # GrammaticalGender.FEMININE
if gender is None:
    raise ValueError("Failed to detect grammatical gender.")

print(in_vocative(gender=gender, **name))
```

Loads the module from another path.

```python
from shevchenko_wasm import Shevchenko

shevchenko = Shevchenko("/opt/shevchenko/shevchenko.wasm")
print(shevchenko.in_genitive(gender="feminine", given_name="Леся"))
```

Loads an extension to decline more fields.

```python
from shevchenko_wasm import in_instrumental, load_extension

load_extension("custom-field-extension.mjs")  # ["custom_field"]

name = in_instrumental(gender="masculine", given_name="Тарас", custom_field="друг")
print(name.extra_fields)  # {'custom_field': 'другом'}
```

## Notes

* `gender` takes a `GrammaticalGender` or its string value, for example `"feminine"`.
* Invalid input raises `InputValidationError`, a subclass of `ValueError`. A failure of the module raises `ShevchenkoRuntimeError`, and the next call starts a new module instance.
* A `Shevchenko` object works in any thread: it keeps one module instance per thread. The module-level functions are the methods of one such object with the default settings.
* The module compiles once per process, which takes a fraction of a second. Pass `compilation_cache=True` to `Shevchenko` to cache the compiled code on disk with [wasmtime's cache](https://bytecodealliance.github.io/wasmtime/cli-cache.html).
* The functions are synchronous. In asyncio code, run them with `asyncio.to_thread`.
* Forked processes, for example gunicorn workers, work. A child process reuses the code its parent compiled.
* An extension is a file in the [extension format](../../README.md#extension-format).
* An extension works only for the object that loaded it, in every thread, and every new module instance loads it again, for example after a failure or a fork. The module-level `load_extension` loads it for the module-level functions. A broken extension raises `ExtensionError`.
* Fields of extensions use snake_case in Python, for example `custom_field` for `customField`. A field that no loaded extension declares raises `TypeError`.

## Tests

The tests use the module built from this repository.

```bash
npm run build:wasm
pip install -r wasm/examples/python/requirements.txt
python -m pytest wasm/examples/python
```
