import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CustomerAccountModel } from '../../customer/account/customer-account.model';
import { CustomerProfileModel } from '../../customer/profile/customer-profile.model';
import { CustomerSessionModel } from '../../customer/session/customer-session.model';
import type { OwnerUserEntity } from '../domain/owner-user.entity';

@Injectable()
export class OwnerRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findUser(ownerUuid: string): Promise<OwnerUserEntity | null> {
    const user = await this.dataSource
      .createQueryBuilder()
      .from(CustomerAccountModel, 'user')
      .leftJoin(CustomerProfileModel, 'person', 'person.account_uuid = user.uuid')
      .select('user.login', 'login')
      .addSelect('person.name', 'name')
      .addSelect('person.surname', 'surname')
      .addSelect('person.patronymic', 'patronymic')
      .where('user.uuid = :ownerUuid', { ownerUuid })
      .getRawOne<OwnerUserEntity>();

    return user ?? null;
  }

  async findGuestExpiresAt(ownerUuid: string): Promise<string | null> {
    const guest = await this.dataSource
      .getRepository(CustomerSessionModel)
      .createQueryBuilder('session')
      .select('session.expires_at', 'expiresAt')
      .where('session.owner_uuid = :ownerUuid', { ownerUuid })
      .andWhere('session.account_uuid IS NULL')
      .getRawOne<{ expiresAt: Date }>();

    return guest?.expiresAt.toISOString() ?? null;
  }

  async findUsers(ownerUuids: string[]): Promise<Map<string, OwnerUserEntity>> {
    if (ownerUuids.length === 0) return new Map();
    const users = await this.dataSource
      .createQueryBuilder()
      .from(CustomerAccountModel, 'user')
      .leftJoin(CustomerProfileModel, 'person', 'person.account_uuid = user.uuid')
      .select('user.uuid', 'ownerUuid')
      .addSelect('user.login', 'login')
      .addSelect('person.name', 'name')
      .addSelect('person.surname', 'surname')
      .addSelect('person.patronymic', 'patronymic')
      .where('user.uuid IN (:...ownerUuids)', { ownerUuids })
      .getRawMany<OwnerUserEntity & { ownerUuid: string }>();

    return new Map(users.map(({ ownerUuid, ...user }) => [ownerUuid, user]));
  }

  async findGuestOwners(ownerUuids: string[]): Promise<Map<string, string>> {
    if (ownerUuids.length === 0) return new Map();
    const guests = await this.dataSource
      .getRepository(CustomerSessionModel)
      .createQueryBuilder('session')
      .select('session.owner_uuid', 'ownerUuid')
      .addSelect('session.expires_at', 'expiresAt')
      .distinct(true)
      .where('session.owner_uuid IN (:...ownerUuids)', { ownerUuids })
      .andWhere('session.account_uuid IS NULL')
      .getRawMany<{ ownerUuid: string; expiresAt: Date }>();

    return new Map(guests.map((guest) => [guest.ownerUuid, guest.expiresAt.toISOString()]));
  }
}
