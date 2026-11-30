import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateOrReject } from 'class-validator';

import { OwnerRepository } from '../data/owner.repository';
import { OwnerEntity } from '../domain/owner.entity';

@Injectable()
export class OwnerService {
  constructor(private readonly owners: OwnerRepository) {}

  async get(ownerUuid: string): Promise<OwnerEntity> {
    const user = await this.owners.findUser(ownerUuid);
    const kind = user ? 'user' : (await this.owners.hasGuest(ownerUuid)) ? 'guest' : 'unknown';
    const owner = plainToInstance(OwnerEntity, { kind, user }, { excludeExtraneousValues: true });

    await validateOrReject(owner);

    return owner;
  }
}
