import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { CustomerProfileRepository } from '../repository/customer-profile.repository';
import { CustomerProfileEntity } from '../customer-profile.entity';
import { GetCustomerProfileDto } from './dto/get-customer-profile.dto';

@Controller()
export class CustomerProfileController {
  constructor(private readonly profiles: CustomerProfileRepository) {}

  @MessagePattern({ cmd: 'identity.customer.profile.get' })
  get(@Payload() input: GetCustomerProfileDto): Promise<CustomerProfileEntity | null> {
    return this.profiles.getByAccountUuid(input.accountUuid);
  }
}
