import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const IMPORT_PATTERNS = [
  /^\s*import\b.*$/gm,
  /^\s*export\b.*\bfrom\s+['"].*$/gm,
  /\brequire\s*\(.*$/gm,
];

describe('api-keys policy boundary', () => {
  it('keeps the key rules free of Docmost, the network and Node', () => {
    const source = readFileSync(join(__dirname, 'api-keys.policy.ts'), 'utf8');
    const imports = IMPORT_PATTERNS.flatMap(
      (pattern) => source.match(pattern) ?? [],
    );
    expect(imports).toEqual([]);
  });
});
