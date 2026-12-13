import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { GetPersonDto } from './dto/get-person.dto';

import { StaffProfileService } from '../service/staff-profile.service';

import { StaffProfileEntity } from '../staff-profile.entity';

@Controller()
export class StaffProfileController {
  constructor(private readonly profiles: StaffProfileService) {}

  @MessagePattern({ cmd: 'identity.person.get:userUuid' })
  async getByAccountUuid(@Payload() dto: GetPersonDto): Promise<StaffProfileEntity> {
    return await this.profiles.getByAccountUuid(dto.userUuid);
  }
}
