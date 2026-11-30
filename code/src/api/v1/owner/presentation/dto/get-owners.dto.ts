import { ArrayMaxSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class GetOwnersDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  ownerUuids: string[];
}
