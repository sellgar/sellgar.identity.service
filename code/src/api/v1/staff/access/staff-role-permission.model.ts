import { Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { StaffPermissionModel } from './staff-permission.model';
import { StaffRoleModel } from './staff-role.model';

@Entity('staff_role_permission')
export class StaffRolePermissionModel {
  @PrimaryColumn({ name: 'role_code', type: 'varchar', length: 128 })
  roleCode: string;

  @PrimaryColumn({ name: 'permission_code', type: 'varchar', length: 128 })
  permissionCode: string;

  @JoinColumn({ name: 'role_code' })
  @ManyToOne(() => StaffRoleModel, { onDelete: 'CASCADE' })
  role: StaffRoleModel;

  @JoinColumn({ name: 'permission_code' })
  @ManyToOne(() => StaffPermissionModel, { onDelete: 'CASCADE' })
  permission: StaffPermissionModel;
}
