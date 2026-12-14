import { CustomerAuthController } from './customer-auth.controller';

describe('CustomerAuthController', () => {
  const auth = { verifyCredentials: jest.fn() };
  const sessions = { create: jest.fn() };
  let controller: CustomerAuthController;
  const input = {
    login: 'buyer',
    password: 'fixture-password',
    device: 'browser',
    fingerprint: 'device',
    clientType: 'web',
    gateway: 'client_gw',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new CustomerAuthController(auth as never, sessions as never, {} as never);
    auth.verifyCredentials.mockResolvedValue({ uuid: 'customer-id' });
    sessions.create.mockResolvedValue({ uuid: 'session-id' });
  });

  it('issues the existing client session only for the verified customer', async () => {
    expect(await controller.signIn(input)).toEqual({ uuid: 'session-id' });
    expect(sessions.create).toHaveBeenCalledWith({
      userUuid: 'customer-id',
      sessionSecret: undefined,
      device: 'browser',
      fingerprint: 'device',
      clientType: 'web',
      gateway: 'client_gw',
      authMethod: 'password',
      assuranceLevel: 'medium',
    });
  });

  it('denies administrative gateway context before checking credentials', async () => {
    await expect(controller.signIn({ ...input, gateway: 'admin_gw' })).rejects.toMatchObject({
      message: 'Unauthorized',
    });
    expect(auth.verifyCredentials).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('does not create a session after failed authentication', async () => {
    auth.verifyCredentials.mockRejectedValue(new Error('Unauthorized'));
    await expect(controller.signIn(input)).rejects.toThrow('Unauthorized');
    expect(sessions.create).not.toHaveBeenCalled();
  });
});
