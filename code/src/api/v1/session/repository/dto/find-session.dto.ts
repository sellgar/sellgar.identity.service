import { IsString } from 'class-validator';

export class FindSessionDto {
  @IsString()
  accountUuid: string;

  @IsString()
  fingerprintHash: string;
  @IsString()
  gateway: string;

  @IsString()
  clientType: string;
}
