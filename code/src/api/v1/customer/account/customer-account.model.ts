import { Column, Entity, Index } from 'typeorm';

import { AccountModel } from '../../account/account.model';

@Entity('customer_account')
export class CustomerAccountModel extends AccountModel {
  @Index('customer_account_login_uindex', { unique: true })
  @Column({ type: 'varchar', length: 256 })
  login: string;
}
