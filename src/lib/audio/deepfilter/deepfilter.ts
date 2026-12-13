/**
 * Minimal, sandboxed loader for the DeepFilterNet3 WebAssembly build
 * (libDF `wasm` feature: df_create / df_process_frame / ...).
 *
 * We do NOT use the wasm-bindgen generated `df.js`. Its imports give the
 * module powerful capabilities (`new Function(...)`, Node `require`, the real
 * global object). Here every import is implemented by us and the module only
 * ever sees:
 *   - typed arrays over its own memory,
 *   - a frozen stand-in "global" exposing only crypto.getRandomValues.
 * So even a tampered binary cannot reach the network, DOM or storage.
 *
 * Works in a Web Worker and in Node (for tests). No DOM/worker APIs used.
 */

export interface DeepFilter {
  /** Samples per frame (480 at 48 kHz). */
  frameLength: number;
  /** Denoises exactly one frame. Returns a new array of the same length. */
  processFrame(input: Float32Array): Float32Array;
  /** Max noise attenuation in dB (100 = unlimited, lower = gentler). */
  setAttenuationLimit(db: number): void;
  /** Post-filter strength, 0 (off) to about 0.05. */
  setPostFilterBeta(beta: number): void;
}

/** Sample rate the model expects. */
export const DEEPFILTER_SAMPLE_RATE = 48000;

/**
 * Algorithmic delay of DeepFilterNet3 (STFT overlap + 2 lookahead frames) in
 * samples at 48 kHz. Output lags input by this much; the pipeline trims it.
 * Verified by the cross-correlation test in the repo's audio tests.
 */
export const DEEPFILTER_DELAY_SAMPLES = 1440;

type ImportFn = (...args: number[]) => unknown;

