import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { OwnerService } from '../application/owner.service';
import { GetOwnerDto } from './dto/get-owner.dto';

@Controller()
export class OwnerController {
  constructor(private readonly owners: OwnerService) {}

  @MessagePattern({ cmd: 'identity.owner.get' })
  get(@Payload() input: GetOwnerDto) {
    return this.owners.get(input.ownerUuid);
  }
}
