import * as crypto from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RpcException } from '@nestjs/microservices';

import { IssueGuestSessionDto } from '../controller/dto/issue-guest-session.dto';

import { FindSessionDto } from './dto/find-session.dto';
import { SessionCreateDto } from './dto/session-create.dto';
import { RemoveSessionDto } from './dto/remove-session.dto';
import { VerifySessionDto } from './dto/verify-session.dto';
import { RenewSessionDto } from './dto/renew-session.dto';

import { SessionRepository } from '../repository/repository.repository';
import { SessionEntity } from '../session.entity';

type SessionIssueResult = {
  uuid: string;
  userId: string | null;
  sessionSecret: string;
  ownerUuid: string;
  expiresAt: string;
};

type SessionVerifyResult = {
  data: {
    status: 'active' | 'renew_required' | 'invalid' | 'revoked' | 'expired';
    sessionId?: string;
    userId?: string | null;
    ownerUuid?: string;
    expiresAt?: string;
  };
  meta: Record<string, never>;
};

type SessionRenewResult = {
  uuid: string;
  userId: string | null;
  sessionSecret: string;
  ownerUuid: string;
  expiresAt: string;
};

@Injectable()
export class SessionService {
  constructor(
    private readonly sessionRepository: SessionRepository,
    private readonly config: ConfigService,
  ) {}

  async find(dto: FindSessionDto) {
    return await this.sessionRepository.find({
      accountUuid: dto.userUuid,
      gateway: dto.gateway,
      clientType: dto.clientType,
      fingerprintHash: this.hashFingerprint(dto.fingerprint),
    });
  }

  async create(dto: SessionCreateDto): Promise<SessionIssueResult> {
    const fingerprintHash = this.hashFingerprint(dto.fingerprint);
    const sessionSecret = this.generateSessionSecret();
    const now = new Date();
    const { sessionSecret: previousSecret, userUuid, ...sessionInput } = dto;
    const newSession = await this.sessionRepository.create({
      ...sessionInput,
      accountUuid: userUuid,
      fingerprintHash,
      ownerUuid: dto.userUuid,
      replacedSessionSecretHash: previousSecret ? this.hashSessionSecret(previousSecret) : undefined,
      secretHash: this.hashSessionSecret(sessionSecret),
      renewRequiredAt: this.addMilliseconds(now, this.getNumberConfig('SESSION_RENEW_REQUIRED_AFTER_MS', 300_000)),
      expiresAt: this.addMilliseconds(now, this.getNumberConfig('SESSION_EXPIRES_AFTER_MS', 86_400_000)),
    });

    return {
      uuid: newSession.uuid,
      userId: newSession.accountUuid,
      sessionSecret,
      ownerUuid: newSession.ownerUuid,
      expiresAt: newSession.expiresAt.toISOString(),
    };
  }

  async issueGuest(_dto: IssueGuestSessionDto): Promise<SessionIssueResult> {
    throw new RpcException({
      statusCode: 401,
      code: 'authentication_required',
      message: 'Customer authentication is required',
    });
  }

  async verify(dto: VerifySessionDto): Promise<SessionVerifyResult> {
    const secretHash = this.hashSessionSecret(dto.sessionSecret);
    const fingerprintHash = this.hashFingerprint(dto.fingerprint);
    const now = new Date();
    const session = await this.sessionRepository.get({
      secretHash,
      fingerprintHash,
      clientType: dto.clientType,
      gateway: dto.gateway,
    });

    if (session) {
      return this.verifyActiveSession(session, now, false);
    }

    const previousSecretSession = await this.sessionRepository.getByPreviousSecret(
      {
        secretHash,
        fingerprintHash,
        clientType: dto.clientType,
        gateway: dto.gateway,
      },
      now,
    );

    if (previousSecretSession) {
      return this.verifyActiveSession(previousSecretSession, now, true);
    }

    return { data: { status: 'invalid' }, meta: {} };
  }

