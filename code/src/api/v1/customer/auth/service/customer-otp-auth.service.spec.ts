import { CustomerOtpAuthService } from './customer-otp-auth.service';

const context = { device: 'browser', fingerprint: 'fingerprint', clientType: 'web', gateway: 'client_gw' };
const requestId = 'a'.repeat(43);
const challenge = { status: 'issued', requestId, expiresAt: '2099-01-01T00:00:00Z', retryAt: '2098-01-01T00:00:00Z' };

describe('Customer OTP authentication', () => {
  const otp = { issue: jest.fn(), verify: jest.fn() };
  const attempts = { create: jest.fn(), withPending: jest.fn() };
  const registration = { confirm: jest.fn(), setPassword: jest.fn() };
  const passwords = { hash: jest.fn() };
  let service: CustomerOtpAuthService;
  let attempt: any;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new CustomerOtpAuthService(otp as never, attempts as never, registration as never, passwords as never);
    otp.issue.mockResolvedValue(challenge);
    otp.verify.mockResolvedValue('verified');
    attempt = { requestId, login: 'buyer@example.org', status: 'pending_code', accountUuid: null };
    attempts.withPending.mockImplementation((_id, _hash, _status, action) => action(attempt, {}, new Date()));
  });

  it('binds an issued challenge to the normalized login and browser without creating an account', async () => {
    expect(await service.requestCode({ ...context, login: 'Buyer@Example.org' })).toEqual({
      requestId,
      expiresAt: challenge.expiresAt,
      retryAt: challenge.retryAt,
    });
    expect(otp.issue).toHaveBeenCalledWith('buyer@example.org');
    expect(attempts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        login: 'buyer@example.org',
        status: 'pending_code',
        accountUuid: null,
        contextHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
    expect(registration.confirm).not.toHaveBeenCalled();
  });

  it('preserves the OTP service rate limit without storing an unusable attempt', async () => {
    otp.issue.mockResolvedValue({ status: 'rate_limited', retryAt: challenge.retryAt });
    await expect(service.requestCode({ ...context, login: 'buyer@example.org' })).rejects.toMatchObject({
      error: expect.objectContaining({ statusCode: 429 }),
    });
    expect(attempts.create).not.toHaveBeenCalled();
  });

  it('does not create or change an account for an incorrect code', async () => {
    otp.verify.mockResolvedValue('invalid_code');
    await expect(service.verifyCode({ ...context, requestId, code: '111111' })).rejects.toMatchObject({
      error: expect.objectContaining({ code: 'invalid_code' }),
    });
    expect(registration.confirm).not.toHaveBeenCalled();
    expect(attempt.status).toBe('pending_code');
  });

  it('finishes OTP authentication for an active account without requesting a password', async () => {
    registration.confirm.mockResolvedValue({ uuid: 'account', status: 'active' });
    expect(await service.verifyCode({ ...context, requestId, code: '123456' })).toEqual({
      step: 'authenticated',
      accountUuid: 'account',
    });
    expect(attempt.status).toBe('completed');
  });

  it('requires password setup for both a newly confirmed and an unfinished account', async () => {
    registration.confirm.mockResolvedValue({ uuid: 'account', status: 'pending_password' });
    expect(await service.verifyCode({ ...context, requestId, code: '123456' })).toMatchObject({
      step: 'set_password',
      requestId,
    });
    expect(attempt.status).toBe('pending_password');
    expect(attempt.accountUuid).toBe('account');
  });

  it('sets a password only through the pending-password grant and consumes it', async () => {
    attempt.status = 'pending_password';
    attempt.accountUuid = 'account';
    passwords.hash.mockResolvedValue('scrypt-hash');
    expect(await service.setPassword({ ...context, requestId, password: 'fixture-password' })).toBe('account');
    expect(attempts.withPending).toHaveBeenCalledWith(
      requestId,
      expect.any(String),
      'pending_password',
      expect.any(Function),
    );
    expect(registration.setPassword).toHaveBeenCalledWith('account', 'scrypt-hash', {});
    expect(attempt.status).toBe('completed');
  });

  it('rejects a different gateway before making any OTP verification call', async () => {
    await expect(service.verifyCode({ ...context, gateway: 'admin_gw', requestId, code: '123456' })).rejects.toThrow();
    expect(otp.verify).not.toHaveBeenCalled();
  });
});
