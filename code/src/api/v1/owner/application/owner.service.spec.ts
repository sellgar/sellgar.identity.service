import { OwnerService } from './owner.service';

const UUID = 'a8feffbf-8481-4b90-92aa-ec2c692558b8';

describe('OwnerService', () => {
  const repository = { findUser: jest.fn(), hasGuest: jest.fn() };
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
      user: { login: 'buyer@example.org', name: 'Анна', surname: 'Иванова', patronymic: null },
    });
    expect(repository.hasGuest).not.toHaveBeenCalled();
  });

  it('keeps an account without a Person as an account', async () => {
    repository.findUser.mockResolvedValue({ login: 'buyer', name: null, surname: null, patronymic: null });
    expect((await service.get(UUID)).kind).toBe('user');
  });

  it('returns guest only when a guest owner exists in Identity', async () => {
    repository.findUser.mockResolvedValue(null);
    repository.hasGuest.mockResolvedValue(true);
    expect(await service.get(UUID)).toEqual({ kind: 'guest', user: null });
    expect(repository.hasGuest).toHaveBeenCalledWith(UUID);
  });

  it('does not classify an unknown owner as a guest', async () => {
    repository.findUser.mockResolvedValue(null);
    repository.hasGuest.mockResolvedValue(false);
    expect(await service.get(UUID)).toEqual({ kind: 'unknown', user: null });
  });

  it('does not turn a database failure into a guest response', async () => {
    const error = new Error('database unavailable');
    repository.findUser.mockRejectedValue(error);
    await expect(service.get(UUID)).rejects.toBe(error);
    expect(repository.hasGuest).not.toHaveBeenCalled();
  });
});
