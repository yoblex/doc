import {
  TokenInvalidError,
  UnfurlForbiddenError,
} from '../../core/integration/registry/integration-provider.interface';
import { ForgejoApi } from './forgejo-api';

const BASE = 'https://git.example.org';

function answer(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('ForgejoApi', () => {
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('reads /api/v1 with the token as Bearer and follows no redirect', async () => {
    fetchMock.mockResolvedValue(answer(200, { login: 'alice' }));
    await expect(new ForgejoApi().get(BASE, 't0k', '/user')).resolves.toEqual({
      login: 'alice',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/api/v1/user`);
    expect(init.headers).toEqual({
      Authorization: 'Bearer t0k',
      Accept: 'application/json',
    });
    expect(init.redirect).toBe('manual');
  });

  it('a refused token is invalid', async () => {
    fetchMock.mockResolvedValue(answer(401, { message: 'token is required' }));
    await expect(
      new ForgejoApi().get(BASE, 't0k', '/user'),
    ).rejects.toBeInstanceOf(TokenInvalidError);
  });

  it('a repository the member cannot see gets no card', async () => {
    fetchMock.mockResolvedValue(answer(403, { message: 'forbidden' }));
    await expect(
      new ForgejoApi().get(BASE, 't0k', '/repos/a/b'),
    ).rejects.toBeInstanceOf(UnfurlForbiddenError);
  });
});
