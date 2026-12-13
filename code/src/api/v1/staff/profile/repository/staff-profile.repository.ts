import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateOrReject } from 'class-validator';
import { plainToInstance } from 'class-transformer';

import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';

import { StaffProfileEntity } from '../staff-profile.entity';
import { StaffProfileModel } from '../staff-profile.model';

@Injectable()
export class StaffProfileRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subjects: SubjectRepository,
  ) {}

  async getByAccountUuid(accountUuid: string) {
    const result = await this.dataSource
      .createQueryBuilder()
      .select([
        'person.uuid',
        'person.name',
        'person.surname',
        'person.patronymic',
        'person.birthday',
        'person.sex',
        'person.createdAt',
        'person.updatedAt',
      ])
      .from(StaffProfileModel, 'person')
      .where('person.account_uuid = :accountUuid', { accountUuid })
      .getOneOrFail();

    const resultInstance = plainToInstance(StaffProfileEntity, result);

    await validateOrReject(resultInstance);

    return resultInstance;
  }

  async getByUuid(uuid: string) {
    const result = await this.dataSource
      .createQueryBuilder()
      .select([
        'person.uuid',
        'person.name',
        'person.surname',
        'person.patronymic',
        'person.birthday',
        'person.sex',
        'person.createdAt',
        'person.updatedAt',
      ])
      .from(StaffProfileModel, 'person')
      .where('person.uuid = :uuid', { uuid })
      .getOneOrFail();

    const resultInstance = plainToInstance(StaffProfileEntity, result);

    await validateOrReject(resultInstance);

    return resultInstance;
  }

  async save(model: StaffProfileModel): Promise<StaffProfileModel> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT uuid FROM staff_account WHERE uuid=$1 FOR UPDATE', [model.accountUuid]);
      const saved = await manager.save(StaffProfileModel, model);
      await this.subjects.changed(manager, 'staff', model.accountUuid);
      return saved;
    });
  }
}
