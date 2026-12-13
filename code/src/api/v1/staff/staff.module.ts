import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { StaffAuthModule } from './auth/staff-auth.module';
import { StaffAccountModule } from './account/staff-account.module';
import { StaffProfileModule } from './profile/staff-profile.module';
import { StaffRoleModel } from './access/staff-role.model';
import { StaffPermissionModel } from './access/staff-permission.model';
import { StaffAccountRoleModel } from './access/staff-account-role.model';
import { StaffRolePermissionModel } from './access/staff-role-permission.model';

@Module({
  imports: [
    StaffAuthModule,
    StaffAccountModule,
    StaffProfileModule,
    TypeOrmModule.forFeature([StaffRoleModel, StaffPermissionModel, StaffAccountRoleModel, StaffRolePermissionModel]),
  ],
})
export class StaffModule {}
