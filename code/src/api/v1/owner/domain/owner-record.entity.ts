import { Expose, Type } from 'class-transformer';
import { IsDefined, IsUUID, ValidateNested } from 'class-validator';
import { OwnerEntity } from './owner.entity';

export class OwnerRecordEntity {
  @Expose()
  @IsUUID()
  ownerUuid: string;

  @Expose()
  @IsDefined()
  @ValidateNested()
  @Type(() => OwnerEntity)
  owner: OwnerEntity;
}
