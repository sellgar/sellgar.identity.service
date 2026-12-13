import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';
import { CustomerAccountModel } from '../customer-account.model';

@Injectable()
export class CustomerAccountRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subjects: SubjectRepository,
  ) {}

  async save(model: CustomerAccountModel): Promise<CustomerAccountModel> {
    return this.dataSource.transaction(async (manager) => {
      const [current] = await manager.query('SELECT version FROM customer_account WHERE uuid=$1 FOR UPDATE', [
        model.uuid,
      ]);
      model.version = current?.version ?? '1';
      const saved = await manager.save(CustomerAccountModel, model);
      if (current) await this.subjects.changed(manager, 'customer', saved.uuid);
      else await this.subjects.created(manager, 'customer', saved.uuid);
      return manager.findOneByOrFail(CustomerAccountModel, { uuid: saved.uuid });
    });
  }
}
