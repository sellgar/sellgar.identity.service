import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CustomerAccountModel } from '../../account/customer-account.model';

@Injectable()
export class CustomerAuthRepository {
  constructor(@InjectDataSource() private readonly source: DataSource) {}

  findByLogin(login: string): Promise<CustomerAccountModel | null> {
    return this.source
      .createQueryBuilder(CustomerAccountModel, 'account')
      .select(['account.uuid', 'account.status'])
      .addSelect('account.passwordHash')
      .where('account.login = :login', { login })
      .getOne();
  }
}
