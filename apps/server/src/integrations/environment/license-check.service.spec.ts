import { LicenseCheckService } from './license-check.service';

describe('LicenseCheckService', () => {
  const service = new LicenseCheckService();

  it('reports no license and no paid feature', () => {
    expect(service.isValidEELicense('any-key')).toBe(false);
    expect(service.hasFeature('any-key', 'api:keys', 'business')).toBe(false);
    expect(service.getFeatures('any-key')).toEqual([]);
    expect(service.resolveFeatures('any-key', 'business')).toEqual([]);
    expect(service.resolveTier('any-key', 'business')).toBe('free');
  });

  it('sets no seat limit and has nothing to refresh', async () => {
    expect(service.getHardSeatLimit('any-key')).toBeNull();
    await expect(service.refreshSeatUsage('any-key')).resolves.toBeUndefined();
  });
});
