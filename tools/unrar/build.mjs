// Regenera js/vendor-unrar.js. Solo hace falta al cambiar de versión de node-unrar-js.
//   npm install --no-save esbuild node-unrar-js@2.0.2 && npm run build:unrar
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const at = f => new URL(f, import.meta.url).pathname;
await build({
  entryPoints: [at('entry.mjs')], outfile: at('../../js/vendor-unrar.js'), bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
  loader: { '.wasm': 'binary' }, external: ['fs', 'path', 'crypto'], legalComments: 'none', banner: { js: readFileSync(at('cabecera.txt'), 'utf8').trim() },
});
