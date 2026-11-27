// Worker tests run inside workerd with a local D1 (Miniflare): free and
// offline. Test-only keys below are not secrets; real ones are Worker secrets.
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.toml' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
          FAREDROP_INGEST_KEY: 'test-ingest-key',
          FAREDROP_LINK_KEY: 'test-link-key',
          FAREDROP_CODE_PEPPER: 'test-pepper',
          SITE_ORIGIN: 'https://faredrop.test',
        },
      },
    })),
  ],
  test: { setupFiles: ['./test/setup.ts'] },
});