export async function createDeepFilter(
  wasmBytes: BufferSource,
  modelBytes: Uint8Array,
  attenuationLimitDb = 100
): Promise<DeepFilter> {
  // --- wasm-bindgen object heap (indices 128..131 are fixed constants) ---
  const heap: unknown[] = new Array(128).fill(undefined);
  heap.push(undefined, null, true, false);
  let heapNext = heap.length;

  const getObject = (idx: number) => heap[idx];
  const addHeapObject = (obj: unknown) => {
    if (heapNext === heap.length) heap.push(heap.length + 1);
    const idx = heapNext;
    heapNext = heap[idx] as number;
    heap[idx] = obj;
    return idx;
  };
  const dropObject = (idx: number) => {
    if (idx < 132) return;
    heap[idx] = heapNext;
    heapNext = idx;
  };
  const takeObject = (idx: number) => {
    const ret = getObject(idx);
    dropObject(idx);
    return ret;
  };

  // eslint-disable-next-line prefer-const
  let exports: WebAssembly.Exports & {
    memory: WebAssembly.Memory;
    __wbindgen_malloc: (size: number, align: number) => number;
    __wbindgen_exn_store: (idx: number) => void;
    df_create: (ptr: number, len: number, attenLim: number) => number;
    df_get_frame_length: (st: number) => number;
    df_process_frame: (st: number, ptr: number, len: number) => number;
    df_set_atten_lim: (st: number, db: number) => void;
    df_set_post_filter_beta: (st: number, beta: number) => void;
  };

  const decoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
  const bytes = () => new Uint8Array(exports.memory.buffer);
  const readString = (ptr: number, len: number) => decoder.decode(bytes().subarray(ptr >>> 0, (ptr >>> 0) + len));

  // The only "global" the module can ever obtain.
  const safeCrypto = Object.freeze({
    getRandomValues: (arr: Uint8Array) => globalThis.crypto.getRandomValues(arr),
  });
  const safeGlobal = Object.freeze({ crypto: safeCrypto });
  const returnSafeGlobal = () => safeGlobal;

  const handleError = (fn: () => unknown) => {
    try {
      return fn();
    } catch (e) {
      exports.__wbindgen_exn_store(addHeapObject(e));
    }
  };
  const denied = (what: string) => () => handleError(() => {
    throw new Error(`deepfilter sandbox: ${what} is not available`);
  });

  // Imports keyed by name WITHOUT wasm-bindgen's hash suffix.
  const impl: Record<string, ImportFn> = {
    __wbindgen_object_drop_ref: (i) => { takeObject(i); },
    __wbindgen_object_clone_ref: (i) => addHeapObject(getObject(i)),
    __wbindgen_is_object: (i) => { const v = getObject(i); return typeof v === 'object' && v !== null; },
    __wbindgen_is_string: (i) => typeof getObject(i) === 'string',
    __wbindgen_is_function: (i) => typeof getObject(i) === 'function',
    __wbindgen_is_undefined: (i) => getObject(i) === undefined,
    __wbindgen_string_new: (p, l) => addHeapObject(readString(p, l)),
    __wbindgen_memory: () => addHeapObject(exports.memory),
    __wbindgen_throw: (p, l) => { throw new Error(readString(p, l)); },

    // Global object lookups: only our frozen stand-in, never the real one.
    __wbg_self: () => addHeapObject(safeGlobal),
    __wbg_globalThis: () => addHeapObject(safeGlobal),
    __wbg_window: denied('window'),
    __wbg_global: denied('global'),
    // `new Function(...)`: only the getrandom/js-sys idiom "return this".
    __wbg_newnoargs: (p, l) => {
      const body = readString(p, l);
      if (body !== 'return this') throw new Error(`deepfilter sandbox: refused Function(${JSON.stringify(body)})`);
      return addHeapObject(returnSafeGlobal);
    },
    __wbg_call: (fnIdx) => handleError(() => {
      if (getObject(fnIdx) !== returnSafeGlobal) throw new Error('deepfilter sandbox: call refused');
      return addHeapObject(safeGlobal);
    }),

    // Node.js paths of getrandom: always unavailable.
    __wbg_process: () => addHeapObject(undefined),
    __wbg_versions: () => addHeapObject(undefined),
    __wbg_node: () => addHeapObject(undefined),
    __wbg_require: denied('require'),
    __wbg_msCrypto: () => addHeapObject(undefined),
    __wbg_randomFillSync: denied('randomFillSync'),

    // Web crypto via the stand-in only.
    __wbg_crypto: (i) => addHeapObject((getObject(i) as { crypto?: unknown })?.crypto),
    __wbg_getRandomValues: (c, arr) => handleError(() => {
      if (getObject(c) !== safeCrypto) throw new Error('deepfilter sandbox: unexpected crypto object');
      safeCrypto.getRandomValues(getObject(arr) as Uint8Array);
    }),

    // Typed-array helpers over the module's own memory.
    __wbg_buffer: (i) => addHeapObject((getObject(i) as WebAssembly.Memory | ArrayBufferView).buffer),
    __wbg_newwithlength: (n) => addHeapObject(new Uint8Array(n >>> 0)),
    __wbg_set: (a, b, off) => { (getObject(a) as Uint8Array).set(getObject(b) as Uint8Array, off >>> 0); },
    __wbg_subarray: (a, s, e) => addHeapObject((getObject(a) as Uint8Array).subarray(s >>> 0, e >>> 0)),
  };

  const wasmModule = await WebAssembly.compile(wasmBytes);
  const imports: Record<string, Record<string, ImportFn>> = {};

  // `__wbg_new_*` and `__wbg_newwithbyteoffsetandlength_*` each exist twice
  // (Uint8Array, then Float32Array, in import order). This matches the pinned,
  // SHA-256-verified binary (see scripts/fetch-deepfilter.js); processFrame
  // also checks that it really gets a Float32Array back.
  const typedCtors: Record<string, (Uint8ArrayConstructor | Float32ArrayConstructor)[]> = {
    __wbg_new: [Uint8Array, Float32Array],
    __wbg_newwithbyteoffsetandlength: [Uint8Array, Float32Array],
  };
  const seen: Record<string, number> = {};

  for (const imp of WebAssembly.Module.imports(wasmModule)) {
    if (imp.kind !== 'function') throw new Error(`deepfilter: unexpected import kind ${imp.kind} (${imp.name})`);
    const base = imp.name.replace(/_[0-9a-f]{16}$/, '');
    let fn: ImportFn | undefined;

    if (base in typedCtors) {
      const n = (seen[base] = (seen[base] ?? -1) + 1);
      const Ctor = typedCtors[base][n];
      if (!Ctor) throw new Error(`deepfilter: unexpected extra import ${imp.name}`);
      fn = base === '__wbg_new'
        ? (src) => addHeapObject(new Ctor(getObject(src) as ArrayBuffer))
        : (buf, off, len) => addHeapObject(new Ctor(getObject(buf) as ArrayBuffer, off >>> 0, len >>> 0));
    } else {
      fn = impl[base];
    }
    if (!fn) throw new Error(`deepfilter: unknown import ${imp.module}.${imp.name}`);
    (imports[imp.module] ??= {})[imp.name] = fn;
  }

  const instance = await WebAssembly.instantiate(wasmModule, imports);
  exports = instance.exports as typeof exports;

  const pass = (data: Uint8Array | Float32Array) => {
    const elemSize = data.BYTES_PER_ELEMENT;
    const ptr = exports.__wbindgen_malloc(data.length * elemSize, elemSize) >>> 0;
    if (data instanceof Float32Array) new Float32Array(exports.memory.buffer).set(data, ptr / 4);
    else bytes().set(data, ptr);
    return ptr;
  };

  const state = exports.df_create(pass(modelBytes), modelBytes.length, attenuationLimitDb) >>> 0;
  const frameLength = exports.df_get_frame_length(state) >>> 0;

  return {
    frameLength,
    processFrame(input) {
      if (input.length !== frameLength) throw new Error(`deepfilter: frame must be ${frameLength} samples`);
      const out = takeObject(exports.df_process_frame(state, pass(input), input.length));
      if (!(out instanceof Float32Array)) throw new Error('deepfilter: unexpected output type');
      return out;
    },
    setAttenuationLimit(db) {
      exports.df_set_atten_lim(state, db);
    },
    setPostFilterBeta(beta) {
      exports.df_set_post_filter_beta(state, beta);
    },
  };
}
