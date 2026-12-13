import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';

import { AccountStatus } from '../../../account/account-status';
import { PasswordService } from '../../../account/password/password.service';
import { CustomerAuthRepository } from '../repository/customer-auth.repository';

@Injectable()
export class CustomerAuthService {
  constructor(
    private readonly accounts: CustomerAuthRepository,
    private readonly passwords: PasswordService,
  ) {}

  async verifyCredentials(login: string, password: string): Promise<{ uuid: string }> {
    const account = await this.accounts.findByLogin(login);
    const verified = await this.passwords.verify(password, account?.passwordHash ?? null);

    if (!account || account.status !== AccountStatus.ACTIVE || !verified) {
      throw new RpcException({ statusCode: 401, code: 'invalid_credentials', message: 'Unauthorized' });
    }

    return { uuid: account.uuid };
  }
}
