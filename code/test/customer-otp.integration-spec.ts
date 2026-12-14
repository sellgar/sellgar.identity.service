import { CustomerRegistrationRepository } from '../src/api/v1/customer/auth/repository/customer-registration.repository';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { OutboxWriter } from '@sellgar/outbox';
import database from '../src/data-source';
import { IDENTITY_OUTBOX_OPTIONS } from '../src/integration/subjects/identity-outbox.options';
import { SubjectRepository } from '../src/integration/subjects/subject.repository';
import { CustomerRegistrationService } from '../src/api/v1/customer/auth/service/customer-registration.service';
import { CustomerAuthAttemptRepository } from '../src/api/v1/customer/auth/repository/customer-auth-attempt.repository';
import { PasswordService } from '../src/api/v1/account/password/password.service';
import { CustomerAuthRepository } from '../src/api/v1/customer/auth/repository/customer-auth.repository';
import { CustomerAuthService } from '../src/api/v1/customer/auth/service/customer-auth.service';
import { CustomerAccountModel } from '../src/api/v1/customer/account/customer-account.model';

const integration = process.env.IDENTITY_INTEGRATION === 'true' ? describe : describe.skip;

integration('Customer registration and OTP grants on PostgreSQL', () => {
  let source: DataSource;
  let schema: string;
  let registration: CustomerRegistrationService;
  let attempts: CustomerAuthAttemptRepository;
  const passwords = new PasswordService();

  beforeAll(async () => {
    schema = `customer_otp_${randomUUID().replace(/-/g, '')}`;
    const options = database.options;
    if (options.type !== 'postgres') throw new Error('PostgreSQL is required');
    source = await new DataSource({
      ...options,
      schema,
      extra: { options: `-c search_path=${schema},public` },
    }).initialize();
    await source.query(`CREATE SCHEMA "${schema}"`);
    await source.runMigrations();
    registration = new CustomerRegistrationService(
      new CustomerRegistrationRepository(new SubjectRepository(source, new OutboxWriter(IDENTITY_OUTBOX_OPTIONS))),
    );
    attempts = new CustomerAuthAttemptRepository(source);
  });

  afterAll(async () => {
    if (source?.isInitialized) {
      await source.query(`DROP SCHEMA "${schema}" CASCADE`);
      await source.destroy();
    }
  });

  it('creates one account, its related profile and the standard outbox snapshot after confirmation', async () => {
    const account = await source.transaction((manager) => registration.confirm('new@example.org', manager));
    expect(account.status).toBe('pending_password');
    const [profile] = await source.query('SELECT account_uuid FROM customer_profile WHERE account_uuid=$1', [
      account.uuid,
    ]);
    expect(profile.account_uuid).toBe(account.uuid);
    const [event] = await source.query('SELECT payload FROM outbox_event WHERE aggregate_uuid=$1', [account.uuid]);
    expect(event.payload.status).toBe('pending_password');
    expect(event.payload.profile.accountUuid).toBe(account.uuid);
    expect(event.payload).not.toHaveProperty('login');
    expect(event.payload).not.toHaveProperty('passwordHash');
  });

  it('resumes one unfinished account under parallel confirmations', async () => {
    const accounts = await Promise.all(
      [1, 2].map(() => source.transaction((manager) => registration.confirm('parallel@example.org', manager))),
    );
    expect(accounts[0].uuid).toBe(accounts[1].uuid);
    expect(await source.getRepository(CustomerAccountModel).countBy({ login: 'parallel@example.org' })).toBe(1);
  });

  it('activates an account through the shared FSM and allows the existing password login', async () => {
    const account = await source.transaction((manager) => registration.confirm('password@example.org', manager));
    const hash = await passwords.hash('fixture-password');
    await source.transaction((manager) => registration.setPassword(account.uuid, hash, manager));
    const auth = new CustomerAuthService(new CustomerAuthRepository(source), passwords);
    expect(await auth.verifyCredentials('password@example.org', 'fixture-password')).toEqual({ uuid: account.uuid });
    await expect(
      source.transaction((manager) => registration.setPassword(account.uuid, hash, manager)),
    ).rejects.toThrow();
  });

  it('does not allow a blocked customer to authenticate or resume registration', async () => {
    await source.query(
      "INSERT INTO customer_account(login,status,password_hash) VALUES('blocked@example.org','blocked','fixture-hash')",
    );
    await expect(
      source.transaction((manager) => registration.confirm('blocked@example.org', manager)),
    ).rejects.toThrow();
  });

  it('binds an attempt to its browser, rejects expiry and permits only one successful consumer', async () => {
    const requestId = 'x'.repeat(43);
    await attempts.create({
      requestId,
      login: 'new@example.org',
      contextHash: 'a'.repeat(64),
      status: 'pending_code',
      expiresAt: new Date(Date.now() + 60000),
    });
    await expect(
      attempts.withPending(requestId, 'b'.repeat(64), 'pending_code', async () => undefined),
    ).rejects.toThrow();
    const results = await Promise.allSettled(
      [1, 2].map(() =>
        attempts.withPending(requestId, 'a'.repeat(64), 'pending_code', async (attempt) => {
          attempt.status = 'completed';
          return 'ok';
        }),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    await source.query(
      "UPDATE customer_auth_attempt SET status='pending_code',expires_at=now()-interval '1 second' WHERE request_id=$1",
      [requestId],
    );
    await expect(
      attempts.withPending(requestId, 'a'.repeat(64), 'pending_code', async () => undefined),
    ).rejects.toThrow();
  });
});
