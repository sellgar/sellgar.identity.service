import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';

import { AccountStatus } from '../../../account/account-status';
import { StaffAccountModel } from '../staff-account.model';
import { StaffAccountEntity } from '../staff-account.entity';

@Injectable()
export class StaffAccountRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subjects: SubjectRepository,
  ) {}

  async getByUuid(uuid: string): Promise<StaffAccountEntity> {
    const account = await this.dataSource.getRepository(StaffAccountModel).findOneByOrFail({ uuid });
    const assignments = await this.dataSource.query(
      'SELECT role_code FROM staff_account_role WHERE account_uuid=$1 ORDER BY role_code',
      [uuid],
    );
    return {
      uuid: account.uuid,
      login: account.login,
      isBlocked: account.status === AccountStatus.BLOCKED,
      roles: assignments.map((row: { role_code: string }) => row.role_code),
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
  }

  async save(model: StaffAccountModel): Promise<StaffAccountModel> {
    return this.dataSource.transaction(async (manager) => {
      const [current] = await manager.query('SELECT version FROM staff_account WHERE uuid=$1 FOR UPDATE', [model.uuid]);
      model.version = current?.version ?? '1';
      const saved = await manager.save(StaffAccountModel, model);
      if (current) await this.subjects.changed(manager, 'staff', saved.uuid);
      else await this.subjects.created(manager, 'staff', saved.uuid);
      return manager.findOneByOrFail(StaffAccountModel, { uuid: saved.uuid });
    });
  }
}
