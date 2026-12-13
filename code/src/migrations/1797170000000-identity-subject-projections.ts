import { MigrationInterface, QueryRunner } from 'typeorm';

export class IdentitySubjectProjections1797170000000 implements MigrationInterface {
  name = 'IdentitySubjectProjections1797170000000';

  async up(runner: QueryRunner): Promise<void> {
    for (const table of ['staff_account', 'customer_account', 'customer_session']) {
      await runner.query(`ALTER TABLE ${table} ADD COLUMN version bigint NOT NULL DEFAULT 1 CHECK(version>0)`);
    }
    await runner.query(`CREATE TABLE outbox_event (
      uuid uuid PRIMARY KEY, aggregate_type text NOT NULL, aggregate_uuid uuid NOT NULL,
      aggregate_version bigint NOT NULL, event_type text NOT NULL, schema_version integer NOT NULL DEFAULT 1,
      payload jsonb NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(),
      status text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz DEFAULT now(),processing_started_at timestamptz,
      published_at timestamptz,last_error text
    )`);
    await runner.query(`CREATE INDEX outbox_pending_idx ON outbox_event(status,next_attempt_at)`);
    await runner.query(`CREATE UNIQUE INDEX outbox_aggregate_version_uq
      ON outbox_event(aggregate_type,aggregate_uuid,aggregate_version)`);
    await runner.query(`INSERT INTO outbox_event(uuid,aggregate_type,aggregate_uuid,aggregate_version,event_type,schema_version,
      payload,occurred_at,status,attempts,next_attempt_at,published_at)
      SELECT uuid,'owner',owner_uuid,1,'identity.owner.closed.v1',1,
      jsonb_build_object('ownerUuid',owner_uuid,'reason',reason),occurred_at,
      CASE WHEN published_at IS NULL THEN 'pending' ELSE 'published' END,
      CASE WHEN published_at IS NULL THEN 0 ELSE attempts END,next_attempt_at,published_at FROM session_owner_outbox`);
    await runner.query('DROP TABLE session_owner_outbox');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DO $$ BEGIN
      IF EXISTS(SELECT 1 FROM outbox_event WHERE aggregate_type<>'owner' AND status<>'published') THEN
        RAISE EXCEPTION 'Publish identity subject events before downgrade';
      END IF;
    END $$`);
    await runner.query(`CREATE TABLE session_owner_outbox (
      uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_uuid uuid NOT NULL UNIQUE,reason varchar(128) NOT NULL,
      occurred_at timestamptz NOT NULL DEFAULT now(),published_at timestamptz,locked_until timestamptz,
      next_attempt_at timestamptz NOT NULL DEFAULT now(),attempts integer NOT NULL DEFAULT 0
    )`);
    await runner.query(`INSERT INTO session_owner_outbox(uuid,owner_uuid,reason,occurred_at,published_at,next_attempt_at,attempts)
      SELECT uuid,aggregate_uuid,payload->>'reason',occurred_at,published_at,COALESCE(next_attempt_at,now()),attempts
      FROM outbox_event WHERE aggregate_type='owner' AND event_type='identity.owner.closed.v1'`);
    await runner.query(
      `CREATE INDEX session_owner_outbox_pending_idx ON session_owner_outbox(next_attempt_at) WHERE published_at IS NULL`,
    );
    await runner.query('DROP TABLE outbox_event');
    for (const table of ['staff_account', 'customer_account', 'customer_session']) {
      await runner.query(`ALTER TABLE ${table} DROP COLUMN version`);
    }
  }
}
