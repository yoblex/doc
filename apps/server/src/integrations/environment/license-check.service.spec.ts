import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Feature } from '../../common/features';
import { LicenseCheckService } from './license-check.service';

const OPEN = [Feature.SECURITY_SETTINGS, Feature.VIEWER_COMMENTS];

// Every place where the core checks an open feature is open too. A Docmost
// release that checks one of them somewhere new turns this list red: look
// at what the new place opens before adding it here.
const CHECKED_AT = [
  'core/space/services/space.service.ts SECURITY_SETTINGS',
  'core/space/services/space.service.ts VIEWER_COMMENTS',
  'core/workspace/services/workspace.service.ts SECURITY_SETTINGS',
];
const SRC = join(__dirname, '../..');
const DEFINED_IN = [
  'common/features.ts',
  'integrations/environment/license-check.service.ts',
];
const CHECK = /\b(SECURITY_SETTINGS|VIEWER_COMMENTS)\b|'(security:settings|comment:viewer)'/g;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    const code = entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts');
    return code ? [relative(SRC, path)] : [];
  });
}

describe('LicenseCheckService', () => {
  const service = new LicenseCheckService();

  it('reports no license and the free tier', () => {
    expect(service.isValidEELicense('any-key')).toBe(false);
    expect(service.resolveTier('any-key', 'business')).toBe('free');
  });

  it('turns on the paid features whose code is all in the open core', () => {
    for (const feature of OPEN) {
      expect(service.hasFeature('any-key', feature, 'business')).toBe(true);
    }
    expect(service.getFeatures('any-key')).toEqual(OPEN);
    expect(service.resolveFeatures('any-key', 'business')).toEqual(OPEN);
  });

  it('keeps every other paid feature off', () => {
    const on = Object.values(Feature).filter((feature) =>
      service.hasFeature('any-key', feature, 'business'),
    );
    expect(on).toEqual(OPEN);
  });

  it('opens only the places this build knows', () => {
    const found = sources(SRC)
      .filter((file) => !DEFINED_IN.includes(file))
      .flatMap((file) =>
        [...readFileSync(join(SRC, file), 'utf8').matchAll(CHECK)].map(
          (match) => `${file} ${match[1] ?? match[2]}`,
        ),
      );
    expect(found.sort()).toEqual(CHECKED_AT);
  });

  it('sets no seat limit and has nothing to refresh', async () => {
    expect(service.getHardSeatLimit('any-key')).toBeNull();
    await expect(service.refreshSeatUsage('any-key')).resolves.toBeUndefined();
  });
});
