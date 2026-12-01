#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
# Relative paths keep absolute checkout paths out of the binary.
cd "$ROOT"

./wasm/scripts/setup-toolchain.sh > /dev/null

# shellcheck source=toolchain.env
source wasm/toolchain.env
TOOLCHAIN_DIR=wasm/.toolchain
SDK_DIR="$TOOLCHAIN_DIR/wasi-sdk-$WASI_SDK_VERSION"
QJS_DIR="$TOOLCHAIN_DIR/quickjs-ng-$QUICKJS_NG_VERSION"
LIBC_LICENSES_DIR="$TOOLCHAIN_DIR/wasi-libc-licenses-$WASI_LIBC_COMMIT"
OUT_DIR=dist/wasm
OBJ_DIR="$OUT_DIR/obj"
BUNDLE="$OUT_DIR/shevchenko.qjs.js"

if [ ! -f "$BUNDLE" ]; then
  echo "$BUNDLE is missing. Run npm run build first." >&2
  exit 1
fi

VERSION=$(node -p "require('./package.json').version")
CC="$SDK_DIR/bin/clang"
CFLAGS=(
  --target=wasm32-wasip1
  --sysroot="$SDK_DIR/share/wasi-sysroot"
  -O2
  -ffile-prefix-map="$ROOT"=.
  -I "$QJS_DIR"
)

mkdir -p "$OBJ_DIR"

# A single -s strips the source but keeps line numbers for stack traces.
"$QJS_DIR/qjsc" -m -s -N shevchenko_bytecode -n shevchenko.js -o "$OBJ_DIR/bytecode.c" "$BUNDLE"

"$CC" "${CFLAGS[@]}" -c "$QJS_DIR/quickjs-amalgam.c" -o "$OBJ_DIR/quickjs.o"
"$CC" "${CFLAGS[@]}" -c "$OBJ_DIR/bytecode.c" -o "$OBJ_DIR/bytecode.o"
"$CC" "${CFLAGS[@]}" -DSHEVCHENKO_VERSION="\"$VERSION\"" -c wasm/src/reactor.c -o "$OBJ_DIR/reactor.o"

# --strip-debug drops DWARF but keeps the name section, so traps show function names.
"$CC" "${CFLAGS[@]}" -mexec-model=reactor \
  "$OBJ_DIR/reactor.o" "$OBJ_DIR/bytecode.o" "$OBJ_DIR/quickjs.o" \
  -lm \
  -Wl,-z,stack-size=2097152 \
  -Wl,--strip-debug \
  -o "$OUT_DIR/shevchenko.wasm"

node wasm/scripts/third-party-licenses.mjs \
  "$BUNDLE" "$OUT_DIR/js-licenses.txt" "$QJS_DIR" "$LIBC_LICENSES_DIR" "$OUT_DIR/THIRD_PARTY_LICENSES.txt"

(
  cd "$OUT_DIR"
  if command -v sha256sum > /dev/null; then
    sha256sum shevchenko.wasm > shevchenko.wasm.sha256
  else
    shasum -a 256 shevchenko.wasm > shevchenko.wasm.sha256
  fi
)

echo "$OUT_DIR/shevchenko.wasm ($(wc -c < "$OUT_DIR/shevchenko.wasm") bytes)"
