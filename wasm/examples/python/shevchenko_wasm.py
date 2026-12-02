from __future__ import annotations

import json
import os
import re
import threading
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

import wasmtime

ABI_VERSION = 1
WASM_PATH = Path(__file__).with_name("shevchenko.wasm")

_STATUS_OK = 0
_STATUS_INVALID_INPUT = 1


class ShevchenkoError(Exception):
    """Base class for the errors of this module."""


class InputValidationError(ShevchenkoError, ValueError):
    """The input is invalid, e.g. an unknown gender or no names at all."""


class ShevchenkoRuntimeError(ShevchenkoError, RuntimeError):
    """The WebAssembly module failed. This is a bug, not a problem with the input."""


class ExtensionError(ShevchenkoError):
    """The extension could not be loaded, e.g. because of a syntax error in it."""


class GrammaticalGender(StrEnum):
    MASCULINE = "masculine"
    FEMININE = "feminine"


@dataclass(frozen=True, slots=True, kw_only=True)
class DeclensionOutput:
    given_name: str | None = None
    patronymic_name: str | None = None
    family_name: str | None = None
    extra_fields: dict[str, str] = field(default_factory=dict)


# Protocol: how a call travels through the module's memory.


class _CompiledModule:
    def __init__(self, wasm_path: Path, compilation_cache: bool, inherited: _CompiledModule | None = None) -> None:
        config = wasmtime.Config()
        if compilation_cache:
            config.cache = True
        self.engine = wasmtime.Engine(config)
        if inherited is None:
            self.module = wasmtime.Module.from_file(self.engine, str(wasm_path))
        else:
            # Compiling in a forked child hangs on the parent's compiler threads, so reuse the parent's code.
            self.module = wasmtime.Module.deserialize(self.engine, inherited.module.serialize())
        self.linker = wasmtime.Linker(self.engine)
        self.linker.define_wasi()


class _Instance:
    def __init__(self, compiled: _CompiledModule) -> None:
        self._store = wasmtime.Store(compiled.engine)
        self._store.set_wasi(wasmtime.WasiConfig())
        exports = compiled.linker.instantiate(self._store, compiled.module).exports(self._store)
        exports["_initialize"](self._store)

        abi_version = exports["abi_version"](self._store)
        if abi_version != ABI_VERSION:
            raise ShevchenkoRuntimeError(
                f"shevchenko.wasm has ABI version {abi_version}, this wrapper supports {ABI_VERSION}."
            )
        self._exports = exports
        self._memory = exports["memory"]
        self.extension_count = 0
        self.broken = False

    def _invoke(self, function_name: str, data: bytes | None) -> tuple[int, Any]:
        store = self._store
        fn = self._exports[function_name]
        if data is None:
            status = fn(store)
        else:
            ptr = self._exports["alloc"](store, len(data))
            if ptr == 0:
                # Writing to address 0 would corrupt the module's memory, so the instance is given up.
                self.broken = True
                raise ShevchenkoRuntimeError("shevchenko.wasm is out of memory.")
            self._memory.write(store, data, ptr)
            status = fn(store, ptr, len(data))
            self._exports["free"](store, ptr)

        result_ptr = self._exports["result_ptr"](store)
        result_len = self._exports["result_len"](store)
        # read() looks the memory up again, so it is safe after the memory grew during the call.
        body = json.loads(self._memory.read(store, result_ptr, result_ptr + result_len).decode("utf-8"))
        if status not in (_STATUS_OK, _STATUS_INVALID_INPUT):
            raise ShevchenkoRuntimeError(_describe(body))
        return status, body

    def call(self, function_name: str, payload: Any = None) -> Any:
        data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        status, body = self._invoke(function_name, data)
        if status == _STATUS_INVALID_INPUT:
            raise InputValidationError(body["message"])
        return body

    def load_extension(self, source: bytes) -> list[str]:
        status, body = self._invoke("load_extension", source)
        if status == _STATUS_INVALID_INPUT:
            raise ExtensionError(_describe(body))
        self.extension_count += 1
        return body["fieldNames"]


def _describe(error: dict[str, str]) -> str:
    stack = error.get("stack")
    return f"{error['name']}: {error['message']}" + (f"\n{stack}" if stack else "")


