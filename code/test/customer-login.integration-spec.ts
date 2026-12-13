import { randomUUID } from 'node:crypto';

import { DataSource } from 'typeorm';

import database from '../src/data-source';
import { CustomerAccountModel } from '../src/api/v1/customer/account/customer-account.model';
import { CustomerAccountLogin1797180000000 } from '../src/migrations/1797180000000-customer-account-login';

const integration = process.env.IDENTITY_INTEGRATION === 'true' ? describe : describe.skip;

integration('Customer account login migration on PostgreSQL', () => {
  let source: DataSource;
  let schema: string;

  beforeEach(async () => {
    schema = `customer_login_${randomUUID().replace(/-/g, '')}`;
    const options = database.options;
    if (options.type !== 'postgres') throw new Error('PostgreSQL configuration is required');
    source = await new DataSource({
      ...options,
      schema,
      extra: { options: `-c search_path=${schema},public` },
      migrations: (database.options.migrations as Function[]).filter(
        (migration) => migration.name !== 'CustomerAccountLogin1797180000000',
      ),
    }).initialize();
    await source.query(`CREATE SCHEMA "${schema}"`);
    await source.runMigrations();
  });

  afterEach(async () => {
    if (source?.isInitialized) {
      await source.query(`DROP SCHEMA "${schema}" CASCADE`);
      await source.destroy();
    }
  });

  async function migrate() {
    await source.transaction(async (manager) => {
      await new CustomerAccountLogin1797180000000().up(manager.queryRunner!);
    });
  }

  it('preserves identifiers, credentials, profile and session links for either login format', async () => {
    const emailUuid = randomUUID(),
      phoneUuid = randomUUID(),
      profileUuid = randomUUID(),
      sessionUuid = randomUUID();
    await source.query(
      `INSERT INTO customer_account(uuid,email,password_hash,status,version,created_at,updated_at)
      VALUES($1,'buyer@example.org','fixture-hash','active',7,'2026-01-01','2026-01-02')`,
      [emailUuid],
    );
    await source.query(`INSERT INTO customer_account(uuid,phone) VALUES($1,'+79991234567')`, [phoneUuid]);
    await source.query(`INSERT INTO customer_profile(uuid,account_uuid,name) VALUES($1,$2,'Buyer')`, [
      profileUuid,
      emailUuid,
    ]);
    await source.query(
      `INSERT INTO customer_session(uuid,owner_uuid,account_uuid,device,fingerprint_hash,secret_hash,
      client_type,gateway,auth_method,assurance_level,status,is_revoked,renew_required_at,expires_at)
      VALUES($1,$2,$2,'fixture','fixture','fixture','web','client_gw','password','medium','active',false,
      now()+interval '1 hour',now()+interval '1 day')`,
      [sessionUuid, emailUuid],
    );
    const before = (
      await source.query(
        'SELECT uuid,password_hash,status,version,created_at,updated_at FROM customer_account WHERE uuid=$1',
        [emailUuid],
      )
    )[0];
    await migrate();
    expect(
      (
        await source.query(
          'SELECT uuid,password_hash,status,version,created_at,updated_at FROM customer_account WHERE uuid=$1',
          [emailUuid],
        )
      )[0],
    ).toEqual(before);
    expect((await source.getRepository(CustomerAccountModel).findOneByOrFail({ uuid: emailUuid })).login).toBe(
      'buyer@example.org',
    );
    expect((await source.getRepository(CustomerAccountModel).findOneByOrFail({ uuid: phoneUuid })).login).toBe(
      '+79991234567',
    );
    expect(
      (await source.query('SELECT uuid,account_uuid FROM customer_profile WHERE uuid=$1', [profileUuid]))[0],
    ).toEqual({ uuid: profileUuid, account_uuid: emailUuid });
    expect(
      (await source.query('SELECT account_uuid FROM customer_session WHERE uuid=$1', [sessionUuid]))[0].account_uuid,
    ).toBe(emailUuid);
    expect(
      await source.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema=$1
      AND table_name='customer_account' AND column_name IN ('email','phone')`,
        [schema],
      ),
    ).toEqual([]);
    await expect(source.query("INSERT INTO customer_account(login) VALUES ('buyer@example.org')")).rejects.toThrow(
      'customer_account_login_uindex',
    );
    await expect(source.query("INSERT INTO customer_account(login) VALUES ('+79991234567')")).rejects.toThrow(
      'customer_account_login_uindex',
    );
    await expect(source.query('INSERT INTO customer_account DEFAULT VALUES')).rejects.toThrow();
  });

  it('requires an explicit choice when the old row has two identifiers and leaves data untouched on failure', async () => {
    const uuid = randomUUID();
    await source.query(`INSERT INTO customer_account(uuid,email,phone) VALUES($1,'buyer@example.org','+79991234567')`, [
      uuid,
    ]);
    await expect(migrate()).rejects.toThrow('Choose one login');
    expect((await source.query('SELECT email,phone FROM customer_account WHERE uuid=$1', [uuid]))[0]).toEqual({
      email: 'buyer@example.org',
      phone: '+79991234567',
    });
    expect(
      await source.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema=$1
      AND table_name='customer_account' AND column_name='login'`,
        [schema],
      ),
    ).toEqual([]);
    await source.query('UPDATE customer_account SET phone=NULL WHERE uuid=$1', [uuid]);
    await migrate();
    expect((await source.query('SELECT login FROM customer_account WHERE uuid=$1', [uuid]))[0].login).toBe(
      'buyer@example.org',
    );
  });
});
