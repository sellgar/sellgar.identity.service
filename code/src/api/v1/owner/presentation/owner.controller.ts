import { Controller, UsePipes, ValidationPipe } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { OwnerService } from '../application/owner.service';
import { GetOwnersDto } from './dto/get-owners.dto';
import { GetOwnerDto } from './dto/get-owner.dto';

@Controller()
export class OwnerController {
  constructor(private readonly owners: OwnerService) {}

  @MessagePattern({ cmd: 'identity.owner.get' })
  get(@Payload() input: GetOwnerDto) {
    return this.owners.get(input.ownerUuid);
  }
  @MessagePattern({ cmd: 'identity.owner.getMany' })
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  getMany(@Payload() input: GetOwnersDto) {
    return this.owners.getMany(input.ownerUuids);
  }
}
