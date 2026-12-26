// Punto de entrada de js/vendor-unrar.js: el extractor de node-unrar-js y su WebAssembly en un solo archivo.
import { Extractor } from 'node-unrar-js/esm/js/Extractor.js';
import { getUnrar } from 'node-unrar-js/esm/js/unrar.singleton.js';
import wasm from 'node-unrar-js/esm/js/unrar.wasm';
self.UnrarLib = { Extractor, load: () => getUnrar({ wasmBinary: wasm }) };
