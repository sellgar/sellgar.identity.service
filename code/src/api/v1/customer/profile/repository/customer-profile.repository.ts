import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validateOrReject } from 'class-validator';

import { SubjectRepository } from '../../../../../integration/subjects/subject.repository';
import { CustomerProfileModel } from '../customer-profile.model';
import { CustomerProfileEntity } from '../customer-profile.entity';
import { UpdateCustomerProfileDto } from '../controller/dto/update-customer-profile.dto';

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

  async update(input: UpdateCustomerProfileDto): Promise<CustomerProfileEntity> {
    return this.dataSource.transaction(async (manager) => {
      const accounts = await manager.query('SELECT uuid FROM customer_account WHERE uuid=$1 FOR UPDATE', [
        input.accountUuid,
      ]);
      if (accounts.length === 0) throw new NotFoundException('Customer account not found');

      const profile =
        (await manager.findOne(CustomerProfileModel, { where: { accountUuid: input.accountUuid } })) ??
        manager.create(CustomerProfileModel, {
          accountUuid: input.accountUuid,
          name: null,
          surname: null,
          patronymic: null,
          birthday: null,
          sex: null,
        });

      if (input.name !== undefined) profile.name = input.name;
      if (input.surname !== undefined) profile.surname = input.surname;
      if (input.patronymic !== undefined) profile.patronymic = input.patronymic;
      if (input.birthday !== undefined)
        profile.birthday = input.birthday === null ? null : new Date(input.birthday + 'T00:00:00.000Z');
      if (input.sex !== undefined) profile.sex = input.sex;

      const saved = await manager.save(CustomerProfileModel, profile);
      await this.subjects.changed(manager, 'customer', input.accountUuid);
      const result = plainToInstance(CustomerProfileEntity, saved, { excludeExtraneousValues: true });
      await validateOrReject(result);

      return result;
    });
  }
}
