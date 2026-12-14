import { Expose, Type } from 'class-transformer';
import { IsDate, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

import { SexEnum } from '../../account/profile-sex';

export class CustomerProfileEntity {
  @Expose()
  @IsUUID()
  uuid: string;

  @Expose()
  @IsOptional()
  @IsString()
  name: string | null;

  @Expose()
  @IsOptional()
  @IsString()
  surname: string | null;

  @Expose()
  @IsOptional()
  @IsString()
  patronymic: string | null;

  @Expose()
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  birthday: Date | null;

  @Expose()
  @IsOptional()
  @IsEnum(SexEnum)
  sex: SexEnum | null;
}
