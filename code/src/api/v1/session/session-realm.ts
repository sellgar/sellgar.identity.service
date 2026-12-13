import { RpcException } from '@nestjs/microservices';

import { CustomerAccountModel } from '../customer/account/customer-account.model';
import { CustomerSessionModel } from '../customer/session/customer-session.model';
import { StaffAccountModel } from '../staff/account/staff-account.model';
import { StaffSessionModel } from '../staff/session/staff-session.model';

const staff = {
  model: StaffSessionModel,
  table: 'staff_session',
  accountTable: 'staff_account',
  account: StaffAccountModel,
} as const;
const customer = {
  model: CustomerSessionModel,
  table: 'customer_session',
  accountTable: 'customer_account',
  account: CustomerAccountModel,
} as const;

export function sessionRealm(gateway: string): typeof staff | typeof customer {
  if (gateway === 'admin_gw') return staff;
  if (gateway === 'client_gw') return customer;
  throw new RpcException({ statusCode: 400, code: 'unsupported_gateway', message: 'Unsupported identity gateway' });
}
