import { Injectable } from '@nestjs/common';
import { providerApiFetch } from '../../core/integration/utils/provider-fetch';

// Reads the Forgejo API with a member's token. providerApiFetch keeps the
// time limit, refuses redirects, caps the answer and maps 401 and 403 to the
// errors the core expects.
@Injectable()
export class ForgejoApi {
  async get<T>(baseUrl: string, accessToken: string, path: string): Promise<T> {
    const response = await providerApiFetch(
      'Forgejo',
      `${baseUrl}/api/v1${path}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      },
    );
    return (await response.json()) as T;
  }
}
