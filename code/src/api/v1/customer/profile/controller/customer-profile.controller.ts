import { Controller, UsePipes, ValidationPipe } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import { CustomerProfileRepository } from '../repository/customer-profile.repository';
import { CustomerProfileEntity } from '../customer-profile.entity';
import { GetCustomerProfileDto } from './dto/get-customer-profile.dto';
import { UpdateCustomerProfileDto } from './dto/update-customer-profile.dto';

@Controller()
export class CustomerProfileController {
  constructor(private readonly profiles: CustomerProfileRepository) {}

  @MessagePattern({ cmd: 'identity.customer.profile.get' })
  get(@Payload() input: GetCustomerProfileDto): Promise<CustomerProfileEntity | null> {
    return this.profiles.getByAccountUuid(input.accountUuid);
  }

  @MessagePattern({ cmd: 'identity.customer.profile.update' })
  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: () => new RpcException({ statusCode: 400, message: 'Invalid customer profile data' }),
    }),
  )
  update(@Payload() input: UpdateCustomerProfileDto): Promise<CustomerProfileEntity> {
    return this.profiles.update(input);
  }
}
