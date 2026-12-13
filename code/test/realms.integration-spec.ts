import { randomBytes, randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { OutboxWriter } from '@sellgar/outbox';

import { firstValueFrom, timeout } from 'rxjs';
import { AppModule } from '../src/app.module';
import { HealthService } from '../src/api/health/health.service';
import { DataSource } from 'typeorm';

import { IDENTITY_OUTBOX_OPTIONS } from '../src/integration/subjects/identity-outbox.options';

import { SubjectRepository } from '../src/integration/subjects/subject.repository';

import database from '../src/data-source';
import { PasswordService } from '../src/api/v1/account/password/password.service';
import { IdentityAccountRealms1797160000000 } from '../src/migrations/1797160000000-identity-account-realms';
import { SessionRepository } from '../src/api/v1/session/repository/repository.repository';
import { SessionService } from '../src/api/v1/session/service/session.service';
import { CustomerAuthService } from '../src/api/v1/customer/auth/service/customer-auth.service';
import { CustomerAuthRepository } from '../src/api/v1/customer/auth/repository/customer-auth.repository';
import { StaffAuthRepository } from '../src/api/v1/staff/auth/repository/staff-auth.repository';
import { StaffAuthService } from '../src/api/v1/staff/auth/service/staff-auth.service';
import { StaffAuthController } from '../src/api/v1/staff/auth/controller/staff-auth.controller';
import { StaffAccountRepository } from '../src/api/v1/staff/account/repository/staff-account.repository';
import { OwnerRepository } from '../src/api/v1/owner/data/owner.repository';
import { StaffAccountModel } from '../src/api/v1/staff/account/staff-account.model';
import { CustomerAccountModel } from '../src/api/v1/customer/account/customer-account.model';
import { StaffSessionModel } from '../src/api/v1/staff/session/staff-session.model';
import { CustomerSessionModel } from '../src/api/v1/customer/session/customer-session.model';

const integration = process.env.IDENTITY_INTEGRATION === 'true' ? describe : describe.skip;
integration('Identity account realms on PostgreSQL', () => {
  const schema = `identity_test_${randomBytes(8).toString('hex')}`;
  const staffUuid = randomUUID();
  const blockedUuid = randomUUID();
  const customerUuid = randomUUID();
  const guestOwner = randomUUID();
  const oldStaffSession = randomUUID();
  const oldGuestSession = randomUUID();
  const oldClientAccountSession = randomUUID();
  const pendingClosure = randomUUID(),
    publishedClosure = randomUUID();
  const password = 'fixture-password';
  const customerPassword = 'customer-fixture-password';
  const config = new ConfigService({
    SESSION_SECRET_HASH_KEY: 'fixture-session-key',
    FINGERPRINT_STORAGE_SECRET: 'fixture-fingerprint-key',
    SESSION_RENEW_REQUIRED_AFTER_MS: '300000',
    SESSION_EXPIRES_AFTER_MS: '86400000',
  });
  let passwordHash: string;
  let source: DataSource;
  let sessions: SessionService;
  let repository: SessionRepository;
  let auth: StaffAuthService;

  beforeAll(async () => {
    passwordHash = await new PasswordService().hash(password);
    const options = {
      ...database.options,
      schema,
      extra: { options: `-c search_path=${schema},public` },
    };
    source = new DataSource({
      ...options,
      migrations: (database.options.migrations as Function[]).filter(
        (migration) =>
          ![
            'IdentityAccountRealms1797160000000',
            'IdentitySubjectProjections1797170000000',
            'CustomerAccountLogin1797180000000',
          ].includes(migration.name),
      ),
    });
    await source.initialize();
    await source.query(`CREATE SCHEMA "${schema}"`);
    await source.runMigrations();
    // Older installations used the quoted enum name "Sex" instead of the baseline name.
    await source.query('ALTER TYPE person_sex_enum RENAME TO "Sex"');
    await source.query(
      `INSERT INTO "user" (uuid,login,password,is_blocked) VALUES
      ($1,'staff@example.org',$3,false),($2,'blocked@example.org',$3,true)`,
      [staffUuid, blockedUuid, passwordHash],
    );
    await source.query(
      `INSERT INTO person (user_uuid,name,surname,patronymic,birthday)
      VALUES ($1,'Staff','Person','', '2000-01-01')`,
      [staffUuid],
    );
    await source.query(
      `INSERT INTO session
      (uuid,user_uuid,owner_uuid,device,fingerprint_hash,secret_hash,client_type,gateway,auth_method,assurance_level,status,is_revoked,renew_required_at,expires_at)
      VALUES ($1,$2,$3,'fixture','fingerprint',$4,'web',$5,$6,'medium','active',false,now()+interval '1 hour',now()+interval '1 day')`,
      [oldStaffSession, staffUuid, staffUuid, 'staff-session', 'admin_gw', 'password'],
    );
    await source.query(
      `INSERT INTO session
      (uuid,user_uuid,owner_uuid,device,fingerprint_hash,secret_hash,client_type,gateway,auth_method,assurance_level,status,is_revoked,renew_required_at,expires_at)
      VALUES ($1,NULL,$2,'fixture','fingerprint','guest-session','web','client_gw','guest','anonymous','active',false,now()+interval '1 hour',now()+interval '1 day')`,
      [oldGuestSession, guestOwner],
    );
    await source.query(
      `INSERT INTO session
      (uuid,user_uuid,owner_uuid,device,fingerprint_hash,secret_hash,client_type,gateway,auth_method,assurance_level,status,is_revoked,renew_required_at,expires_at)
      VALUES ($1,$2,$2,'fixture','fingerprint','legacy-client-account','web','client_gw','password','medium','active',false,now()+interval '1 hour',now()+interval '1 day')`,
      [oldClientAccountSession, staffUuid],
    );
    await source.query(
      `INSERT INTO session_owner_outbox(uuid,owner_uuid,reason,published_at)
      VALUES($1,$2,'expired',NULL),($3,$4,'manual',now())`,
      [pendingClosure, randomUUID(), publishedClosure, randomUUID()],
    );
    await source.destroy();
    source = new DataSource(options);
    await source.initialize();
    expect(await source.runMigrations()).toHaveLength(3);
    expect(await source.runMigrations()).toHaveLength(0);
    repository = new SessionRepository(
      source,
      new SubjectRepository(source, new OutboxWriter(IDENTITY_OUTBOX_OPTIONS)),
    );
    sessions = new SessionService(repository, config);
    auth = new StaffAuthService(new StaffAuthRepository(source), new PasswordService());
    await source.query(
      `INSERT INTO customer_account(uuid,login,password_hash,status)
      VALUES ($1,'staff@example.org',$2,'active')`,
      [customerUuid, await new PasswordService().hash(customerPassword)],
    );
  });

  afterAll(async () => {
    if (source && !source.isInitialized) await source.initialize();
    if (source?.isInitialized) {
      await source.query(`DROP SCHEMA "${schema}" CASCADE`);
      await source.destroy();
    }
  });

  function issue(userUuid: string, gateway: string) {
    return sessions.create({
      userUuid,
      gateway,
      fingerprint: randomUUID(),
      device: 'fixture',
      clientType: 'web',
      authMethod: 'password',
      assuranceLevel: 'medium',
    });
  }

  it('preserves staff identifiers, credentials, profiles and account status', async () => {
    expect(await source.query('SELECT uuid,status,password_hash FROM staff_account ORDER BY login')).toEqual(
      expect.arrayContaining([
        { uuid: staffUuid, status: 'active', password_hash: passwordHash },
        { uuid: blockedUuid, status: 'blocked', password_hash: passwordHash },
      ]),
    );
    expect((await source.query('SELECT account_uuid,name FROM staff_profile'))[0]).toEqual({
      account_uuid: staffUuid,
      name: 'Staff',
    });
    expect(await auth.verifyCredentials('staff@example.org', password)).toMatchObject({ uuid: staffUuid });
    await expect(auth.verifyCredentials('blocked@example.org', password)).rejects.toThrow();
    const [unchanged] = await source.query('SELECT password_hash,version FROM staff_account WHERE uuid=$1', [
      staffUuid,
    ]);
    expect(unchanged.password_hash).toBe(passwordHash);
    expect(unchanged.version).toBe('1');
    expect(
      await source.query("SELECT uuid FROM outbox_event WHERE aggregate_type='staff' AND aggregate_uuid=$1", [
        staffUuid,
      ]),
    ).toEqual([]);

    expect(await source.getRepository(StaffAccountModel).findOneByOrFail({ uuid: staffUuid })).not.toHaveProperty(
      'passwordHash',
    );
    expect(await source.getRepository(CustomerAccountModel).findOneByOrFail({ uuid: customerUuid })).not.toHaveProperty(
      'passwordHash',
    );
  });

  it('rejects old hashes without changing the password or publishing account events', async () => {
    for (const [table, uuid, login, Auth, Repository] of [
      ['staff_account', staffUuid, 'staff@example.org', StaffAuthService, StaffAuthRepository],
      ['customer_account', customerUuid, 'staff@example.org', CustomerAuthService, CustomerAuthRepository],
    ] as const) {
      const [original] = await source.query(`SELECT password_hash,version FROM ${table} WHERE uuid=$1`, [uuid]);
      const oldHash =
        '4164f2c6824f153600f2a460a727647b48a7f469c31dd613e1285f1bf89ee47df82545fba14120fbbc1a8a6ca4bcdd874def36616682e87e546ade3939ace431';
      const events = await source.query('SELECT uuid FROM outbox_event ORDER BY uuid');
      try {
        await source.query(`UPDATE ${table} SET password_hash=$1 WHERE uuid=$2`, [oldHash, uuid]);
        const service = new Auth(new Repository(source) as never, new PasswordService());
        await expect(service.verifyCredentials(login, 'Password-1')).rejects.toMatchObject({ message: 'Unauthorized' });
        expect((await source.query(`SELECT password_hash,version FROM ${table} WHERE uuid=$1`, [uuid]))[0]).toEqual({
          password_hash: oldHash,
          version: original.version,
        });
        expect(await source.query('SELECT uuid FROM outbox_event ORDER BY uuid')).toEqual(events);
      } finally {
        await source.query(`UPDATE ${table} SET password_hash=$1 WHERE uuid=$2`, [original.password_hash, uuid]);
      }
    }
  });

  it('preserves guest and staff sessions while retiring legacy shared account access', async () => {
    expect(
      (await source.query('SELECT uuid,account_uuid,status FROM staff_session WHERE uuid=$1', [oldStaffSession]))[0],
    ).toEqual({ uuid: oldStaffSession, account_uuid: staffUuid, status: 'active' });
    expect(
      (
        await source.query('SELECT uuid,owner_uuid,account_uuid FROM customer_session WHERE uuid=$1', [oldGuestSession])
      )[0],
    ).toEqual({ uuid: oldGuestSession, owner_uuid: guestOwner, account_uuid: null });
    expect(
      (
        await source.query('SELECT status,revoke_reason FROM staff_session WHERE uuid=$1', [oldClientAccountSession])
      )[0],
    ).toEqual({ status: 'revoked', revoke_reason: 'account_realm_separation' });
    expect((await source.query('SELECT count(*)::int AS count FROM customer_account'))[0].count).toBe(1);
  });

  it('migrates pending and published owner events to the shared outbox without changing event IDs', async () => {
    expect(
      await source.query("SELECT uuid,status,payload->>'reason' reason FROM outbox_event WHERE uuid=ANY($1::uuid[])", [
        [pendingClosure, publishedClosure],
      ]),
    ).toEqual(
      expect.arrayContaining([
        { uuid: pendingClosure, status: 'pending', reason: 'expired' },
        { uuid: publishedClosure, status: 'published', reason: 'manual' },
      ]),
    );
    expect(
      (await source.query("SELECT to_regclass(current_schema()||'.session_owner_outbox') old_table"))[0].old_table,
    ).toBeNull();
  });

  it('keeps credentials and session foreign keys independent even with identical logins', async () => {
    const staff = await issue(staffUuid, 'admin_gw');
    const customer = await issue(customerUuid, 'client_gw');
    expect(await repository.get({ uuid: staff.uuid, gateway: 'client_gw' })).toBeNull();
    expect(await repository.get({ uuid: customer.uuid, gateway: 'admin_gw' })).toBeNull();
    expect(await repository.get({ uuid: staff.uuid, gateway: 'admin_gw' })).toMatchObject({ accountUuid: staffUuid });
    expect(await repository.get({ uuid: customer.uuid, gateway: 'client_gw' })).toMatchObject({
      accountUuid: customerUuid,
    });
    await expect(issue(staffUuid, 'client_gw')).rejects.toThrow('Account is not active');
    await expect(issue(customerUuid, 'admin_gw')).rejects.toThrow('Account is not active');
    const controller = new StaffAuthController(auth, sessions);
    await expect(
      controller.signIn({
        login: 'staff@example.org',
        password,
        gateway: 'client_gw',
        device: 'fixture',
        fingerprint: 'fixture',
        clientType: 'web',
      }),
    ).rejects.toThrow();
  });

  it('does not accept a blocked account through an existing session', async () => {
    const session = await issue(customerUuid, 'client_gw');
    await source.query("UPDATE customer_account SET status='blocked' WHERE uuid=$1", [customerUuid]);
    expect(await repository.get({ uuid: session.uuid, gateway: 'client_gw' })).toBeNull();
    await source.query("UPDATE customer_account SET status='active' WHERE uuid=$1", [customerUuid]);
    await expect(issue(blockedUuid, 'admin_gw')).rejects.toThrow('Account is not active');
  });

  it('preserves rotation, renewal grace and isolation in both realms', async () => {
    for (const [uuid, gateway] of [
      [staffUuid, 'admin_gw'],
      [customerUuid, 'client_gw'],
    ]) {
      const fingerprint = randomUUID();
      const session = await sessions.create({
        userUuid: uuid,
        gateway,
        fingerprint,
        device: 'fixture',
        clientType: 'web',
        authMethod: 'password',
        assuranceLevel: 'medium',
      });
      const input = { gateway, fingerprint, sessionSecret: session.sessionSecret, clientType: 'web' };
      expect((await sessions.verify(input)).data.status).toBe('active');
      const attempts = await Promise.all([sessions.renew(input), sessions.renew(input)]);
      expect(attempts.filter(Boolean)).toHaveLength(1);
      expect((await sessions.verify(input)).data.status).toBe('active');
      await sessions.remove(input);
      expect(
        (await sessions.verify({ ...input, sessionSecret: attempts.find(Boolean).sessionSecret })).data.status,
      ).toBe('revoked');
      expect((await sessions.verify(input)).data.status).toBe('invalid');
    }
  });

  it('keeps customer owner lookup independent of staff and preserves guest owners', async () => {
    const owners = new OwnerRepository(source);
    expect(await owners.findUser(staffUuid)).toBeNull();
    expect(await owners.findUser(customerUuid)).toMatchObject({ login: 'staff@example.org' });
    expect((await owners.findGuestOwners([guestOwner])).has(guestOwner)).toBe(true);
  });

  it('enforces a single unique login and account state constraints in PostgreSQL', async () => {
    await expect(source.query('INSERT INTO customer_account DEFAULT VALUES')).rejects.toThrow();
    await expect(source.query("INSERT INTO customer_account(login) VALUES ('staff@example.org')")).rejects.toThrow();
    await expect(
      source.query("INSERT INTO customer_account(login,status) VALUES ('other@example.org','active')"),
    ).rejects.toThrow();
    await expect(
      source.query("UPDATE customer_account SET status='unknown' WHERE uuid=$1", [customerUuid]),
    ).rejects.toThrow();
    const pending = await source.query(
      "INSERT INTO customer_account(login) VALUES ('+79150000000') RETURNING status,password_hash",
    );
    expect(pending[0]).toEqual({ status: 'pending_confirmation', password_hash: null });
  });

  it('retains roles and permissions exclusively in staff with valid assignments', async () => {
    await source.query("INSERT INTO staff_role VALUES ('manager','Manager')");
    await source.query("INSERT INTO staff_permission VALUES ('orders.read','Read orders')");
    await source.query("INSERT INTO staff_role_permission VALUES ('manager','orders.read')");
    await source.query("INSERT INTO staff_account_role VALUES ($1,'manager')", [staffUuid]);
    await expect(
      source.query("INSERT INTO staff_account_role VALUES ($1,'manager')", [customerUuid]),
    ).rejects.toThrow();
    expect(
      (
        await new StaffAccountRepository(
          source,
          new SubjectRepository(source, new OutboxWriter(IDENTITY_OUTBOX_OPTIONS)),
        ).getByUuid(staffUuid)
      ).roles,
    ).toEqual(['manager']);
    await expect(new IdentityAccountRealms1797160000000().down()).rejects.toThrow('cannot be merged automatically');
    expect(source.getMetadata(StaffSessionModel).tableName).toBe('staff_session');
    expect(source.getMetadata(CustomerSessionModel).tableName).toBe('customer_session');
  });

  it('serves staff login and isolated sessions through the actual Nest RabbitMQ application', async () => {
    const runtimeConfig = new ConfigService({
      ...process.env,
      SESSION_SECRET_HASH_KEY: 'fixture-session-key',
      FINGERPRINT_STORAGE_SECRET: 'fixture-fingerprint-key',
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue(source)
      .overrideProvider(ConfigService)
      .useValue(runtimeConfig)
      .compile();
    const app = module.createNestApplication();
    const options = {
      urls: [
        {
          hostname: process.env.AMQP_HOSTNAME,
          port: Number(process.env.AMQP_PORT),
          username: process.env.AMQP_USERNAME,
          password: process.env.AMQP_PASSWORD,
        },
      ],
      queue: schema,
      queueOptions: { durable: false, autoDelete: true },
    };
    const server = app.connectMicroservice({ transport: Transport.RMQ, options });
    server.status.subscribe((status) =>
      app.get(HealthService).setBrokerConnected(status === 'connected' || status === 'unblocked'),
    );
    const client = ClientProxyFactory.create({ transport: Transport.RMQ, options });
    const command = (cmd: string, input: unknown) => firstValueFrom(client.send({ cmd }, input).pipe(timeout(5000)));
    try {
      await app.init();
      await app.startAllMicroservices();
      await app.listen(0, '127.0.0.1');
      await client.connect();
      if (process.env.ADMIN_IDENTITY_SMOKE === 'true') {
        const smoke = require('../../../../gateway/sellgar.admin.gateway/code/scripts/smoke-identity-realms.cjs');
        expect(
          await smoke({
            options,
            login: 'staff@example.org',
            password,
            uuid: staffUuid,
            beforeRenew: () =>
              source.query(
                `UPDATE staff_session SET renew_required_at=now()-interval '1 second'
            WHERE account_uuid=$1 AND status='active'`,
                [staffUuid],
              ),
          }),
        ).toMatchObject({ signIn: 200, profile: 200, renewal: 200, revoked: 401 });
      }
      if (process.env.CLIENT_IDENTITY_SMOKE === 'true') {
        const smoke = require('../../../../gateway/sellgar.client.gateway/code/scripts/smoke-customer-auth.cjs');
        expect(
          await smoke({
            options,
            login: 'staff@example.org',
            password: customerPassword,
            staffPassword: password,
            uuid: customerUuid,
            beforeRenew: () =>
              source.query(
                `UPDATE customer_session SET renew_required_at=now()-interval '1 second'
            WHERE account_uuid=$1 AND status='active'`,
                [customerUuid],
              ),
          }),
        ).toMatchObject({ staffPassword: 401, signIn: 201, session: 200, renewal: 201, revoked: 401 });
      }
      const input = {
        login: 'staff@example.org',
        password,
        gateway: 'admin_gw',
        fingerprint: randomUUID(),
        device: 'fixture',
        clientType: 'web',
      };
      const issued = await command('identity.auth.signIn', input);
      expect(issued).toMatchObject({ userId: staffUuid, ownerUuid: staffUuid });
      expect(await command('identity.user.get', { uuid: staffUuid })).toMatchObject({
        uuid: staffUuid,
        login: 'staff@example.org',
        roles: ['manager'],
        isBlocked: false,
      });
      expect(await command('identity.person.get:userUuid', { userUuid: staffUuid })).toMatchObject({
        name: 'Staff',
        surname: 'Person',
        sex: null,
      });
      const observer = await new DataSource({ ...source.options, entities: [], migrations: [] }).initialize();
      try {
        const [persisted] = await observer.query('SELECT account_uuid,status FROM staff_session WHERE uuid=$1', [
          issued.uuid,
        ]);
        expect(persisted).toEqual({ account_uuid: staffUuid, status: 'active' });
      } finally {
        await observer.destroy();
      }
      const verification = {
        gateway: input.gateway,
        fingerprint: input.fingerprint,
        clientType: input.clientType,
        sessionSecret: issued.sessionSecret,
      };
      expect((await command('identity.session.verify', verification)).data.status).toBe('active');
      expect((await command('identity.session.verify', { ...verification, gateway: 'client_gw' })).data.status).toBe(
        'invalid',
      );
      await expect(command('identity.auth.signIn', { ...input, gateway: 'client_gw' })).rejects.toMatchObject({
        statusCode: 401,
      });
      const customerInput = { ...input, password: customerPassword, gateway: 'client_gw' };
      const customerSession = await command('identity.customer.auth.signIn', customerInput);
      expect(customerSession).toMatchObject({ userId: customerUuid, ownerUuid: customerUuid });
      expect(
        (await source.query('SELECT account_uuid FROM customer_session WHERE uuid=$1', [customerSession.uuid]))[0]
          .account_uuid,
      ).toBe(customerUuid);
      await expect(command('identity.customer.auth.signIn', { ...customerInput, password })).rejects.toMatchObject({
        statusCode: 401,
      });
      await expect(
        command('identity.customer.auth.signIn', { ...customerInput, gateway: 'admin_gw' }),
      ).rejects.toMatchObject({ statusCode: 401 });
      await expect(command('identity.auth.signIn', { ...input, password: customerPassword })).rejects.toMatchObject({
        statusCode: 401,
      });
      const onlyStaffUuid = randomUUID();
      await source.query(
        `INSERT INTO staff_account(uuid,login,password_hash,status) VALUES($1,'staff-only@example.org',$2,'active')`,
        [onlyStaffUuid, passwordHash],
      );
      await expect(
        command('identity.customer.auth.signIn', { ...customerInput, login: 'staff-only@example.org', password }),
      ).rejects.toMatchObject({ statusCode: 401 });
      for (const status of ['pending_confirmation', 'pending_password', 'blocked']) {
        await source.query('UPDATE customer_account SET status=$1,password_hash=$2 WHERE uuid=$3', [
          status,
          status === 'blocked' ? await new PasswordService().hash(customerPassword) : null,
          customerUuid,
        ]);
        await expect(command('identity.customer.auth.signIn', customerInput)).rejects.toMatchObject({
          statusCode: 401,
        });
      }
      await source.query("UPDATE customer_account SET status='active',password_hash=$1 WHERE uuid=$2", [
        await new PasswordService().hash(customerPassword),
        customerUuid,
      ]);
      const phoneUuid = randomUUID();
      await source.query(
        `INSERT INTO customer_account(uuid,login,password_hash,status) VALUES($1,'+79991234567',$2,'active')`,
        [phoneUuid, await new PasswordService().hash(customerPassword)],
      );
      expect(await command('identity.customer.auth.signIn', { ...customerInput, login: '+79991234567' })).toMatchObject(
        { userId: phoneUuid, ownerUuid: phoneUuid },
      );

      await expect(
        command('identity.session.issueGuest', {
          gateway: 'client_gw',
          fingerprint: randomUUID(),
          device: 'fixture',
          clientType: 'web',
        }),
      ).rejects.toMatchObject({ statusCode: 401 });
      expect((await fetch(`${await app.getUrl()}/health`)).status).toBe(200);
      await command('identity.session.revoke', verification);
      expect((await command('identity.session.verify', verification)).data.status).toBe('revoked');
    } finally {
      await client.close();
      await app.close();
    }
  });
});
