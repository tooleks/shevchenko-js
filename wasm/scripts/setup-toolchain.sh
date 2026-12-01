#!/usr/bin/env bash
set -euo pipefail

WASM_DIR=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=../toolchain.env
source "$WASM_DIR/toolchain.env"
TOOLCHAIN_DIR=${TOOLCHAIN_DIR:-$WASM_DIR/.toolchain}

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) SDK_PLATFORM=x86_64-linux QJSC_PLATFORM=linux-x86_64 ;;
  Linux-aarch64 | Linux-arm64) SDK_PLATFORM=arm64-linux QJSC_PLATFORM=linux-aarch64 ;;
  Darwin-x86_64) SDK_PLATFORM=x86_64-macos QJSC_PLATFORM=darwin-x86_64 ;;
  Darwin-arm64) SDK_PLATFORM=arm64-macos QJSC_PLATFORM=darwin-arm64 ;;
  *) echo "Unsupported platform: $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac

sha256() {
  if command -v sha256sum > /dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

download() {
  local url=$1 out=$2 expected=$3
  echo "Downloading $url"
  curl --fail --location --silent --show-error --retry 3 --output "$out.part" "$url"
  local actual
  actual=$(sha256 "$out.part")
  if [ "$actual" != "$expected" ]; then
    rm -f "$out.part"
    echo "Checksum mismatch for $url: expected $expected, got $actual" >&2
    exit 1
  fi
  mv "$out.part" "$out"
}

mkdir -p "$TOOLCHAIN_DIR"

SDK_DIR="$TOOLCHAIN_DIR/wasi-sdk-$WASI_SDK_VERSION"
if [ ! -x "$SDK_DIR/bin/clang" ]; then
  sdk_sha_var="WASI_SDK_SHA256_${SDK_PLATFORM//-/_}"
  sdk_archive="$TOOLCHAIN_DIR/wasi-sdk.tar.gz"
  download \
    "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${WASI_SDK_VERSION%%.*}/wasi-sdk-$WASI_SDK_VERSION-$SDK_PLATFORM.tar.gz" \
    "$sdk_archive" "${!sdk_sha_var}"
  rm -rf "$SDK_DIR" "$SDK_DIR.part"
  mkdir -p "$SDK_DIR.part"
  tar -xzf "$sdk_archive" -C "$SDK_DIR.part" --strip-components=1
  mv "$SDK_DIR.part" "$SDK_DIR"
  rm -f "$sdk_archive"
fi

QJS_DIR="$TOOLCHAIN_DIR/quickjs-ng-$QUICKJS_NG_VERSION"
if [ ! -x "$QJS_DIR/qjsc" ] || [ ! -f "$QJS_DIR/quickjs-amalgam.c" ] || [ ! -f "$QJS_DIR/LICENSE" ]; then
  qjs_release="https://github.com/quickjs-ng/quickjs/releases/download/v$QUICKJS_NG_VERSION"
  qjsc_sha_var="QJSC_SHA256_${QJSC_PLATFORM//-/_}"
  rm -rf "$QJS_DIR" "$QJS_DIR.part"
  mkdir -p "$QJS_DIR.part"
  download "$qjs_release/quickjs-amalgam.zip" "$QJS_DIR.part/quickjs-amalgam.zip" "$QUICKJS_NG_AMALGAM_SHA256"
  unzip -q "$QJS_DIR.part/quickjs-amalgam.zip" -d "$QJS_DIR.part"
  rm "$QJS_DIR.part/quickjs-amalgam.zip"
  # qjsc must come from the same release as the engine because the bytecode format changes between versions.
  download "$qjs_release/qjsc-$QJSC_PLATFORM" "$QJS_DIR.part/qjsc" "${!qjsc_sha_var}"
  chmod +x "$QJS_DIR.part/qjsc"
  download "https://raw.githubusercontent.com/quickjs-ng/quickjs/v$QUICKJS_NG_VERSION/LICENSE" \
    "$QJS_DIR.part/LICENSE" "$QUICKJS_NG_LICENSE_SHA256"
  mv "$QJS_DIR.part" "$QJS_DIR"
fi

# wasi-sdk ships no license files, so take them from the wasi-libc commit it is built from.
LIBC_LICENSES_DIR="$TOOLCHAIN_DIR/wasi-libc-licenses-$WASI_LIBC_COMMIT"
if [ ! -d "$LIBC_LICENSES_DIR" ]; then
  libc_source="https://raw.githubusercontent.com/WebAssembly/wasi-libc/$WASI_LIBC_COMMIT"
  rm -rf "$LIBC_LICENSES_DIR.part"
  mkdir -p "$LIBC_LICENSES_DIR.part"
  download "$libc_source/LICENSE" "$LIBC_LICENSES_DIR.part/LICENSE" "$WASI_LIBC_LICENSE_SHA256"
  download "$libc_source/LICENSE-MIT" "$LIBC_LICENSES_DIR.part/LICENSE-MIT" "$WASI_LIBC_LICENSE_MIT_SHA256"
  download "$libc_source/LICENSE-APACHE" "$LIBC_LICENSES_DIR.part/LICENSE-APACHE" "$WASI_LIBC_LICENSE_APACHE_SHA256"
  download "$libc_source/libc-top-half/musl/COPYRIGHT" \
    "$LIBC_LICENSES_DIR.part/musl-COPYRIGHT" "$WASI_LIBC_MUSL_COPYRIGHT_SHA256"
  download "$libc_source/libc-bottom-half/cloudlibc/LICENSE" \
    "$LIBC_LICENSES_DIR.part/cloudlibc-LICENSE" "$WASI_LIBC_CLOUDLIBC_LICENSE_SHA256"
  mv "$LIBC_LICENSES_DIR.part" "$LIBC_LICENSES_DIR"
fi

echo "wasi-sdk $WASI_SDK_VERSION: $SDK_DIR"
echo "QuickJS-NG $QUICKJS_NG_VERSION: $QJS_DIR"
echo "wasi-libc licenses: $LIBC_LICENSES_DIR"
