import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { AccountStatus } from '../../../account/account-status';
import { PasswordService } from '../../../account/password/password.service';
import { CustomerAuthContextDto } from '../controller/dto/customer-auth-context.dto';
import { CustomerRequestCodeDto } from '../controller/dto/customer-request-code.dto';
import { CustomerVerifyCodeDto } from '../controller/dto/customer-verify-code.dto';
import { CustomerSetPasswordDto } from '../controller/dto/customer-set-password.dto';
import { OtpGateway } from '../gateway/otp.gateway';
import { CustomerAuthAttemptRepository } from '../repository/customer-auth-attempt.repository';
import { CustomerRegistrationService } from './customer-registration.service';

@Injectable()
export class CustomerOtpAuthService {
  constructor(
    private readonly otp: OtpGateway,
    private readonly attempts: CustomerAuthAttemptRepository,
    private readonly registration: CustomerRegistrationService,
    private readonly passwords: PasswordService,
  ) {}

  async requestCode(input: CustomerRequestCodeDto) {
    const contextHash = this.contextHash(input);
    const login = input.login.trim().toLowerCase();
    const result = await this.otp.issue(login);
    if (result.status === 'rate_limited') {
      throw new RpcException({
        statusCode: 429,
        code: 'rate_limited',
        retryAt: result.retryAt,
        message: 'Try again later',
      });
    }
    await this.attempts.create({
      requestId: result.requestId,
      login,
      contextHash,
      status: 'pending_code',
      accountUuid: null,
      expiresAt: new Date(result.expiresAt),
    });
    return { requestId: result.requestId, expiresAt: result.expiresAt, retryAt: result.retryAt };
  }

  async verifyCode(input: CustomerVerifyCodeDto) {
    return this.attempts.withPending(
      input.requestId,
      this.contextHash(input),
      'pending_code',
      async (attempt, manager, now) => {
        const status = await this.otp.verify(input.requestId, input.code);
        if (status !== 'verified') {
          throw new RpcException({
            statusCode: status === 'rate_limited' ? 429 : status === 'invalid_code' ? 400 : 410,
            code: status,
            message: 'OTP verification failed',
          });
        }
        const account = await this.registration.confirm(attempt.login, manager);
        attempt.accountUuid = account.uuid;
        if (account.status === AccountStatus.ACTIVE) {
          attempt.status = 'completed';
          return { step: 'authenticated' as const, accountUuid: account.uuid };
        }
        attempt.status = 'pending_password';
        attempt.expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
        return {
          step: 'set_password' as const,
          requestId: attempt.requestId,
          expiresAt: attempt.expiresAt.toISOString(),
        };
      },
    );
  }

  async setPassword(input: CustomerSetPasswordDto): Promise<string> {
    return this.attempts.withPending(
      input.requestId,
      this.contextHash(input),
      'pending_password',
      async (attempt, manager) => {
        await this.registration.setPassword(attempt.accountUuid!, await this.passwords.hash(input.password), manager);
        attempt.status = 'completed';
        return attempt.accountUuid!;
      },
    );
  }

  private contextHash(input: CustomerAuthContextDto): string {
    if (input.gateway !== 'client_gw') throw new RpcException({ statusCode: 401, message: 'Unauthorized' });
    return createHash('sha256')
      .update(JSON.stringify([input.gateway, input.clientType, input.device, input.fingerprint]))
      .digest('hex');
  }
}
