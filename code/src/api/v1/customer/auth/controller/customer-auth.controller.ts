import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import { SessionService } from '../../../session/service/session.service';

import { CustomerAuthService } from '../service/customer-auth.service';
import { CustomerLoginDto } from './dto/customer-login.dto';

@Controller()
export class CustomerAuthController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly sessions: SessionService,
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
}
