import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CustomerAuthContextDto {
  @IsIn(['client_gw'])
  gateway: string;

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

  @IsOptional()
  @IsString()
  @MaxLength(512)
  sessionSecret?: string;
}
