import { IsUUID, IsString, IsDate, IsBoolean } from 'class-validator';

export class StaffAccountEntity {
  @IsUUID()
  uuid: string;

  @IsString()
  login: string;

  @IsBoolean()
  isBlocked: boolean;

  roles: string[];

  @IsDate()
  createdAt: Date;

  @IsDate()
  updatedAt: Date;
}
