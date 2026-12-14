import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { User } from '@docmost/db/types/entity.types';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { RequireSessionAuth } from '../../common/decorators/require-session-auth.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateApiKeyDto, RevokeApiKeyDto } from './dto/api-key.dto';
import { ApiKeysService } from './api-keys.service';

// Only a browser session manages keys: a key cannot make or revoke keys.
@UseGuards(JwtAuthGuard)
@RequireSessionAuth()
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly service: ApiKeysService) {}

  @HttpCode(HttpStatus.OK)
  @Post()
  async list(@AuthUser() user: User) {
    return { items: await this.service.list(user) };
  }

  @HttpCode(HttpStatus.OK)
  @Post('create')
  async create(@AuthUser() user: User, @Body() dto: CreateApiKeyDto) {
    return this.service.create(user, dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('revoke')
  async revoke(@AuthUser() user: User, @Body() dto: RevokeApiKeyDto) {
    await this.service.revoke(user, dto.id);
  }
}
