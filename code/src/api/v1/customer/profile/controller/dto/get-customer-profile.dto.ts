import { IsUUID } from 'class-validator';

export class GetCustomerProfileDto {
  @IsUUID()
  accountUuid: string;
}
