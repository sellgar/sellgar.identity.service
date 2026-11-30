import { Expose, Type } from 'class-transformer';
import { IsArray, ValidateNested } from 'class-validator';
import { OwnerRecordEntity } from './owner-record.entity';

export class OwnerCollectionEntity {
  @Expose()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OwnerRecordEntity)
  items: OwnerRecordEntity[];
}
