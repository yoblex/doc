import { Injectable, NestMiddleware, NotFoundException } from '@nestjs/common';

// Answers 404 on the addresses in CLOSED_ROUTES, as if Docmost had none.
@Injectable()
export class KeycloakClosedRouteMiddleware implements NestMiddleware {
  use(): void {
    throw new NotFoundException();
  }
}
