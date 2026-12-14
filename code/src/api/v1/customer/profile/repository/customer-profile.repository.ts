import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validateOrReject } from 'class-validator';

import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';
import { CustomerProfileModel } from '../customer-profile.model';
import { CustomerProfileEntity } from '../customer-profile.entity';

@Injectable()
export class CustomerProfileRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subjects: SubjectRepository,
  ) {}

  async getByAccountUuid(accountUuid: string): Promise<CustomerProfileEntity | null> {
    const profile = await this.dataSource.getRepository(CustomerProfileModel).findOne({
      where: { accountUuid },
      select: { uuid: true, name: true, surname: true, patronymic: true, birthday: true, sex: true },
    });
    if (!profile) return null;

    const result = plainToInstance(CustomerProfileEntity, profile, { excludeExtraneousValues: true });
    await validateOrReject(result);
    return result;
  }

  async save(model: CustomerProfileModel): Promise<CustomerProfileModel> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT uuid FROM customer_account WHERE uuid=$1 FOR UPDATE', [model.accountUuid]);
      const saved = await manager.save(CustomerProfileModel, model);
      await this.subjects.changed(manager, 'customer', model.accountUuid);
      return saved;
    });
  }
}
