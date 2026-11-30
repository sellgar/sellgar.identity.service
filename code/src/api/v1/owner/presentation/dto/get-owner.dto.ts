import { IsUUID } from 'class-validator';

export class GetOwnerDto {
  @IsUUID()
  ownerUuid: string;
}
