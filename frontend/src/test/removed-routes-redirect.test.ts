import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const config = readFileSync(join(process.cwd(), 'next.config.js'), 'utf8');

describe('removed routes', () => {
  // Stored bank sync notifications still point at the deleted page.
  it('redirects the bank sync pages to the Australian banking card', () => {
    for (const source of ['/settings/bank-sync', '/settings/bank-sync/:path*']) {
      expect(config).toContain(
        `{ source: '${source}', destination: '/settings#bank-sync', permanent: false }`,
      );
    }
  });
});
