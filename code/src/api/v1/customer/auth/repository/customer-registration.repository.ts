import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';
import { AccountStatus } from '../../../account/account-status';
import { CustomerAccountModel } from '../../account/customer-account.model';
import { CustomerProfileModel } from '../../profile/customer-profile.model';

@Injectable()
export class CustomerRegistrationRepository {
  constructor(private readonly subjects: SubjectRepository) {}

  async findOrCreate(
    login: string,
    manager: EntityManager,
  ): Promise<{ account: CustomerAccountModel; created: boolean }> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`customer:${login}`]);
    const existing = await manager.findOne(CustomerAccountModel, {
      where: { login },
      lock: { mode: 'pessimistic_write' },
    });
    if (existing) return { account: existing, created: false };
    const account = await manager.save(
      manager.create(CustomerAccountModel, {
        uuid: randomUUID(),
        login,
        status: AccountStatus.PENDING_CONFIRMATION,
        passwordHash: null,
      }),
    );
    await manager.save(manager.create(CustomerProfileModel, { uuid: randomUUID(), accountUuid: account.uuid }));
    return { account, created: true };
  }

  getForUpdate(uuid: string, manager: EntityManager): Promise<CustomerAccountModel> {
    return manager.findOneOrFail(CustomerAccountModel, { where: { uuid }, lock: { mode: 'pessimistic_write' } });
  }

  async save(account: CustomerAccountModel, created: boolean, manager: EntityManager): Promise<void> {
    await manager.save(account);
    if (created) await this.subjects.created(manager, 'customer', account.uuid);
    else await this.subjects.changed(manager, 'customer', account.uuid);
  }
}
