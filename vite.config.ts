import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const offline = process.env.OFFLINE === '1', console_ = process.env.CONSOLE === '1', ai = process.env.AI === '1';
// WEB=1 is for scripts/web.mjs: every page at an address of its own, and links to the console, if there is one, instead of the console itself
const web = process.env.WEB === '1';
const entry = { name: 'entry-of-the-website', transformIndexHtml: { order: 'pre' as const, handler: (html: string) => (web ? html.replace('/src/offline.tsx', '/src/web.tsx') : html) } };
// LIST=file writes down which modules went into the build, for scripts/notices.mjs
const record = { name: 'record-modules', generateBundle(_: unknown, bundle: Record<string, { type: string; modules?: object }>) { if (process.env.LIST) fs.writeFileSync(process.env.LIST, JSON.stringify([...new Set(Object.values(bundle).flatMap((c) => Object.keys(c.modules ?? {})))])); } };

// a build gets the styles of the parts that are in it, and no others. So taking src/ai away doesn't change the other two files by a byte
const without = [...(ai && !web ? [] : ['./ai/**']), ...(console_ && !web ? [] : ['./console/**'])];
const styles = { name: 'styles-of-this-build', enforce: 'pre' as const, transform: (code: string, id: string) => (/\/src\/theme\.css$/.test(id.split('?')[0]) ? code.replace("@source '../index.html';", (m) => [m, ...without.map((x) => `@source not '${x}';`)].join('\n')) : undefined) };

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [entry, styles, react(), tailwindcss(), record, ...(offline ? [viteSingleFile({ removeViteModuleLoader: true })] : [])],
  define: { __OFFLINE__: JSON.stringify(offline), __CONSOLE__: JSON.stringify(console_), __AI_HOSTS__: JSON.stringify((process.env.AI_HOSTS ?? '').split(/[\s,]+/).filter(Boolean)) },
  resolve: { alias: {
    '#pages': path.resolve(import.meta.dirname, offline ? 'src/pages.offline.ts' : 'src/pages.web.ts'),
    // the build that is only the playbook has not a line of the console in it
    '#console': path.resolve(import.meta.dirname, !console_ ? 'src/console/none.ts' : web ? 'src/ui/doorlink.tsx' : 'src/console/index.tsx'),
    // and the console has not a line of the AI guide in it, unless it is built with AI=1
    '#ai': path.resolve(import.meta.dirname, ai && !web ? 'src/ai/index.tsx' : 'src/console/no-ai.ts'),
  } },
  ssr: { noExternal: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: offline ? 100_000_000 : 4096 },
});
