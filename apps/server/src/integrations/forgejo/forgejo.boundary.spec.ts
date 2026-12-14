import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Links and cards are rules only: they may use the core's types and text
// helpers, but never the network, the database or Nest.
const ALLOWED = [
  '../../core/integration/registry/integration-provider.interface',
  '../../core/integration/utils/canonical-path',
  '../../core/integration/utils/integration.utils',
  '../../core/integration/utils/relative-time',
  './forgejo-links',
];

function importsOf(file: string): string[] {
  const source = readFileSync(join(__dirname, file), 'utf8');
  const from = [...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)];
  const bare = [...source.matchAll(/\bimport\s+['"]([^'"]+)['"]/g)];
  const required = [...source.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]/g)];
  return [...from, ...bare, ...required].map((match) => match[1]);
}

describe('Forgejo rules boundary', () => {
  it.each([['forgejo-links.ts'], ['forgejo-cards.ts']])(
    '%s imports only types and text helpers',
    (file) => {
      expect(importsOf(file).filter((spec) => !ALLOWED.includes(spec))).toEqual(
        [],
      );
    },
  );
});
