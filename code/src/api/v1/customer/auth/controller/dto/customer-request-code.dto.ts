import { IsEmail, MaxLength } from 'class-validator';
import { CustomerAuthContextDto } from './customer-auth-context.dto';

export class CustomerRequestCodeDto extends CustomerAuthContextDto {
  @IsEmail()
  @MaxLength(254)
  login: string;
}
