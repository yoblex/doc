import { Injectable } from '@nestjs/common';
import { Feature } from '../../common/features';

// Paid features whose whole code is in the open core, where the server checks
// the license only when the setting is written: no publishing in a space and
// comments from viewers.
const OPEN_FEATURES: string[] = [
  Feature.SECURITY_SETTINGS,
  Feature.VIEWER_COMMENTS,
];

// This build has no Docmost Enterprise code and no license: every other paid
// feature check answers "not available". The methods stay so that core
// callers need no changes.
@Injectable()
export class LicenseCheckService {
  isValidEELicense(licenseKey: string): boolean {
    return false;
  }

  hasFeature(licenseKey: string, feature: string, plan?: string): boolean {
    return OPEN_FEATURES.includes(feature);
  }

  getHardSeatLimit(licenseKey: string): number | null {
    return null;
  }

  async refreshSeatUsage(licenseKey: string): Promise<void> {
    return;
  }

  getFeatures(licenseKey: string): string[] {
    return [...OPEN_FEATURES];
  }

  resolveFeatures(licenseKey: string, plan: string): string[] {
    return [...OPEN_FEATURES];
  }

  resolveTier(licenseKey: string, plan: string): string {
    return 'free';
  }
}
