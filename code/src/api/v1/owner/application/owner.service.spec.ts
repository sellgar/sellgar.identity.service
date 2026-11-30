import { OwnerService } from './owner.service';

const EXPIRES_AT = '2026-12-30T12:00:00.000Z';

const UUID = 'a8feffbf-8481-4b90-92aa-ec2c692558b8';

describe('OwnerService', () => {
  const repository = {
    findUser: jest.fn(),
    findGuestExpiresAt: jest.fn(),
    findUsers: jest.fn(),
    findGuestOwners: jest.fn(),
  };
  const service = new OwnerService(repository as never);

  beforeEach(() => jest.resetAllMocks());

  it('returns only the account login and available name fields', async () => {
    repository.findUser.mockResolvedValue({
      login: 'buyer@example.org',
      name: 'Анна',
      surname: 'Иванова',
      patronymic: null,
      password: 'secret',
      birthday: 'hidden',
    });
    const result = await service.get(UUID);
    expect(result).toEqual({
      kind: 'user',
      expiresAt: null,
      user: { login: 'buyer@example.org', name: 'Анна', surname: 'Иванова', patronymic: null },
    });
    expect(repository.findGuestExpiresAt).not.toHaveBeenCalled();
  });

  it('keeps an account without a Person as an account', async () => {
    repository.findUser.mockResolvedValue({ login: 'buyer', name: null, surname: null, patronymic: null });
    expect((await service.get(UUID)).kind).toBe('user');
  });

  it('returns guest only when a guest owner exists in Identity', async () => {
    repository.findUser.mockResolvedValue(null);
    repository.findGuestExpiresAt.mockResolvedValue(EXPIRES_AT);
    expect(await service.get(UUID)).toEqual({ kind: 'guest', user: null, expiresAt: EXPIRES_AT });
    expect(repository.findGuestExpiresAt).toHaveBeenCalledWith(UUID);
  });

  it('does not classify an unknown owner as a guest', async () => {
    repository.findUser.mockResolvedValue(null);
    repository.findGuestExpiresAt.mockResolvedValue(null);
    expect(await service.get(UUID)).toEqual({ kind: 'unknown', user: null, expiresAt: null });
  });

  it('does not turn a database failure into a guest response', async () => {
    const error = new Error('database unavailable');
    repository.findUser.mockRejectedValue(error);
    await expect(service.get(UUID)).rejects.toBe(error);
    expect(repository.findGuestExpiresAt).not.toHaveBeenCalled();
  });
  it('resolves a batch with users, guests, unknowns and duplicate identifiers', async () => {
    const guest = '10e177cf-8504-4ce1-b394-7a1b23fc31ff';
    const unknown = '67b0d4c5-85b1-4d03-8c12-235a6f8c436f';
    repository.findUsers.mockResolvedValue(
      new Map([[UUID, { login: 'buyer', name: null, surname: null, patronymic: null, password: 'private' }]]),
    );
    repository.findGuestOwners.mockResolvedValue(new Map([[guest, EXPIRES_AT]]));
    const result = await service.getMany([UUID, guest, unknown, UUID]);
    expect(result.items).toEqual([
      {
        ownerUuid: UUID,
        owner: { kind: 'user', expiresAt: null, user: { login: 'buyer', name: null, surname: null, patronymic: null } },
      },
      { ownerUuid: guest, owner: { kind: 'guest', user: null, expiresAt: EXPIRES_AT } },
      { ownerUuid: unknown, owner: { kind: 'unknown', user: null, expiresAt: null } },
    ]);
    expect(repository.findUsers).toHaveBeenCalledTimes(1);
    expect(repository.findGuestOwners).toHaveBeenCalledWith([guest, unknown]);
    expect(repository.findUser).not.toHaveBeenCalled();
    expect(repository.findGuestExpiresAt).not.toHaveBeenCalled();
  });

  it('propagates failed batch lookup instead of fabricating guests', async () => {
    const error = new Error('database unavailable');
    repository.findUsers.mockRejectedValue(error);
    await expect(service.getMany([UUID])).rejects.toBe(error);
  });
  it('keeps an expired or revoked guest identifiable by its stored expiry', async () => {
    repository.findUser.mockResolvedValue(null);
    repository.findGuestExpiresAt.mockResolvedValue('2026-01-01T00:00:00.000Z');
    expect(await service.get(UUID)).toEqual({ kind: 'guest', user: null, expiresAt: '2026-01-01T00:00:00.000Z' });
  });
});
