import { IsString, Matches } from 'class-validator';
import { CustomerAuthContextDto } from './customer-auth-context.dto';

export class CustomerVerifyCodeDto extends CustomerAuthContextDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  requestId: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code: string;
}
