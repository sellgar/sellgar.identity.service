import { Expose } from 'class-transformer';
import { IsString, ValidateIf } from 'class-validator';

export class OwnerUserEntity {
  @Expose()
  @IsString()
  login: string;

  @Expose()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  name: string | null;

  @Expose()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  surname: string | null;

  @Expose()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  patronymic: string | null;
}
