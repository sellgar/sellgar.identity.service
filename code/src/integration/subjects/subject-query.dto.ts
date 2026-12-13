import { Type } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsIn, IsOptional, IsUUID, ValidateNested } from 'class-validator';

export class SubjectCursor {
  @IsIn(['staff', 'customer']) realm: string;
  @IsUUID() uuid: string;
}

export class SubjectQueryDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(['staff', 'customer'], { each: true })
  realms: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => SubjectCursor)
  after?: SubjectCursor;
}

export class GetSubjectDto extends SubjectCursor {}
