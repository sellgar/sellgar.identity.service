import { MigrationInterface, QueryRunner } from 'typeorm';

export class IdentityAccountRealms1797160000000 implements MigrationInterface {
  name = 'IdentityAccountRealms1797160000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE "user" RENAME TO staff_account');
    await runner.query('ALTER TABLE staff_account RENAME COLUMN password TO password_hash');
    await runner.query(
      "ALTER TABLE staff_account ADD COLUMN status varchar(32) NOT NULL DEFAULT 'pending_confirmation'",
    );
    await runner.query("UPDATE staff_account SET status=CASE WHEN is_blocked THEN 'blocked' ELSE 'active' END");
    await runner.query('ALTER TABLE staff_account DROP COLUMN is_blocked, ALTER COLUMN password_hash DROP NOT NULL');
    await runner.query('CREATE UNIQUE INDEX staff_account_login_uindex ON staff_account(login)');
    await runner.query(`ALTER TABLE staff_account ADD CONSTRAINT staff_account_status_check
      CHECK (status IN ('pending_confirmation','pending_password','active','blocked')),
      ADD CONSTRAINT staff_account_password_check CHECK
      ((status IN ('active','blocked') AND password_hash IS NOT NULL) OR
       (status IN ('pending_confirmation','pending_password') AND password_hash IS NULL))`);

    const [sexType] = await runner.query(`SELECT atttypid::regtype::text AS name
      FROM pg_attribute WHERE attrelid='person'::regclass AND attname='sex' AND NOT attisdropped`);
    await runner.query(`ALTER TYPE ${sexType.name} RENAME TO profile_sex_enum`);
    await runner.query('ALTER TABLE person RENAME TO staff_profile');
    await runner.query('ALTER TABLE staff_profile RENAME COLUMN user_uuid TO account_uuid');
    await runner.query(`CREATE TABLE customer_account (
      uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email varchar(256), phone varchar(16), password_hash varchar(256),
      status varchar(32) NOT NULL DEFAULT 'pending_confirmation',
      created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now(),
      CONSTRAINT customer_account_contact_check CHECK (email IS NOT NULL OR phone IS NOT NULL),
      CONSTRAINT customer_account_email_check CHECK (email IS NULL OR (email <> '' AND email=lower(btrim(email)))),
      CONSTRAINT customer_account_phone_check CHECK (phone IS NULL OR phone ~ '^\\+[1-9][0-9]{6,14}$'),
      CONSTRAINT customer_account_status_check CHECK (status IN ('pending_confirmation','pending_password','active','blocked')),
      CONSTRAINT customer_account_password_check CHECK
      ((status IN ('active','blocked') AND password_hash IS NOT NULL) OR
       (status IN ('pending_confirmation','pending_password') AND password_hash IS NULL))
    )`);
    await runner.query('CREATE UNIQUE INDEX customer_account_email_uindex ON customer_account(email)');
    await runner.query('CREATE UNIQUE INDEX customer_account_phone_uindex ON customer_account(phone)');
    await runner.query(`CREATE TABLE customer_profile (
      uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      account_uuid uuid NOT NULL UNIQUE REFERENCES customer_account(uuid) ON DELETE CASCADE,
      name varchar(256), surname varchar(256), patronymic varchar(256), birthday timestamp, sex profile_sex_enum,
      created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
    )`);

    await runner.query('ALTER TABLE session RENAME TO staff_session');
    await runner.query('ALTER TABLE staff_session RENAME COLUMN user_uuid TO account_uuid');
    // Preserve existing session columns and indexes; each realm owns its account foreign key.
    await runner.query('CREATE TABLE customer_session (LIKE staff_session INCLUDING ALL)');
    await runner.query(`ALTER TABLE customer_session ADD CONSTRAINT customer_session_account_fk
      FOREIGN KEY (account_uuid) REFERENCES customer_account(uuid) ON DELETE CASCADE`);
    await runner.query("ALTER TABLE customer_session ALTER COLUMN gateway SET DEFAULT 'client_gw'");
    await runner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM staff_session WHERE account_uuid IS NULL AND gateway <> 'client_gw')
      THEN RAISE EXCEPTION 'Guest sessions outside client_gw require explicit migration'; END IF;
    END $$`);
    await runner.query('INSERT INTO customer_session SELECT * FROM staff_session WHERE account_uuid IS NULL');
    await runner.query('DELETE FROM staff_session WHERE account_uuid IS NULL');
    await runner.query('ALTER TABLE staff_session ALTER COLUMN account_uuid SET NOT NULL');
    // Previously shared staff credentials must not remain authenticated in the customer realm.
    await runner.query(`UPDATE staff_session SET status='revoked', is_revoked=true,
      revoked_at=COALESCE(revoked_at,now()), updated_at=now(), revoke_reason='account_realm_separation'
      WHERE gateway <> 'admin_gw' AND status='active'`);
    await runner.query('DROP INDEX session_guest_owner_uindex');
    await runner.query('DROP INDEX session_guest_expiry_idx');
    await runner.query(
      `ALTER TABLE customer_session ADD CONSTRAINT customer_session_gateway_check CHECK (gateway='client_gw')`,
    );

    await runner.query(`CREATE TABLE staff_role (
      code varchar(128) PRIMARY KEY, name varchar(256) NOT NULL
    )`);
    await runner.query(`CREATE TABLE staff_permission (
      code varchar(128) PRIMARY KEY, name varchar(256) NOT NULL
    )`);
    await runner.query(`CREATE TABLE staff_account_role (
      account_uuid uuid NOT NULL REFERENCES staff_account(uuid) ON DELETE CASCADE,
      role_code varchar(128) NOT NULL REFERENCES staff_role(code) ON DELETE CASCADE,
      PRIMARY KEY (account_uuid, role_code)
    )`);
    await runner.query(`CREATE INDEX staff_account_role_role_idx ON staff_account_role(role_code)`);
    await runner.query(`CREATE TABLE staff_role_permission (
      role_code varchar(128) NOT NULL REFERENCES staff_role(code) ON DELETE CASCADE,
      permission_code varchar(128) NOT NULL REFERENCES staff_permission(code) ON DELETE CASCADE,
      PRIMARY KEY (role_code, permission_code)
    )`);
    await runner.query(`CREATE INDEX staff_role_permission_permission_idx ON staff_role_permission(permission_code)`);
  }

  async down(): Promise<void> {
    throw new Error(
      'Account realms cannot be merged automatically without losing independent accounts and access assignments',
    );
  }
}
