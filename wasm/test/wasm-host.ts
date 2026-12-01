import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { WASI } from 'node:wasi';

export const WASM_PATH = path.resolve(__dirname, '../../dist/wasm/shevchenko.wasm');

export interface CallResult {
  status: number;
  body: string;
}

interface Exports {
  memory: WebAssembly.Memory;
  alloc(size: number): number;
  free(ptr: number): void;
  result_ptr(): number;
  result_len(): number;
  abi_version(): number;
  version(): number;
  init(): number;
  [name: string]: unknown;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export class WasmHost {
  readonly module: WebAssembly.Module;
  readonly exports: Exports;

  private constructor(module: WebAssembly.Module, exports: Exports) {
    this.module = module;
    this.exports = exports;
  }

  static async load(): Promise<WasmHost> {
    if (!existsSync(WASM_PATH)) {
      throw new Error(`${WASM_PATH} is missing. Run npm run build:wasm first.`);
    }
    const wasi = new WASI({ version: 'preview1' });
    const module = await WebAssembly.compile(readFileSync(WASM_PATH));
    const instance = await WebAssembly.instantiate(module, wasi.getImportObject() as never);
    wasi.initialize(instance);
    return new WasmHost(module, instance.exports as unknown as Exports);
  }

  readResult(): string {
    const { memory, result_ptr, result_len } = this.exports;
    return decoder.decode(new Uint8Array(memory.buffer, result_ptr(), result_len()));
  }

  callBytes(functionName: string, bytes: Uint8Array): CallResult {
    const { memory, alloc, free } = this.exports;
    const fn = this.exports[functionName] as (ptr: number, len: number) => number;
    const ptr = alloc(bytes.length);
    if (ptr === 0) {
      throw new Error('shevchenko.wasm is out of memory.');
    }
    new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes);
    const status = fn(ptr, bytes.length);
    free(ptr);
    return { status, body: this.readResult() };
  }

  call(functionName: string, input: unknown): CallResult {
    const json = typeof input === 'string' ? input : JSON.stringify(input);
    return this.callBytes(functionName, encoder.encode(json));
  }

  callJson(functionName: string, input: unknown): unknown {
    const { status, body } = this.call(functionName, input);
    if (status !== 0) {
      throw new Error(`${functionName} returned status ${status}: ${body}`);
    }
    return JSON.parse(body);
  }
}
