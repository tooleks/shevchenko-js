import json
import os
import threading
from pathlib import Path

import pytest
import wasmtime

import shevchenko_wasm
from shevchenko_wasm import (
    DeclensionOutput,
    ExtensionError,
    GrammaticalGender,
    InputValidationError,
    Shevchenko,
    ShevchenkoRuntimeError,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
WASM_PATH = Path(os.environ.get("SHEVCHENKO_WASM", REPO_ROOT / "dist" / "wasm" / "shevchenko.wasm"))
TEST_DATA_PATH = REPO_ROOT / "src" / "anthroponym-declension" / "anthroponym-inflector.test-data.json"
CUSTOM_FIELD_EXTENSION = REPO_ROOT / "wasm" / "test" / "fixtures" / "custom-field-extension.mjs"
GRAMMATICAL_CASES = ["nominative", "genitive", "dative", "accusative", "instrumental", "locative", "vocative"]

TARAS = {
    "gender": GrammaticalGender.MASCULINE,
    "given_name": "Тарас",
    "patronymic_name": "Григорович",
    "family_name": "Шевченко",
}


@pytest.fixture(autouse=True)
def wasm_path(monkeypatch):
    if not WASM_PATH.exists():
        pytest.fail(f"{WASM_PATH} is missing. Run npm run build:wasm first.")
    monkeypatch.setattr(shevchenko_wasm, "WASM_PATH", WASM_PATH)
    # The module-level functions are bound to one object, so each test starts it afresh.
    shevchenko_wasm._default.__init__()
    return WASM_PATH


def test_inflects_with_module_functions():
    assert shevchenko_wasm.in_vocative(**TARAS) == DeclensionOutput(
        given_name="Тарасе", patronymic_name="Григоровичу", family_name="Шевченку"
    )


def test_inflects_with_an_object():
    sh = Shevchenko(WASM_PATH)

    assert sh.in_instrumental(**TARAS) == DeclensionOutput(
        given_name="Тарасом", patronymic_name="Григоровичем", family_name="Шевченком"
    )


@pytest.mark.parametrize("person", json.loads(TEST_DATA_PATH.read_text("utf-8"))[:20])
def test_matches_the_library_test_data(person):
    family_name, given_name, patronymic_name = person["grammaticalCases"]["nominative"].split(" ")
    for grammatical_case in GRAMMATICAL_CASES:
        output = getattr(shevchenko_wasm, f"in_{grammatical_case}")(
            gender=person["gender"],
            given_name=given_name,
            patronymic_name=patronymic_name,
            family_name=family_name,
        )

        actual = f"{output.family_name} {output.given_name} {output.patronymic_name}"
        assert actual == person["grammaticalCases"][grammatical_case]


def test_accepts_the_gender_as_a_string():
    output = shevchenko_wasm.in_dative(gender="feminine", given_name="Леся")

    assert output == DeclensionOutput(given_name="Лесі")


def test_leaves_missing_names_empty():
    output = shevchenko_wasm.in_genitive(gender=GrammaticalGender.FEMININE, family_name="Косач")

    assert output == DeclensionOutput(family_name="Косач")


def test_detects_the_gender():
    gender = shevchenko_wasm.detect_gender(given_name="Лариса", patronymic_name="Петрівна")

    assert gender is GrammaticalGender.FEMININE
    assert shevchenko_wasm.detect_gender(family_name="Ковальчук") is None


def test_reports_the_library_version():
    package = json.loads((REPO_ROOT / "package.json").read_text("utf-8"))

    assert shevchenko_wasm.version() == package["version"]


@pytest.mark.parametrize(
    "call",
    [
        lambda: shevchenko_wasm.in_vocative(gender="neuter", given_name="Тарас"),
        lambda: shevchenko_wasm.in_vocative(gender=GrammaticalGender.MASCULINE),
        lambda: shevchenko_wasm.detect_gender(),
    ],
)
def test_raises_input_validation_error_for_invalid_input(call):
    with pytest.raises(InputValidationError) as error:
        call()

    assert isinstance(error.value, ValueError)


def test_recovers_after_a_crash(monkeypatch):
    sh = Shevchenko(WASM_PATH)
    sh.in_vocative(**TARAS)

    def crash(self, function_name, payload=None):
        self._exports[function_name](self._store, -16, 64)

    with monkeypatch.context() as patch:
        patch.setattr(shevchenko_wasm._Instance, "call", crash)
        with pytest.raises(ShevchenkoRuntimeError) as error:
            sh.in_vocative(**TARAS)

    assert isinstance(error.value.__cause__, wasmtime.Trap)
    assert sh.in_vocative(**TARAS).given_name == "Тарасе"


def test_starts_a_new_instance_when_out_of_memory():
    sh = Shevchenko(WASM_PATH)
    sh.in_vocative(**TARAS)
    instance = sh._local.instance
    exports = instance._exports

    class OutOfMemory:
        def __getitem__(self, name):
            return (lambda store, size: 0) if name == "alloc" else exports[name]

    instance._exports = OutOfMemory()
    with pytest.raises(ShevchenkoRuntimeError, match="out of memory"):
        sh.in_vocative(**TARAS)

    assert sh.in_vocative(**TARAS).given_name == "Тарасе"
    assert sh._local.instance is not instance


def test_rejects_an_unsupported_abi_version(monkeypatch):
    monkeypatch.setattr(shevchenko_wasm, "ABI_VERSION", 2)

    with pytest.raises(ShevchenkoRuntimeError, match="ABI version 1"):
        Shevchenko(WASM_PATH).version()


def test_uses_one_instance_per_thread():
    sh = Shevchenko(WASM_PATH)
    results = {}

    def work(index):
        output = sh.in_vocative(**TARAS)
        results[index] = (id(sh._local.instance), output.given_name)

    threads = [threading.Thread(target=work, args=(i,)) for i in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len({instance for instance, _ in results.values()}) == 4
    assert {name for _, name in results.values()} == {"Тарасе"}


@pytest.mark.skipif(not hasattr(os, "fork"), reason="the platform cannot fork")
@pytest.mark.filterwarnings("ignore:This process .* is multi-threaded:DeprecationWarning")
def test_works_in_a_forked_process():
    shevchenko_wasm.in_vocative(**TARAS)
    read_fd, write_fd = os.pipe()

    pid = os.fork()
    if pid == 0:
        try:
            os.write(write_fd, shevchenko_wasm.in_vocative(**TARAS).given_name.encode("utf-8"))
        finally:
            os._exit(0)

    os.close(write_fd)
    os.waitpid(pid, 0)
    with os.fdopen(read_fd, "rb") as pipe:
        assert pipe.read().decode("utf-8") == "Тарасе"


def test_functions_match_the_module_exports():
    module = wasmtime.Module.from_file(wasmtime.Engine(), str(WASM_PATH))
    exports = {export.name for export in module.exports if export.name.startswith("in_")} | {"detect_gender"}
    functions = {
        name
        for name in dir(shevchenko_wasm)
        if (name.startswith("in_") or name == "detect_gender") and callable(getattr(shevchenko_wasm, name))
    }

    assert functions == exports
    assert all(callable(getattr(Shevchenko, name, None)) for name in exports)


PERSON = {"gender": GrammaticalGender.MASCULINE, "given_name": "Тарас", "custom_field": "друг"}


def test_loads_an_extension():
    assert shevchenko_wasm.load_extension(CUSTOM_FIELD_EXTENSION) == ["custom_field"]


def test_inflects_extension_fields():
    shevchenko_wasm.load_extension(CUSTOM_FIELD_EXTENSION)

    assert shevchenko_wasm.in_instrumental(**PERSON) == DeclensionOutput(
        given_name="Тарасом", extra_fields={"custom_field": "другом"}
    )


def test_maps_extension_field_names_to_snake_case(tmp_path):
    extension = tmp_path / "nick-name-extension.mjs"
    extension.write_text(
        "export default () => ({ fieldNames: ['nickName'], afterInflect: async (grammaticalCase, input) =>"
        " input.nickName == null ? {} : { nickName: input.nickName.toUpperCase() } });",
        "utf-8",
    )

    assert shevchenko_wasm.load_extension(extension) == ["nick_name"]
    output = shevchenko_wasm.in_genitive(gender="masculine", given_name="Тарас", nick_name="кобзар")
    assert output.extra_fields == {"nick_name": "КОБЗАР"}


def test_rejects_fields_no_extension_declares():
    with pytest.raises(TypeError, match="custom_field"):
        shevchenko_wasm.in_vocative(**PERSON)


def test_raises_extension_error_for_a_broken_extension(tmp_path):
    extension = tmp_path / "broken-extension.mjs"
    extension.write_text("export default (", "utf-8")

    with pytest.raises(ExtensionError, match="SyntaxError"):
        shevchenko_wasm.load_extension(extension)

    assert shevchenko_wasm.in_vocative(gender="masculine", given_name="Тарас").given_name == "Тарасе"
    with pytest.raises(TypeError):
        shevchenko_wasm.in_vocative(**PERSON)


def test_loads_extensions_in_other_threads():
    shevchenko_wasm.load_extension(CUSTOM_FIELD_EXTENSION)
    results = []

    thread = threading.Thread(target=lambda: results.append(shevchenko_wasm.in_dative(**PERSON)))
    thread.start()
    thread.join()

    assert results[0].extra_fields == shevchenko_wasm.in_dative(**PERSON).extra_fields != {}


def test_loads_extensions_of_an_object_in_other_threads():
    sh = Shevchenko(WASM_PATH)
    sh.load_extension(CUSTOM_FIELD_EXTENSION)
    results = []

    thread = threading.Thread(target=lambda: results.append(sh.in_instrumental(**PERSON)))
    thread.start()
    thread.join()

    assert results[0].extra_fields == {"custom_field": "другом"}


def test_keeps_extensions_after_a_crash(monkeypatch):
    sh = Shevchenko(WASM_PATH)
    sh.load_extension(CUSTOM_FIELD_EXTENSION)

    def crash(self, function_name, payload=None):
        self._exports[function_name](self._store, -16, 64)

    with monkeypatch.context() as patch:
        patch.setattr(shevchenko_wasm._Instance, "call", crash)
        with pytest.raises(ShevchenkoRuntimeError):
            sh.in_vocative(**PERSON)

    assert sh.in_instrumental(**PERSON).extra_fields == {"custom_field": "другом"}


@pytest.mark.skipif(not hasattr(os, "fork"), reason="the platform cannot fork")
@pytest.mark.filterwarnings("ignore:This process .* is multi-threaded:DeprecationWarning")
def test_keeps_extensions_in_a_forked_process():
    shevchenko_wasm.load_extension(CUSTOM_FIELD_EXTENSION)
    read_fd, write_fd = os.pipe()

    pid = os.fork()
    if pid == 0:
        try:
            custom_field = shevchenko_wasm.in_instrumental(**PERSON).extra_fields["custom_field"]
            os.write(write_fd, custom_field.encode("utf-8"))
        finally:
            os._exit(0)

    os.close(write_fd)
    os.waitpid(pid, 0)
    with os.fdopen(read_fd, "rb") as pipe:
        assert pipe.read().decode("utf-8") == "другом"


def test_keeps_extensions_of_an_object_separate():
    shevchenko_wasm.load_extension(CUSTOM_FIELD_EXTENSION)

    with pytest.raises(TypeError):
        Shevchenko(WASM_PATH).in_instrumental(**PERSON)
