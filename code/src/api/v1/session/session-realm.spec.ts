import { CustomerSessionModel } from '../customer/session/customer-session.model';
import { StaffSessionModel } from '../staff/session/staff-session.model';
import { sessionRealm } from './session-realm';

describe('Session realm resolution', () => {
  it('keeps admin and customer session stores separate', () => {
    expect(sessionRealm('admin_gw').model).toBe(StaffSessionModel);
    expect(sessionRealm('client_gw').model).toBe(CustomerSessionModel);
  });

  it.each(['', undefined, 'unknown', 'staff_session', 'client_gw; DROP TABLE staff_account'])(
    'rejects unknown gateways: %s',
    (gateway) => {
      expect(() => sessionRealm(gateway)).toThrow('Unsupported identity gateway');
    },
  );
});
