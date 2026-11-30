import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateOrReject } from 'class-validator';

import { OwnerRepository } from '../data/owner.repository';
import { OwnerCollectionEntity } from '../domain/owner-collection.entity';
import { OwnerEntity } from '../domain/owner.entity';

@Injectable()
export class OwnerService {
  constructor(private readonly owners: OwnerRepository) {}

  async get(ownerUuid: string): Promise<OwnerEntity> {
    const user = await this.owners.findUser(ownerUuid);
    const expiresAt = user ? null : await this.owners.findGuestExpiresAt(ownerUuid);
    const kind = user ? 'user' : expiresAt ? 'guest' : 'unknown';
    const owner = plainToInstance(OwnerEntity, { kind, user, expiresAt }, { excludeExtraneousValues: true });

    await validateOrReject(owner);

    return owner;
  }
  async getMany(ownerUuids: string[]): Promise<OwnerCollectionEntity> {
    const uniqueUuids = [...new Set(ownerUuids)];
    const users = await this.owners.findUsers(uniqueUuids);
    const guests = await this.owners.findGuestOwners(uniqueUuids.filter((uuid) => !users.has(uuid)));
    const result = plainToInstance(
      OwnerCollectionEntity,
      {
        items: uniqueUuids.map((ownerUuid) => {
          const user = users.get(ownerUuid) ?? null;
          return {
            ownerUuid,
            owner: {
              kind: user ? 'user' : guests.has(ownerUuid) ? 'guest' : 'unknown',
              user,
              expiresAt: guests.get(ownerUuid) ?? null,
            },
          };
        }),
      },
      { excludeExtraneousValues: true },
    );
    await validateOrReject(result);
    return result;
  }
}
