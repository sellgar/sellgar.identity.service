import { Column, Entity, Index } from 'typeorm';

import { AccountModel } from '../../account/account.model';

@Entity('staff_account')
export class StaffAccountModel extends AccountModel {
  @Index('staff_account_login_uindex', { unique: true })
  @Column({ type: 'varchar', length: 256 })
  login: string;
}
