import { Expose, Type } from 'class-transformer';
import { IsDateString, IsDefined, IsIn, IsOptional, ValidateIf, ValidateNested } from 'class-validator';

import { OwnerUserEntity } from './owner-user.entity';

export class OwnerEntity {
  @Expose()
  @IsIn(['user', 'guest', 'unknown'])
  kind: 'user' | 'guest' | 'unknown';

  @Expose()
  @ValidateIf((object, value) => object.kind === 'user' || value !== null)
  @IsDefined()
  @ValidateNested()
  @Type(() => OwnerUserEntity)
  user: OwnerUserEntity | null;
  @Expose()
  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}
