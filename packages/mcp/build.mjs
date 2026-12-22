/* Two servers, each bundled with the calculation engine and the MCP SDK into
   one file:
   · the calculators, which run with plain `node`. Copied into the web app's
     public folder so the site can serve it as a download.
   · the online connection, which runs as a Supabase Edge Function. */
import { build } from 'esbuild';
import { mkdirSync, copyFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'dist/investor-toolkit-mcp.mjs');
await build({
  entryPoints: [resolve(here, 'src/server.ts')],
  bundle: true, platform: 'node', format: 'esm', target: 'node18',
  outfile: out, legalComments: 'none',
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
const pub = resolve(here, '../../apps/web/public/mcp');
mkdirSync(pub, { recursive: true });
copyFileSync(out, resolve(pub, 'investor-toolkit-mcp.mjs'));
console.log('built', out);

const online = resolve(here, '../../supabase/functions/toolkit-mcp/index.js');
await build({
  entryPoints: [resolve(here, 'src/online.ts')],
  bundle: true, platform: 'browser', format: 'esm', target: 'es2022',
  outfile: online, legalComments: 'none', minify: true,
});
console.log('built', online);
