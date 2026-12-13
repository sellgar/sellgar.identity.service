import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { StaffAccountModel } from '../../account/staff-account.model';

@Injectable()
export class StaffAuthRepository {
  constructor(@InjectDataSource() private readonly source: DataSource) {}

  findByLogin(login: string): Promise<StaffAccountModel | null> {
    return this.source
      .createQueryBuilder(StaffAccountModel, 'account')
      .select(['account.uuid', 'account.status'])
      .addSelect('account.passwordHash')
      .where('account.login = :login', { login })
      .getOne();
  }
}
