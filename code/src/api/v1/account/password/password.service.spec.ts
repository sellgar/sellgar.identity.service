import { PasswordService } from './password.service';

const OLD_HASH =
  '4164f2c6824f153600f2a460a727647b48a7f469c31dd613e1285f1bf89ee47df82545fba14120fbbc1a8a6ca4bcdd874def36616682e87e546ade3939ace431';

describe('PasswordService', () => {
  const passwords = new PasswordService();
  let encoded: string;
  beforeAll(async () => {
    encoded = await passwords.hash('fixture-password');
  });

  it('uses independent salts and verifies only the target password format', async () => {
    expect(await passwords.hash('fixture-password')).not.toBe(encoded);
    expect(encoded.length).toBeLessThanOrEqual(256);
    expect(encoded).not.toContain('fixture-password');
    expect(await passwords.verify('fixture-password', encoded)).toBe(true);
    expect(await passwords.verify('wrong-password', encoded)).toBe(false);
  });

  it.each([null, '', 'invalid-hash', 'scrypt$N=1073741824,r=8,p=3$bad$bad'])(
    'rejects absent or unsupported hashes: %s',
    async (value) => {
      expect(await passwords.verify('fixture-password', value)).toBe(false);
    },
  );

  it('rejects the old HMAC even for its correct original password', async () => {
    expect(await passwords.verify('Password-1', OLD_HASH)).toBe(false);
  });
});
