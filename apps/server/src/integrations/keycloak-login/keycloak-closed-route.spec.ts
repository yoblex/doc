import { RequestMethod, Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AuthController } from '../../core/auth/auth.controller';
import { WorkspaceController } from '../../core/workspace/controllers/workspace.controller';
import { CLOSED_ROUTES } from './keycloak-login.policy';

function clean(path: string): string {
  return path.replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}

function postRoutes(controller: Type): string[] {
  const base: string = Reflect.getMetadata(PATH_METADATA, controller);
  const proto = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto).flatMap((name) => {
    const handler = proto[name];
    if (typeof handler !== 'function') return [];
    if (Reflect.getMetadata(METHOD_METADATA, handler) !== RequestMethod.POST) {
      return [];
    }
    const path: string = Reflect.getMetadata(PATH_METADATA, handler);
    return [clean(`${base}/${path}`)];
  });
}

describe('closed routes', () => {
  it('are all POST routes of Docmost, so none of them is closed in vain', () => {
    const docmost = [
      ...postRoutes(AuthController),
      ...postRoutes(WorkspaceController),
    ];
    expect(CLOSED_ROUTES.filter((route) => !docmost.includes(route))).toEqual(
      [],
    );
  });

  it('leave the password login and the first setup open', () => {
    expect(CLOSED_ROUTES).not.toContain('auth/login');
    expect(CLOSED_ROUTES).not.toContain('auth/setup');
  });
});
