# Python example

`shevchenko_wasm.py` declines Ukrainian personal names in Python. It uses [shevchenko.wasm](../../README.md) and [wasmtime-py](https://github.com/bytecodealliance/wasmtime-py). It is not a published package. Copy it into your project.

## Setup

The example needs Python 3.11 or newer.

1. Copy `shevchenko_wasm.py` into your project.
2. Download `shevchenko.wasm` from the [latest release](https://github.com/tooleks/shevchenko-js/releases/latest/download/shevchenko.wasm). Put it in the same directory as `shevchenko_wasm.py`.
3. Install wasmtime:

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

Loads the module from a different path.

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

* `gender` accepts a `GrammaticalGender` or its string value, for example `"feminine"`.
* Invalid input raises `InputValidationError`, a subclass of `ValueError`. If the module fails, the call raises `ShevchenkoRuntimeError`, and the next call creates a new module instance.
* You can use a `Shevchenko` object from any thread. It keeps one module instance for each thread. The module-level functions are methods of one such object with the default settings.
* The module compiles once per process. This takes less than a second. To cache the compiled code on disk, pass `compilation_cache=True` to `Shevchenko`. This uses the [wasmtime cache](https://bytecodealliance.github.io/wasmtime/cli-cache.html).
* The functions are synchronous. In asyncio code, call them with `asyncio.to_thread`.
* Forked processes, for example gunicorn workers, are supported. A child process uses the code that its parent compiled.
* An extension is a single JavaScript file in the [extension format](../../README.md#extension-format).
* An extension works only for the object that loaded it. It works in all threads. Each new module instance loads it again, for example after a failure or a fork. The module-level `load_extension` loads an extension for the module-level functions. If an extension is broken, the call raises `ExtensionError`.
* In Python, extension fields use snake_case, for example `custom_field` for `customField`. A field that no loaded extension declares raises `TypeError`.

## Tests

The tests use the module that you build from this repository.

```bash
npm run build:wasm
pip install -r wasm/examples/python/requirements.txt
python -m pytest wasm/examples/python
```
