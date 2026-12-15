import { Transform } from 'class-transformer';
import { IsEnum, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { SexEnum } from '../../../../account/profile-sex';
import { GetCustomerProfileDto } from './get-customer-profile.dto';

export class UpdateCustomerProfileDto extends GetCustomerProfileDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString()
  @MaxLength(256)
  name?: string | null;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString()
  @MaxLength(256)
  surname?: string | null;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString()
  @MaxLength(256)
  patronymic?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthday?: string | null;

  @IsOptional()
  @IsEnum(SexEnum)
  sex?: SexEnum | null;
}
