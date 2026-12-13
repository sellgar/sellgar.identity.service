import { validateOrReject } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { SubjectRepository } from '../../../../integration/subjects/subject.repository';

import { FindSessionDto } from './dto/find-session.dto';
import { SessionHasDto } from './dto/session-has.dto';
import { SessionCreateDto } from './dto/session-create.dto';
import { SessionRemoveDto } from './dto/session-remove.dto';

import { sessionRealm } from '../session-realm';
import { AccountStatus } from '../../account/account-status';
import { SessionEntity } from '../session.entity';

const SESSION_SELECT = [
  'session.uuid',
  'session.accountUuid',
  'session.ownerUuid',
  'session.device',
  'session.fingerprintHash',
  'session.secretHash',
  'session.previousSecretHash',
  'session.previousSecretAcceptedUntil',
  'session.clientType',
  'session.gateway',
  'session.authMethod',
  'session.assuranceLevel',
  'session.status',
  'session.isRevoked',
  'session.renewRequiredAt',
  'session.expiresAt',
  'session.revokedAt',
  'session.revokeReason',
  'session.createdAt',
  'session.updatedAt',
];

@Injectable()
export class SessionRepository {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subjects: SubjectRepository,
  ) {}

  async find(dto: FindSessionDto): Promise<SessionEntity | null> {
    const result = await this.dataSource
      .createQueryBuilder()
      .select(SESSION_SELECT)
      .from(sessionRealm(dto.gateway).model, 'session')
      .where('session.account_uuid = :accountUuid', { accountUuid: dto.accountUuid })
      .andWhere('session.clientType = :clientType AND session.gateway = :gateway', {
        clientType: dto.clientType,
        gateway: dto.gateway,
      })
      .andWhere('session.fingerprint_hash = :fingerprintHash', { fingerprintHash: dto.fingerprintHash })
      .andWhere('session.status = :status', { status: 'active' })
      .andWhere('session.is_revoked = :isRevoked', { isRevoked: false })
      .leftJoin(sessionRealm(dto.gateway).account, 'account', 'account.uuid = session.account_uuid')
      .andWhere('(session.account_uuid IS NULL OR account.status = :accountStatus)', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .getOne();

    if (!result) {
      return null;
    }

    const resultInstance = plainToInstance(SessionEntity, result);

    await validateOrReject(resultInstance);

    return resultInstance;
  }

  async get(dto: SessionHasDto): Promise<SessionEntity | null> {
    const builder = this.dataSource
      .createQueryBuilder()
      .select(SESSION_SELECT)
      .from(sessionRealm(dto.gateway).model, 'session')
      .where('1 = 1');

    if (!this.hasGetSelector(dto)) {
      return null;
    }

    if (dto.uuid) {
      builder.andWhere('session.uuid = :uuid', { uuid: dto.uuid });
    }
    if (dto.secretHash) {
      builder.andWhere('session.secretHash = :secretHash', { secretHash: dto.secretHash });
    }
    if (dto.accountUuid) {
      builder.andWhere('session.accountUuid = :accountUuid', { accountUuid: dto.accountUuid });
    }
    if (dto.device) {
      builder.andWhere('session.device = :device', { device: dto.device });
    }
    if (dto.fingerprintHash) {
      builder.andWhere('session.fingerprintHash = :fingerprintHash', { fingerprintHash: dto.fingerprintHash });
    }
    if (dto.clientType) {
      builder.andWhere('session.clientType = :clientType', { clientType: dto.clientType });
    }
    if (dto.gateway) {
      builder.andWhere('session.gateway = :gateway', { gateway: dto.gateway });
    }

    this.requireActiveAccount(builder, dto.gateway);
    const result = await builder.getOne();

    if (!result) {
      return null;
    }

    const resultInstance = plainToInstance(SessionEntity, result);

    await validateOrReject(resultInstance);

    return resultInstance;
  }

  async getByPreviousSecret(dto: SessionHasDto, now: Date): Promise<SessionEntity | null> {
    if (!dto.secretHash || !dto.fingerprintHash || !dto.clientType || !dto.gateway) {
      return null;
    }

    const result = await this.dataSource
      .createQueryBuilder()
      .select(SESSION_SELECT)
      .from(sessionRealm(dto.gateway).model, 'session')
      .where('session.previousSecretHash = :secretHash', { secretHash: dto.secretHash })
      .andWhere('session.previousSecretAcceptedUntil >= :now', { now })
      .andWhere('session.fingerprintHash = :fingerprintHash', { fingerprintHash: dto.fingerprintHash })
      .andWhere('session.clientType = :clientType', { clientType: dto.clientType })
      .andWhere('session.gateway = :gateway', { gateway: dto.gateway })
      .andWhere('session.status = :status', { status: 'active' })
      .andWhere('session.isRevoked = :isRevoked', { isRevoked: false })
      .leftJoin(sessionRealm(dto.gateway).account, 'account', 'account.uuid = session.account_uuid')
      .andWhere('(session.account_uuid IS NULL OR account.status = :accountStatus)', {
        accountStatus: AccountStatus.ACTIVE,
      })
      .getOne();

    if (!result) {
      return null;
    }

    const resultInstance = plainToInstance(SessionEntity, result);

    await validateOrReject(resultInstance);

    return resultInstance;
  }

  async create(dto: SessionCreateDto): Promise<SessionEntity> {
    const runner = this.dataSource.createQueryRunner();

    await runner.connect();
    await runner.startTransaction();

    try {
      if (!dto.accountUuid && dto.gateway !== 'client_gw') throw new Error('Staff session requires an account');
      if (dto.accountUuid) {
        const [account] = await runner.manager.query(
          `SELECT status FROM ${sessionRealm(dto.gateway).accountTable} WHERE uuid=$1 FOR SHARE`,
          [dto.accountUuid],
        );
        if (!account || account.status !== AccountStatus.ACTIVE)
          throw new RpcException({ statusCode: 401, code: 'account_not_active', message: 'Account is not active' });
        await runner.manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
          JSON.stringify([dto.accountUuid, dto.fingerprintHash, dto.clientType, dto.gateway]),
        ]);
        await runner.manager.query(
          `UPDATE ${sessionRealm(dto.gateway).table} SET status='revoked', is_revoked=true, revoked_at=now(), updated_at=now(), revoke_reason='replaced'
           WHERE account_uuid=$1 AND fingerprint_hash=$2 AND client_type=$3 AND gateway=$4 AND status='active'`,
          [dto.accountUuid, dto.fingerprintHash, dto.clientType, dto.gateway],
        );
      }
      if (dto.accountUuid && dto.replacedSessionSecretHash) {
        const closed = await runner.manager.query(
          `UPDATE ${sessionRealm(dto.gateway).table} SET status='revoked', is_revoked=true, revoked_at=now(), updated_at=now(), revoke_reason='signed_in'
           WHERE account_uuid IS NULL AND fingerprint_hash=$2 AND client_type=$3 AND gateway=$4
             AND status='active' AND NOT is_revoked
             AND (secret_hash=$1 OR (previous_secret_hash=$1 AND previous_secret_accepted_until >= now()))
           RETURNING owner_uuid`,
          [dto.replacedSessionSecretHash, dto.fingerprintHash, dto.clientType, dto.gateway],
        );
        await this.recordClosedOwners(runner.manager, closed[0], 'signed_in');
      }

      const insertedSession = await runner.manager
        .createQueryBuilder()
        .insert()
        .into(sessionRealm(dto.gateway).model)
        .values({
          accountUuid: dto.accountUuid,
          ownerUuid: dto.ownerUuid,
          device: dto.device,
          fingerprintHash: dto.fingerprintHash,
          secretHash: dto.secretHash,
          clientType: dto.clientType,
          gateway: dto.gateway,
          authMethod: dto.authMethod,
          assuranceLevel: dto.assuranceLevel,
          status: 'active',
          isRevoked: false,
          renewRequiredAt: dto.renewRequiredAt,
          expiresAt: dto.expiresAt,
        })
        .execute();

      const result = await runner.manager
        .createQueryBuilder(sessionRealm(dto.gateway).model, 'session')
        .select(SESSION_SELECT)
        .where('session.uuid = :uuid', { uuid: insertedSession.identifiers[0].uuid })
        .getOneOrFail();

      await runner.commitTransaction();

      const resultInstance = plainToInstance(SessionEntity, result);

      await validateOrReject(resultInstance);

      return resultInstance;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  async renew(
    uuid: string,
    currentSecretHash: string,
    fingerprintHash: string,
    renewRequiredAt: Date,
    expiresAt: Date,
    secretHash: string,
    previousSecretAcceptedUntil: Date,
    gateway: string,
  ): Promise<SessionEntity | null> {
    const runner = this.dataSource.createQueryRunner();

    await runner.connect();
    await runner.startTransaction();

    try {
      const realm = sessionRealm(gateway);
      const [updated] = await runner.manager.query(
        `UPDATE ${realm.table} AS session SET
          renew_required_at=$4, expires_at=$5, secret_hash=$6,
          previous_secret_hash=$2, previous_secret_accepted_until=$7, updated_at=now()
         WHERE session.uuid=$1 AND session.secret_hash=$2 AND session.fingerprint_hash=$3
           AND session.gateway=$8 AND session.status='active' AND NOT session.is_revoked
           AND session.expires_at > CURRENT_TIMESTAMP
           AND (session.account_uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${realm.accountTable} AS account
             WHERE account.uuid=session.account_uuid AND account.status='active'
           )) RETURNING session.uuid`,
        [
          uuid,
          currentSecretHash,
          fingerprintHash,
          renewRequiredAt,
          expiresAt,
          secretHash,
          previousSecretAcceptedUntil,
          gateway,
        ],
      );

      if (updated.length === 0) {
        await runner.rollbackTransaction();
        return null;
      }

      const result = await runner.manager
        .createQueryBuilder(sessionRealm(gateway).model, 'session')
        .select(SESSION_SELECT)
        .where('session.uuid = :uuid', { uuid })
        .getOneOrFail();

      await runner.commitTransaction();

      const resultInstance = plainToInstance(SessionEntity, result);

      await validateOrReject(resultInstance);

      return resultInstance;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  async remove(dto: SessionRemoveDto): Promise<SessionEntity | null> {
    const runner = this.dataSource.createQueryRunner();

    await runner.connect();
    await runner.startTransaction();

    try {
      const builder = runner.manager
        .createQueryBuilder()
        .update(sessionRealm(dto.gateway).model)
        .set({
          status: 'revoked',
          isRevoked: true,
          revokedAt: new Date(),
          revokeReason: dto.revokeReason ?? 'manual',
        });

      if (dto.uuid) {
        builder.where('uuid = :uuid', { uuid: dto.uuid });
      } else if (dto.secretHash) {
        builder.where('secret_hash = :secretHash', { secretHash: dto.secretHash });
      } else if (dto.accountUuid && dto.fingerprintHash) {
        builder
          .where('account_uuid = :accountUuid', { accountUuid: dto.accountUuid })
          .andWhere('fingerprint_hash = :fingerprintHash', {
            fingerprintHash: dto.fingerprintHash,
          });
      } else {
        throw new Error('Session revoke selector is required');
      }

      if (dto.clientType) {
        builder.andWhere('client_type = :clientType', { clientType: dto.clientType });
      }
      if (dto.gateway) {
        builder.andWhere('gateway = :gateway', { gateway: dto.gateway });
      }
      if (dto.fingerprintHash) {
        builder.andWhere('fingerprint_hash = :fingerprintHash', { fingerprintHash: dto.fingerprintHash });
      }

      const revoked = await builder
        .andWhere("status = 'active' AND NOT is_revoked")
        .returning(['ownerUuid', 'accountUuid'])
        .execute();
      await this.recordClosedOwners(
        runner.manager,
        revoked.raw.filter((row: { account_uuid: string | null }) => row.account_uuid === null),
        dto.revokeReason ?? 'manual',
      );

      const resultBuilder = runner.manager
        .createQueryBuilder(sessionRealm(dto.gateway).model, 'session')
        .select(SESSION_SELECT);

      if (dto.uuid) {
        resultBuilder.where('session.uuid = :uuid', { uuid: dto.uuid });
      } else if (dto.secretHash) {
        resultBuilder.where('session.secretHash = :secretHash', { secretHash: dto.secretHash });
      } else {
        resultBuilder
          .where('session.account_uuid = :accountUuid', { accountUuid: dto.accountUuid })
          .andWhere('session.fingerprintHash = :fingerprintHash', { fingerprintHash: dto.fingerprintHash });
      }

      if (dto.clientType) {
        resultBuilder.andWhere('session.clientType = :clientType', { clientType: dto.clientType });
      }
      if (dto.gateway) {
        resultBuilder.andWhere('session.gateway = :gateway', { gateway: dto.gateway });
      }
      if (dto.fingerprintHash) {
        resultBuilder.andWhere('session.fingerprintHash = :fingerprintHash', { fingerprintHash: dto.fingerprintHash });
      }

      const session = await resultBuilder.getOne();

      await runner.commitTransaction();

      if (!session) {
        return null;
      }

      const resultInstance = plainToInstance(SessionEntity, session);

      await validateOrReject(resultInstance);

      return resultInstance;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  async expire(uuid: string, gateway: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const [closed] = await manager.query(
        `UPDATE ${sessionRealm(gateway).table} SET status='expired', is_revoked=true, revoked_at=now(), updated_at=now(), revoke_reason='expired'
         WHERE uuid=$1 AND status='active' AND expires_at <= now() RETURNING owner_uuid,account_uuid`,
        [uuid],
      );
      await this.recordClosedOwners(
        manager,
        closed.filter((row: { account_uuid: string | null }) => row.account_uuid === null),
        'expired',
      );
    });
  }

  async expireGuests(): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const [closed] = await manager.query(
        `WITH expired AS (
           SELECT uuid FROM customer_session WHERE account_uuid IS NULL AND status='active' AND expires_at <= now()
           ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
         ) UPDATE customer_session SET status='expired',is_revoked=true,revoked_at=now(),updated_at=now(),revoke_reason='expired'
           WHERE uuid IN (SELECT uuid FROM expired) RETURNING owner_uuid`,
      );
      await this.recordClosedOwners(manager, closed, 'expired');
    });
  }

  private async recordClosedOwners(
    manager: EntityManager,
    owners: { owner_uuid: string }[],
    reason: string,
  ): Promise<void> {
    for (const owner of owners) {
      await this.subjects.ownerClosed(manager, owner.owner_uuid, reason);
    }
  }

  private requireActiveAccount(builder: ReturnType<DataSource['createQueryBuilder']>, gateway: string): void {
    builder
      .leftJoin(sessionRealm(gateway).account, 'account', 'account.uuid = session.account_uuid')
      .andWhere('(session.account_uuid IS NULL OR account.status = :accountStatus)', {
        accountStatus: AccountStatus.ACTIVE,
      });
  }

  private hasGetSelector(dto: SessionHasDto): boolean {
    return Boolean(dto.uuid || dto.secretHash || dto.accountUuid || dto.device || dto.fingerprintHash);
  }
}
