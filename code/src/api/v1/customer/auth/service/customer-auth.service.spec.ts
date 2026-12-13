import { RpcException } from '@nestjs/microservices';

import { AccountStatus } from '../../../account/account-status';

import { CustomerAuthService } from './customer-auth.service';

describe('CustomerAuthService', () => {
  const accounts = { findByLogin: jest.fn() };
  const passwords = { verify: jest.fn() };
  let auth: CustomerAuthService;
  const active = { uuid: 'account-id', status: AccountStatus.ACTIVE, passwordHash: 'encoded' };

  beforeEach(() => {
    jest.resetAllMocks();
    auth = new CustomerAuthService(accounts as never, passwords as never);
    passwords.verify.mockResolvedValue(true);
    accounts.findByLogin.mockResolvedValue(active);
  });

  it('authenticates only the active account and returns no password data', async () => {
    expect(await auth.verifyCredentials('buyer', 'fixture-password')).toEqual({ uuid: 'account-id' });
    expect(accounts.findByLogin).toHaveBeenCalledWith('buyer');
    expect(passwords.verify).toHaveBeenCalledWith('fixture-password', 'encoded');
  });

  it.each([AccountStatus.PENDING_CONFIRMATION, AccountStatus.PENDING_PASSWORD, AccountStatus.BLOCKED])(
    'denies %s even with a matching password',
    async (status) => {
      accounts.findByLogin.mockResolvedValue({ ...active, status });
      await expect(auth.verifyCredentials('buyer', 'password')).rejects.toBeInstanceOf(RpcException);
    },
  );

  it('denies incorrect passwords with the same credentials error', async () => {
    passwords.verify.mockResolvedValue(false);
    await auth.verifyCredentials('buyer', 'wrong').then(
      () => {
        throw new Error('Expected rejection');
      },
      (error) => {
        expect(error.getError()).toEqual({ statusCode: 401, code: 'invalid_credentials', message: 'Unauthorized' });
      },
    );
  });

  it('performs password verification for an unknown account', async () => {
    accounts.findByLogin.mockResolvedValue(null);
    await expect(auth.verifyCredentials('unknown', 'password')).rejects.toBeInstanceOf(RpcException);
    expect(passwords.verify).toHaveBeenCalledWith('password', null);
  });

  it('preserves storage failures instead of reporting incorrect credentials', async () => {
    accounts.findByLogin.mockRejectedValue(new Error('Storage unavailable'));
    await expect(auth.verifyCredentials('buyer', 'password')).rejects.toThrow('Storage unavailable');
    expect(passwords.verify).not.toHaveBeenCalled();
  });
});
