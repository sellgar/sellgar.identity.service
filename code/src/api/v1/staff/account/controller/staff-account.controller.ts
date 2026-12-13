import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { GetUserDto } from './dto/get-user.dto';

import { StaffAccountService } from '../service/staff-account.service';

import { StaffAccountEntity } from '../staff-account.entity';

@Controller()
export class StaffAccountController {
  constructor(private readonly accounts: StaffAccountService) {}

  @MessagePattern({ cmd: 'identity.user.get' })
  async getByUuid(@Payload() dto: GetUserDto): Promise<StaffAccountEntity> {
    return await this.accounts.getByUuid(dto.uuid);
  }
}
