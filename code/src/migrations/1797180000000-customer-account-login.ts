import { MigrationInterface, QueryRunner } from 'typeorm';

export class CustomerAccountLogin1797180000000 implements MigrationInterface {
  name = 'CustomerAccountLogin1797180000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM customer_account WHERE email IS NOT NULL AND phone IS NOT NULL)
      THEN RAISE EXCEPTION 'Choose one login for customer accounts with both email and phone before migration';
      END IF;
    END $$`);
    await runner.query('ALTER TABLE customer_account ADD COLUMN login varchar(256)');
    await runner.query('UPDATE customer_account SET login=COALESCE(email,phone)');
    await runner.query('ALTER TABLE customer_account ALTER COLUMN login SET NOT NULL');
    await runner.query('CREATE UNIQUE INDEX customer_account_login_uindex ON customer_account(login)');
    await runner.query('ALTER TABLE customer_account DROP COLUMN email, DROP COLUMN phone');
  }

  async down(): Promise<void> {
    throw new Error('Customer login cannot be split automatically into email and phone without choosing credentials');
  }
}
