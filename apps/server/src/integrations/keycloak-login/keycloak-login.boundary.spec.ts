import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Imports of Docmost Enterprise code are checked by fork/check-no-ee.sh
// across the whole fork.
const IMPORT_PATTERNS = [
  /^\s*import\b.*$/gm,
  /^\s*export\b.*\bfrom\s+['"].*$/gm,
  /\brequire\s*\(.*$/gm,
];

describe('keycloak-login policy boundary', () => {
  it('keeps the access rules free of Docmost, the network and Node', () => {
    const source = readFileSync(
      join(__dirname, 'keycloak-login.policy.ts'),
      'utf8',
    );
    const imports = IMPORT_PATTERNS.flatMap(
      (pattern) => source.match(pattern) ?? [],
    );
    expect(imports).toEqual([]);
  });
});
