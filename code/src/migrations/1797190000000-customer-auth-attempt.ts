import { MigrationInterface, QueryRunner } from 'typeorm';

export class CustomerAuthAttempt1797190000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE customer_auth_attempt (
      request_id varchar(43) PRIMARY KEY,
      login varchar(256) NOT NULL,
      context_hash varchar(64) NOT NULL,
      status varchar(32) NOT NULL CHECK (status IN ('pending_code','pending_password','completed')),
      account_uuid uuid REFERENCES customer_account(uuid) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL,
      CHECK (status <> 'pending_password' OR account_uuid IS NOT NULL)
    )`);
    await runner.query('CREATE INDEX customer_auth_attempt_expires_idx ON customer_auth_attempt(expires_at)');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE customer_auth_attempt');
  }
}
