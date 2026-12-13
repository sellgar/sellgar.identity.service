import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';

import { AuthLoginDto } from './dto/auth-login.dto';

import { StaffAuthService } from '../service/staff-auth.service';
import { SessionService } from '../../../session/service/session.service';

@Controller()
export class StaffAuthController {
  constructor(
    private readonly authService: StaffAuthService,
    private readonly sessionService: SessionService,
  ) {}

  @MessagePattern({ cmd: 'identity.auth.signIn' })
  async signIn(@Payload() dto: AuthLoginDto) {
    if (dto.gateway !== 'admin_gw') {
      throw new RpcException({ statusCode: 401, code: 'invalid_credentials', message: 'Unauthorized' });
    }

    const user = await this.authService.verifyCredentials(dto.login, dto.password);

    return await this.sessionService.create({
      userUuid: user.uuid,
      sessionSecret: dto.sessionSecret,
      device: dto.device,
      fingerprint: dto.fingerprint,
      clientType: dto.clientType,
      gateway: dto.gateway,
      authMethod: 'password',
      assuranceLevel: 'medium',
    });
  }
}
