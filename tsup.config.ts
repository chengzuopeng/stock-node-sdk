import { defineConfig } from 'tsup';
import { readFileSync } from 'node:fs';

const PKG_VERSION = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    router: 'src/router/index.ts',
    indicators: 'src/indicators/index.ts',
    symbols: 'src/symbols/index.ts',
    signals: 'src/signals/index.ts',
    screener: 'src/screener/index.ts',
    cache: 'src/cache.ts',
    errors: 'src/errors/index.ts',
    cli: 'src/cli.ts',
    mcp: 'src/mcp.ts',
  },
  format: ['cjs', 'esm'],
  dts: true,
  noExternal: ['tldts', 'tldts-core'],
  external: ['undici'],
  splitting: true,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
  target: 'node18',
  platform: 'node',
  minify: true,
  define: { __STOCK_SDK_VERSION__: JSON.stringify(PKG_VERSION) },
});
