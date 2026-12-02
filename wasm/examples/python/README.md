# Python example

`shevchenko_wasm.py` declines Ukrainian personal names in Python with [shevchenko.wasm](../../README.md) and [wasmtime-py](https://github.com/bytecodealliance/wasmtime-py). It is not published as a package: copy it into your project.

## Setup

1. Copy `shevchenko_wasm.py` into your project.
2. Download `shevchenko.wasm` from the [latest release](https://github.com/tooleks/shevchenko-js/releases/latest/download/shevchenko.wasm) and put it next to `shevchenko_wasm.py`.
3. Install wasmtime. The example needs Python 3.11 or newer.

```bash
pip install "wasmtime~=51.0.0"
```

## Usage

Decline a name in the vocative case.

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

Detect the grammatical gender before declining a name.

```python
from shevchenko_wasm import detect_gender, in_vocative

name = {"given_name": "Лариса", "patronymic_name": "Петрівна", "family_name": "Косач-Квітка"}

gender = detect_gender(**name)  # GrammaticalGender.FEMININE
if gender is None:
    raise ValueError("Failed to detect grammatical gender.")

print(in_vocative(gender=gender, **name))
```

Use an object to load the module from another path.

```python
from shevchenko_wasm import Shevchenko

shevchenko = Shevchenko("/opt/shevchenko/shevchenko.wasm")
print(shevchenko.in_genitive(gender="feminine", given_name="Леся"))
```

Load an extension to decline more fields.

```python
from shevchenko_wasm import in_instrumental, load_extension

load_extension("occupation-extension.mjs")  # ["occupation"]

name = in_instrumental(gender="masculine", given_name="Тарас", occupation="письменник")
print(name.extra_fields)  # {'occupation': 'письменником'}
```

## Notes

* Invalid input raises `InputValidationError`, a subclass of `ValueError`. A failure of the module raises `ShevchenkoRuntimeError`, and the next call starts a new module instance.
* The module-level functions keep one module instance per thread. A `Shevchenko` object is not thread-safe, so use one per thread.
* The module compiles once per process, which takes a fraction of a second. Pass `compilation_cache=True` to `Shevchenko` to cache the compiled code on disk with [wasmtime's cache](https://bytecodealliance.github.io/wasmtime/cli-cache.html).
* The functions are synchronous. In asyncio code, run them with `asyncio.to_thread`.
* Forked processes, for example gunicorn workers, work. A child process reuses the code its parent compiled.
* An extension loaded with the module-level `load_extension` works in every thread, and every new module instance loads it again, for example after a failure or a fork. An extension loaded with `Shevchenko.load_extension` works only for that object. A broken extension raises `ExtensionError`.
* Fields of extensions use snake_case in Python, for example `military_rank` for `militaryRank`. A field that no loaded extension declares raises `TypeError`.

## Tests

The tests use the module built from this repository.

```bash
npm run build:wasm
pip install -r wasm/examples/python/requirements.txt
python -m pytest wasm/examples/python
```
