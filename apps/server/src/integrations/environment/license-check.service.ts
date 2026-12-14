import { Injectable } from '@nestjs/common';

// This build has no Docmost Enterprise code and no license: every paid
// feature check answers "not available". The methods stay so that core
// callers need no changes.
@Injectable()
export class LicenseCheckService {
  isValidEELicense(licenseKey: string): boolean {
    return false;
  }

  hasFeature(licenseKey: string, feature: string, plan?: string): boolean {
    return false;
  }

  getHardSeatLimit(licenseKey: string): number | null {
    return null;
  }

  async refreshSeatUsage(licenseKey: string): Promise<void> {
    return;
  }

  getFeatures(licenseKey: string): string[] {
    return [];
  }

  resolveFeatures(licenseKey: string, plan: string): string[] {
    return [];
  }

  resolveTier(licenseKey: string, plan: string): string {
    return 'free';
  }
}
