import { CustomerAuthAttemptModel } from './customer/auth/customer-auth-attempt.model';
import { CustomerAccountModel } from './customer/account/customer-account.model';
import { CustomerProfileModel } from './customer/profile/customer-profile.model';
import { CustomerSessionModel } from './customer/session/customer-session.model';
import { StaffAccountModel } from './staff/account/staff-account.model';
import { StaffProfileModel } from './staff/profile/staff-profile.model';
import { StaffSessionModel } from './staff/session/staff-session.model';
import { StaffRoleModel } from './staff/access/staff-role.model';
import { StaffPermissionModel } from './staff/access/staff-permission.model';
import { StaffAccountRoleModel } from './staff/access/staff-account-role.model';
import { StaffRolePermissionModel } from './staff/access/staff-role-permission.model';

export const identityModels = [
  CustomerAuthAttemptModel,
  StaffAccountModel,
  StaffProfileModel,
  StaffSessionModel,
  StaffRoleModel,
  StaffPermissionModel,
  StaffAccountRoleModel,
  StaffRolePermissionModel,
  CustomerAccountModel,
  CustomerProfileModel,
  CustomerSessionModel,
];
