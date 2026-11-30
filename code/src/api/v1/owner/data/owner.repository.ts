import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { UserModel } from '../../user/user.model';
import { PersonModel } from '../../person/person.model';
import { SessionModel } from '../../session/session.model';
import type { OwnerUserEntity } from '../domain/owner-user.entity';

@Injectable()
export class OwnerRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findUser(ownerUuid: string): Promise<OwnerUserEntity | null> {
    const user = await this.dataSource
      .createQueryBuilder()
      .from(UserModel, 'user')
      .leftJoin(PersonModel, 'person', 'person.user_uuid = user.uuid')
      .select('user.login', 'login')
      .addSelect('person.name', 'name')
      .addSelect('person.surname', 'surname')
      .addSelect('person.patronymic', 'patronymic')
      .where('user.uuid = :ownerUuid', { ownerUuid })
      .getRawOne<OwnerUserEntity>();

    return user ?? null;
  }

  hasGuest(ownerUuid: string): Promise<boolean> {
    return this.dataSource
      .getRepository(SessionModel)
      .createQueryBuilder('session')
      .where('session.owner_uuid = :ownerUuid', { ownerUuid })
      .andWhere('session.user_uuid IS NULL')
      .getExists();
  }
}
