import { IsUUID, IsString, IsDate, IsOptional } from 'class-validator';

import { SexEnum } from '../../account/profile-sex';

export class StaffProfileEntity {
  @IsUUID()
  uuid: string;

  @IsString()
  name: string;

  @IsString()
  surname: string;

  @IsString()
  patronymic: string;

  @IsDate()
  birthday: Date;

  @IsOptional()
  @IsString()
  sex: SexEnum | null;

  @IsDate()
  createdAt: Date;

  @IsDate()
  updatedAt: Date;
}