  async renew(dto: RenewSessionDto): Promise<SessionRenewResult | null> {
    const fingerprintHash = this.hashFingerprint(dto.fingerprint);
    const currentSecretHash = this.hashSessionSecret(dto.sessionSecret);
    const session = await this.sessionRepository.get({
      secretHash: currentSecretHash,
      fingerprintHash,
      clientType: dto.clientType,
      gateway: dto.gateway,
    });

    if (!session || !session.accountUuid || session.isRevoked || session.status !== 'active') {
      return null;
    }

    const now = new Date();

    if (now >= session.expiresAt) {
      await this.sessionRepository.expire(session.uuid, session.gateway);

      return null;
    }

    const sessionSecret = this.generateSessionSecret();
    const renewedSession = await this.sessionRepository.renew(
      session.uuid,
      currentSecretHash,
      fingerprintHash,
      this.addMilliseconds(now, this.getNumberConfig('SESSION_RENEW_REQUIRED_AFTER_MS', 300_000)),
      this.addMilliseconds(now, this.sessionLifetime(session.accountUuid)),
      this.hashSessionSecret(sessionSecret),
      this.addMilliseconds(now, this.getNumberConfig('SESSION_RENEW_GRACE_AFTER_MS', 30_000)),
      dto.gateway,
    );

    if (!renewedSession) {
      return null;
    }

    return {
      uuid: renewedSession.uuid,
      userId: renewedSession.accountUuid,
      sessionSecret,
      ownerUuid: renewedSession.ownerUuid,
      expiresAt: renewedSession.expiresAt.toISOString(),
    };
  }

  async remove(dto: RemoveSessionDto) {
    const binding = {
      secretHash: this.hashSessionSecret(dto.sessionSecret),
      fingerprintHash: this.hashFingerprint(dto.fingerprint),
      clientType: dto.clientType,
      gateway: dto.gateway,
    };
    const removed = await this.sessionRepository.remove({
      ...binding,
      revokeReason: 'manual',
    });
    if (removed) return removed;
    const previous = await this.sessionRepository.getByPreviousSecret(binding, new Date());
    if (!previous) return null;
    return this.sessionRepository.remove({
      uuid: previous.uuid,
      fingerprintHash: binding.fingerprintHash,
      clientType: dto.clientType,
      gateway: dto.gateway,
      revokeReason: 'manual',
    });
  }

  async check(sessionUuid: string): Promise<SessionVerifyResult> {
    const session = await this.sessionRepository.get({ uuid: sessionUuid, gateway: 'client_gw' });
    if (!session) return { data: { status: 'invalid' }, meta: {} };
    return this.verifyActiveSession(session, new Date(), true);
  }

  private sessionLifetime(accountUuid: string | null): number {
    return accountUuid === null
      ? this.getNumberConfig('GUEST_SESSION_IDLE_TIMEOUT_MS', 30 * 24 * 60 * 60 * 1000)
      : this.getNumberConfig('SESSION_EXPIRES_AFTER_MS', 86_400_000);
  }

  private generateSessionSecret(): string {
    return crypto.randomBytes(48).toString('base64url');
  }

  private hashSessionSecret(sessionSecret: string): string {
    const secret = this.config.get<string>('SESSION_SECRET_HASH_KEY');

    if (!secret) {
      throw new Error('SESSION_SECRET_HASH_KEY is required');
    }

    return crypto.createHmac('sha256', secret).update(sessionSecret).digest('hex');
  }

  private hashFingerprint(fingerprint: string): string {
    const secret = this.config.get<string>('FINGERPRINT_STORAGE_SECRET');

    if (!secret) {
      throw new Error('FINGERPRINT_STORAGE_SECRET is required');
    }

    return crypto.createHmac('sha256', secret).update(fingerprint).digest('hex');
  }

  private getNumberConfig(key: string, fallback: number): number {
    const value = Number(this.config.get(key));

    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  private addMilliseconds(date: Date, milliseconds: number): Date {
    return new Date(date.getTime() + milliseconds);
  }

  private async verifyActiveSession(
    session: SessionEntity,
    now: Date,
    isPreviousSecret: boolean,
  ): Promise<SessionVerifyResult> {
    if (!session.accountUuid) return { data: { status: 'invalid' }, meta: {} };

    if (session.isRevoked || session.status !== 'active') {
      return { data: { status: this.toVerifyStatus(session.status, session.isRevoked) }, meta: {} };
    }

    if (now >= session.expiresAt) {
      await this.sessionRepository.expire(session.uuid, session.gateway);

      return { data: { status: 'expired' }, meta: {} };
    }

    return {
      data: {
        sessionId: session.uuid,
        status: !isPreviousSecret && now >= session.renewRequiredAt ? 'renew_required' : 'active',
        userId: session.accountUuid,
        ownerUuid: session.ownerUuid,
        expiresAt: session.expiresAt.toISOString(),
      },
      meta: {},
    };
  }

  private toVerifyStatus(status: string, isRevoked: boolean): SessionVerifyResult['data']['status'] {
    if (isRevoked) {
      return 'revoked';
    }

    if (status === 'expired') {
      return 'expired';
    }

    if (status === 'revoked') {
      return 'revoked';
    }

    return 'invalid';
  }
}
