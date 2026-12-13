import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { OutboxWriter } from '@sellgar/outbox';
import { DataSource, EntityManager } from 'typeorm';

import { SubjectQueryDto, GetSubjectDto } from './subject-query.dto';

export type IdentityRealm = 'staff' | 'customer';

// Each snapshot retains the source account and optional profile identities. Credentials stay in Identity.
const SUBJECTS_SQL = `
  SELECT 'staff'::text realm,a.uuid,a.version,
    jsonb_build_object('status',a.status,'profile',
      CASE WHEN p.uuid IS NULL THEN NULL ELSE jsonb_build_object('uuid',p.uuid,'accountUuid',p.account_uuid,
        'name',p.name,'surname',p.surname,'patronymic',p.patronymic) END) payload
    FROM staff_account a LEFT JOIN staff_profile p ON p.account_uuid=a.uuid
  UNION ALL
  SELECT 'customer'::text,a.uuid,a.version,
    jsonb_build_object('status',a.status,'profile',
      CASE WHEN p.uuid IS NULL THEN NULL ELSE jsonb_build_object('uuid',p.uuid,'accountUuid',p.account_uuid,
        'name',p.name,'surname',p.surname,'patronymic',p.patronymic) END)
    FROM customer_account a LEFT JOIN customer_profile p ON p.account_uuid=a.uuid`;

type SubjectRow = {
  realm: IdentityRealm;
  uuid: string;
  version: string;
  payload: Record<string, unknown>;
};

@Injectable()
export class SubjectRepository {
  constructor(
    @InjectDataSource() private readonly source: DataSource,
    private readonly outbox: OutboxWriter,
  ) {}

  async snapshots(query: SubjectQueryDto) {
    const rows: SubjectRow[] = await this.source.query(
      `SELECT * FROM (${SUBJECTS_SQL}) subject
      WHERE realm=ANY($1::text[]) AND ($2::text IS NULL OR (realm,uuid)>($2::text,$3::uuid))
      ORDER BY realm,uuid LIMIT 101`,
      [query.realms, query.after?.realm ?? null, query.after?.uuid ?? null],
    );
    const items = rows.slice(0, 100),
      last = items[items.length - 1];
    return {
      items: items.map((row) => this.payload(row)),
      next: rows.length > 100 ? { realm: last.realm, uuid: last.uuid } : null,
    };
  }

  snapshot(query: GetSubjectDto) {
    return this.get(this.source.manager, query.realm as IdentityRealm, query.uuid);
  }

  async get(manager: EntityManager, realm: IdentityRealm, uuid: string) {
    const [row]: SubjectRow[] = await manager.query(
      `SELECT * FROM (${SUBJECTS_SQL}) subject WHERE realm=$1 AND uuid=$2`,
      [realm, uuid],
    );
    if (!row) throw new Error('Identity subject not found');
    return this.payload(row);
  }

  private payload(row: SubjectRow): Record<string, unknown> & { uuid: string; realm: IdentityRealm; version: string } {
    return {
      ...row.payload,
      uuid: row.uuid,
      realm: row.realm,
      version: row.version,
    };
  }

  async created(manager: EntityManager, realm: IdentityRealm, uuid: string): Promise<void> {
    await this.publish(manager, realm, uuid);
  }

  /** Call with the transaction that changed the account/profile. */
  async changed(manager: EntityManager, realm: IdentityRealm, uuid: string): Promise<void> {
    this.requireTransaction(manager);
    const table = { staff: 'staff_account', customer: 'customer_account' }[realm];
    await manager.query(`UPDATE ${table} SET version=version+1,updated_at=now() WHERE uuid=$1`, [uuid]);
    await this.publish(manager, realm, uuid);
  }

  private async publish(manager: EntityManager, realm: IdentityRealm, uuid: string): Promise<void> {
    this.requireTransaction(manager);
    const payload = await this.get(manager, realm, uuid);
    await this.outbox.add(manager, {
      eventType: `identity.${realm}.updated.v1`,
      aggregateType: realm,
      aggregateId: uuid,
      aggregateVersion: payload.version,
      schemaVersion: 3,
      payload,
    });
  }

  async ownerClosed(manager: EntityManager, uuid: string, reason: string): Promise<void> {
    this.requireTransaction(manager);
    const [existing] = await manager.query(
      `SELECT 1 FROM outbox_event
      WHERE aggregate_type='owner' AND aggregate_uuid=$1 AND aggregate_version=1`,
      [uuid],
    );
    if (existing) return;
    await this.outbox.add(manager, {
      eventType: 'identity.owner.closed.v1',
      aggregateType: 'owner',
      aggregateId: uuid,
      aggregateVersion: 1,
      payload: { ownerUuid: uuid, reason },
    });
  }

  private requireTransaction(manager: EntityManager): void {
    if (!manager.queryRunner?.isTransactionActive) throw new Error('Identity event requires the source transaction');
  }
}
