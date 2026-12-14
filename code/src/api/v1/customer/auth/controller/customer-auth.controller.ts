import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import { SessionService } from '../../../session/service/session.service';

import { CustomerOtpAuthService } from '../service/customer-otp-auth.service';
import { CustomerRequestCodeDto } from './dto/customer-request-code.dto';
import { CustomerVerifyCodeDto } from './dto/customer-verify-code.dto';
import { CustomerSetPasswordDto } from './dto/customer-set-password.dto';
import { CustomerAuthContextDto } from './dto/customer-auth-context.dto';

import { CustomerAuthService } from '../service/customer-auth.service';
import { CustomerLoginDto } from './dto/customer-login.dto';

@Controller()
export class CustomerAuthController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly sessions: SessionService,
    private readonly otp: CustomerOtpAuthService,
  ) {}

  @MessagePattern({ cmd: 'identity.customer.auth.signIn' })
  async signIn(@Payload() input: CustomerLoginDto) {
    if (input.gateway !== 'client_gw') {
      throw new RpcException({ statusCode: 401, code: 'invalid_credentials', message: 'Unauthorized' });
    }
    const account = await this.auth.verifyCredentials(input.login, input.password);
    return this.sessions.create({
      userUuid: account.uuid,
      sessionSecret: input.sessionSecret,
      device: input.device,
      fingerprint: input.fingerprint,
      clientType: input.clientType,
      gateway: 'client_gw',
      authMethod: 'password',
      assuranceLevel: 'medium',
    });
  }
  @MessagePattern({ cmd: 'identity.customer.auth.requestCode' })
  requestCode(@Payload() input: CustomerRequestCodeDto) {
    return this.otp.requestCode(input);
  }

  @MessagePattern({ cmd: 'identity.customer.auth.verifyCode' })
  async verifyCode(@Payload() input: CustomerVerifyCodeDto) {
    const result = await this.otp.verifyCode(input);
    if (result.step === 'set_password') return result;
    return { step: 'authenticated', session: await this.issue(result.accountUuid, input, 'otp') };
  }

  @MessagePattern({ cmd: 'identity.customer.auth.setPassword' })
  async setPassword(@Payload() input: CustomerSetPasswordDto) {
    return this.issue(await this.otp.setPassword(input), input, 'otp');
  }

  private issue(userUuid: string, input: CustomerAuthContextDto, authMethod: string) {
    return this.sessions.create({
      userUuid,
      sessionSecret: input.sessionSecret,
      device: input.device,
      fingerprint: input.fingerprint,
      clientType: input.clientType,
      gateway: 'client_gw',
      authMethod,
      assuranceLevel: 'medium',
    });
  }
}
