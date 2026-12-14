import { randomUUID } from 'node:crypto';

import { CustomerProfileModel } from '../customer-profile.model';
import { CustomerProfileRepository } from './customer-profile.repository';

const accountUuid = randomUUID();
const profile = { uuid: randomUUID(), name: null, surname: null, patronymic: null, birthday: null, sex: null };

describe('CustomerProfileRepository reads', () => {
  const findOne = jest.fn();
  const getRepository = jest.fn(() => ({ findOne }));
  const repository = new CustomerProfileRepository({ getRepository } as never, {} as never);

  beforeEach(() => jest.clearAllMocks());

  it('selects only profile fields by the customer FK', async () => {
    findOne.mockResolvedValue({ ...profile, accountUuid, account: { login: 'private' } });
    expect(await repository.getByAccountUuid(accountUuid)).toEqual(profile);
    expect(getRepository).toHaveBeenCalledWith(CustomerProfileModel);
    expect(findOne).toHaveBeenCalledWith({
      where: { accountUuid },
      select: { uuid: true, name: true, surname: true, patronymic: true, birthday: true, sex: true },
    });
  });

  it('returns null only for an absent profile', async () => {
    findOne.mockResolvedValue(null);
    expect(await repository.getByAccountUuid(accountUuid)).toBeNull();
    const failure = new Error('PostgreSQL unavailable');
    findOne.mockRejectedValue(failure);
    await expect(repository.getByAccountUuid(accountUuid)).rejects.toBe(failure);
  });
});
