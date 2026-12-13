import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';
import { CustomerProfileModel } from '../customer-profile.model';

@Injectable()
export class CustomerProfileRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subjects: SubjectRepository,
  ) {}

  async save(model: CustomerProfileModel): Promise<CustomerProfileModel> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT uuid FROM customer_account WHERE uuid=$1 FOR UPDATE', [model.accountUuid]);
      const saved = await manager.save(CustomerProfileModel, model);
      await this.subjects.changed(manager, 'customer', model.accountUuid);
      return saved;
    });
  }
}
