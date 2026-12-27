// Decoder for GLBs that use EXT_meshopt_compression. The WebAssembly build is
// used when the page allows it. When it does not, the script build gives the
// same bytes more slowly.
import {
  MeshoptDecoder as WasmDecoder,
  type MeshoptDecoderApi,
} from "three/addons/libs/meshopt_decoder.module.js";
import { MeshoptDecoder as ScriptDecoder } from "three/addons/libs/meshopt-decoder-js.mjs";

// A page that forbids WebAssembly leaves `ready` undefined or rejected. Keep
// that rejection from surfacing as an unhandled error; the script build is used
// instead.
WasmDecoder.ready?.catch(() => {});

let decoder: Promise<MeshoptDecoderApi> | undefined;

export function meshoptDecoder(): Promise<MeshoptDecoderApi> {
  decoder ??= (async () => {
    try {
      await WasmDecoder.ready;
      if (WasmDecoder.supported) return WasmDecoder;
    } catch {
      // WebAssembly was refused. Fall through to the script build.
    }
    return { ...ScriptDecoder, supported: true, ready: Promise.resolve() };
  })();
  return decoder;
}