def _to_snake_case(name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


_compiled_lock = threading.Lock()
_compiled_modules: dict[tuple[int, Path, bool], _CompiledModule] = {}


def _compile(wasm_path: Path, compilation_cache: bool) -> _CompiledModule:
    # A forked child gets its own engine, so the process id is part of the key.
    pid = os.getpid()
    key = (pid, wasm_path.resolve(), compilation_cache)
    with _compiled_lock:
        compiled = _compiled_modules.get(key)
        if compiled is None:
            inherited = next(
                (other for other_key, other in _compiled_modules.items() if other_key[1:] == key[1:]),
                None,
            )
            compiled = _compiled_modules[key] = _CompiledModule(wasm_path, compilation_cache, inherited)
        return compiled


class Shevchenko:
    """Declines Ukrainian personal names with shevchenko.wasm.

    An object can be used from any thread: it keeps one module instance per thread,
    and its extensions work in all of them.
    """

    def __init__(self, wasm_path: str | os.PathLike[str] | None = None, *, compilation_cache: bool = False) -> None:
        self._wasm_path = Path(wasm_path) if wasm_path is not None else None
        self._compilation_cache = compilation_cache
        self._local = threading.local()
        self._extensions_lock = threading.RLock()
        self._extension_sources: list[bytes] = []
        # Field names of the extensions, snake_case to the names the module uses.
        self._extension_fields: dict[str, str] = {}

    def _ready_instance(self) -> _Instance:
        local = self._local
        instance: _Instance | None = getattr(local, "instance", None)
        # A forked child inherits the parent's thread-local instance, which it cannot use.
        if instance is None or instance.broken or local.pid != os.getpid():
            wasm_path = self._wasm_path if self._wasm_path is not None else WASM_PATH
            instance = local.instance = _Instance(_compile(wasm_path, self._compilation_cache))
            local.pid = os.getpid()
        with self._extensions_lock:
            pending = self._extension_sources[instance.extension_count :]
        for source in pending:
            instance.load_extension(source)
        return instance

    def _call(self, function_name: str, payload: Any = None) -> Any:
        try:
            return self._ready_instance().call(function_name, payload)
        except (wasmtime.Trap, wasmtime.WasmtimeError) as error:
            # After a trap the module's state is undefined, so the next call starts a new instance.
            self._local.instance = None
            raise ShevchenkoRuntimeError(f"shevchenko.wasm crashed: {error}") from error

    def load_extension(self, path: str | os.PathLike[str]) -> list[str]:
        """Loads a shevchenko.js extension for this object in every thread and returns the fields it adds."""
        source = Path(path).read_bytes()
        with self._extensions_lock:
            try:
                field_names = self._ready_instance().load_extension(source)
            except (wasmtime.Trap, wasmtime.WasmtimeError) as error:
                self._local.instance = None
                raise ShevchenkoRuntimeError(f"shevchenko.wasm crashed: {error}") from error
            self._extension_sources.append(source)
            self._extension_fields.update({_to_snake_case(name): name for name in field_names})
        return [_to_snake_case(name) for name in field_names]

    def _inflect(
        self,
        function_name: str,
        gender: GrammaticalGender | str,
        given_name: str | None,
        patronymic_name: str | None,
        family_name: str | None,
        extra_fields: dict[str, str],
    ) -> DeclensionOutput:
        with self._extensions_lock:
            fields = dict(self._extension_fields)
        unknown = sorted(set(extra_fields) - set(fields))
        if unknown:
            raise TypeError(f"Unknown fields {unknown}: no loaded extension declares them.")

        output = self._call(
            function_name,
            {
                "gender": gender,
                "givenName": given_name,
                "patronymicName": patronymic_name,
                "familyName": family_name,
                **{fields[name]: value for name, value in extra_fields.items()},
            },
        )
        names = {module_name: name for name, module_name in fields.items()}
        return DeclensionOutput(
            given_name=output.get("givenName"),
            patronymic_name=output.get("patronymicName"),
            family_name=output.get("familyName"),
            extra_fields={names[key]: value for key, value in output.items() if key in names},
        )

    def in_nominative(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                      patronymic_name: str | None = None, family_name: str | None = None,
                      **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_nominative", gender, given_name, patronymic_name, family_name, extra_fields)

    def in_genitive(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                    patronymic_name: str | None = None, family_name: str | None = None,
                    **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_genitive", gender, given_name, patronymic_name, family_name, extra_fields)

    def in_dative(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                  patronymic_name: str | None = None, family_name: str | None = None,
                  **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_dative", gender, given_name, patronymic_name, family_name, extra_fields)

    def in_accusative(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                      patronymic_name: str | None = None, family_name: str | None = None,
                      **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_accusative", gender, given_name, patronymic_name, family_name, extra_fields)

    def in_instrumental(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                        patronymic_name: str | None = None, family_name: str | None = None,
                        **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_instrumental", gender, given_name, patronymic_name, family_name, extra_fields)

    def in_locative(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                    patronymic_name: str | None = None, family_name: str | None = None,
                    **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_locative", gender, given_name, patronymic_name, family_name, extra_fields)

    def in_vocative(self, *, gender: GrammaticalGender | str, given_name: str | None = None,
                    patronymic_name: str | None = None, family_name: str | None = None,
                    **extra_fields: str) -> DeclensionOutput:
        return self._inflect("in_vocative", gender, given_name, patronymic_name, family_name, extra_fields)

    def detect_gender(self, *, given_name: str | None = None, patronymic_name: str | None = None,
                      family_name: str | None = None) -> GrammaticalGender | None:
        gender = self._call(
            "detect_gender",
            {"givenName": given_name, "patronymicName": patronymic_name, "familyName": family_name},
        )
        return None if gender is None else GrammaticalGender(gender)

    def version(self) -> str:
        """The version of the shevchenko.js library inside the module."""
        return self._call("version")


# Module-level functions: the methods of one Shevchenko object with the default settings.

_default = Shevchenko()

load_extension = _default.load_extension
in_nominative = _default.in_nominative
in_genitive = _default.in_genitive
in_dative = _default.in_dative
in_accusative = _default.in_accusative
in_instrumental = _default.in_instrumental
in_locative = _default.in_locative
in_vocative = _default.in_vocative
detect_gender = _default.detect_gender
version = _default.version
