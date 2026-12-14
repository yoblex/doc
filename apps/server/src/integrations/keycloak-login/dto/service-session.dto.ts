import { IsEmail, IsString, MaxLength } from 'class-validator';

export class ServiceSessionDto {
  @IsString()
  @MaxLength(128)
  key: string;

  @IsEmail()
  email: string;
}
