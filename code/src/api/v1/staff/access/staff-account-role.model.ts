import { Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { StaffAccountModel } from '../account/staff-account.model';
import { StaffRoleModel } from './staff-role.model';

@Entity('staff_account_role')
export class StaffAccountRoleModel {
  @PrimaryColumn({ name: 'account_uuid', type: 'uuid' })
  accountUuid: string;

  @PrimaryColumn({ name: 'role_code', type: 'varchar', length: 128 })
  roleCode: string;

  @JoinColumn({ name: 'account_uuid' })
  @ManyToOne(() => StaffAccountModel, { onDelete: 'CASCADE' })
  account: StaffAccountModel;

  @JoinColumn({ name: 'role_code' })
  @ManyToOne(() => StaffRoleModel, { onDelete: 'CASCADE' })
  role: StaffRoleModel;
}
