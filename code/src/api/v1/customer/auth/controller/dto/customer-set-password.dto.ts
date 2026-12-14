import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { CustomerAuthContextDto } from './customer-auth-context.dto';

export class CustomerSetPasswordDto extends CustomerAuthContextDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  requestId: string;

  @IsString()
  @MinLength(8)
  @MaxLength(256)
  password: string;
}
