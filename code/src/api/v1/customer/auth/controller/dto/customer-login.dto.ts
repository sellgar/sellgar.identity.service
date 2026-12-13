import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CustomerLoginDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  sessionSecret?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  login: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  password: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  device: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  fingerprint: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  clientType: string;

  @IsString()
  gateway: string;
}
