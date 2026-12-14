import { BadGatewayException, GatewayTimeoutException, Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { isISO8601 } from 'class-validator';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';

export const OTP_COMMAND_SERVICE = 'OTP_COMMAND_SERVICE';

export type OtpIssueResult =
  | { status: 'issued'; requestId: string; expiresAt: string; retryAt: string }
  | { status: 'rate_limited'; retryAt: string };

export type OtpVerifyStatus =
  'verified' | 'invalid_code' | 'expired' | 'attempts_exceeded' | 'already_used' | 'not_found' | 'rate_limited';

@Injectable()
export class OtpGateway {
  constructor(@Inject(OTP_COMMAND_SERVICE) private readonly client: ClientProxy) {}

  async issue(recipient: string): Promise<OtpIssueResult> {
    const result = await this.request('otp.issue', { channel: 'email', recipient });
    if (result.status === 'rate_limited' && typeof result.retryAt === 'string' && isISO8601(result.retryAt))
      return { status: 'rate_limited', retryAt: result.retryAt };
    if (
      result.status === 'issued' &&
      typeof result.requestId === 'string' &&
      /^[A-Za-z0-9_-]{43}$/.test(result.requestId) &&
      typeof result.expiresAt === 'string' &&
      isISO8601(result.expiresAt) &&
      typeof result.retryAt === 'string' &&
      isISO8601(result.retryAt)
    )
      return { status: 'issued', requestId: result.requestId, expiresAt: result.expiresAt, retryAt: result.retryAt };
    throw new BadGatewayException('Invalid OTP issue response');
  }

  async verify(requestId: string, code: string): Promise<OtpVerifyStatus> {
    const result = await this.request('otp.verify', { requestId, code });
    if (
      ['verified', 'invalid_code', 'expired', 'attempts_exceeded', 'already_used', 'not_found', 'rate_limited'].some(
        (status) => status === result.status,
      )
    )
      return result.status as OtpVerifyStatus;
    throw new BadGatewayException('Invalid OTP verification response');
  }

  private async request(command: string, input: object): Promise<Record<string, unknown>> {
    try {
      const result: unknown = await firstValueFrom(this.client.send({ cmd: command }, input).pipe(timeout(5000)));
      if (!result || typeof result !== 'object' || Array.isArray(result))
        throw new BadGatewayException('Invalid OTP response');
      return result as Record<string, unknown>;
    } catch (error) {
      if (error instanceof TimeoutError) throw new GatewayTimeoutException('OTP service did not respond');
      throw error;
    }
  }
}
