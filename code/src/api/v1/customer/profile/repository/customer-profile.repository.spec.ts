import { randomUUID } from 'node:crypto';

import { CustomerProfileModel } from '../customer-profile.model';
import { CustomerProfileRepository } from './customer-profile.repository';
import { SexEnum } from '../../../account/profile-sex';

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

describe('CustomerProfileRepository updates', () => {
  const manager = { query: jest.fn(), findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
  const subjects = { changed: jest.fn() };
  const repository = new CustomerProfileRepository(
    { transaction: (work) => work(manager) } as never,
    subjects as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    manager.query.mockResolvedValue([{ uuid: accountUuid }]);
    manager.findOne.mockResolvedValue({ ...profile, accountUuid, surname: 'Existing' });
    manager.save.mockImplementation(async (_type, value) => value);
    subjects.changed.mockResolvedValue(undefined);
  });

  it('locks the account and publishes the profile change inside the same transaction', async () => {
    const result = await repository.update({
      accountUuid,
      name: 'Updated',
      birthday: '2000-02-29',
      sex: SexEnum.FEMALE,
    });
    expect(manager.query).toHaveBeenCalledWith('SELECT uuid FROM customer_account WHERE uuid=$1 FOR UPDATE', [
      accountUuid,
    ]);
    expect(result).toMatchObject({
      uuid: profile.uuid,
      name: 'Updated',
      surname: 'Existing',
      birthday: new Date('2000-02-29T00:00:00.000Z'),
      sex: SexEnum.FEMALE,
    });
    expect(result).not.toHaveProperty('accountUuid');
    expect(subjects.changed).toHaveBeenCalledWith(manager, 'customer', accountUuid);
  });

  it('clears explicit nullable fields and retains fields absent from the patch', async () => {
    const result = await repository.update({ accountUuid, name: null, birthday: null, sex: null });
    expect(result.name).toBeNull();
    expect(result.birthday).toBeNull();
    expect(result.sex).toBeNull();
    expect(result.surname).toBe('Existing');
  });

  it('creates a missing profile with the real account FK', async () => {
    manager.findOne.mockResolvedValue(null);
    manager.create.mockImplementation((_type, values) => ({ ...values, uuid: profile.uuid }));
    expect((await repository.update({ accountUuid, name: 'New' })).name).toBe('New');
    expect(manager.create).toHaveBeenCalledWith(CustomerProfileModel, expect.objectContaining({ accountUuid }));
    expect(subjects.changed).toHaveBeenCalledTimes(1);
  });

  it('does not write or publish for a missing customer account', async () => {
    manager.query.mockResolvedValue([]);
    await expect(repository.update({ accountUuid, name: 'Other' })).rejects.toThrow('Customer account not found');
    expect(manager.save).not.toHaveBeenCalled();
    expect(subjects.changed).not.toHaveBeenCalled();
  });
});
