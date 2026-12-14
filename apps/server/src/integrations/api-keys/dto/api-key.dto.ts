import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, IsUUID, Length } from 'class-validator';
import {
  API_KEY_LIFETIMES_DAYS,
  API_KEY_NAME_MAX_LENGTH,
  API_KEY_SCOPES,
  type ApiKeyLifetimeDays,
  type ApiKeyScope,
} from '../api-keys.policy';

export class CreateApiKeyDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(1, API_KEY_NAME_MAX_LENGTH)
  name: string;

  @IsIn(API_KEY_SCOPES)
  scope: ApiKeyScope;

  @IsInt()
  @IsIn(API_KEY_LIFETIMES_DAYS)
  days: ApiKeyLifetimeDays;
}

export class RevokeApiKeyDto {
  @IsUUID()
  id: string;
}
