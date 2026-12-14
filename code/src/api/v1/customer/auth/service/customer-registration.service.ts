import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { EntityManager } from 'typeorm';
import { AccountStatus, AccountEvent } from '../../../account/account-status';
import { AccountStateMachine } from '../../../account/account-state-machine';
import { CustomerAccountModel } from '../../account/customer-account.model';
import { CustomerRegistrationRepository } from '../repository/customer-registration.repository';

@Injectable()
export class CustomerRegistrationService {
  private readonly machine = new AccountStateMachine();

  constructor(private readonly accounts: CustomerRegistrationRepository) {}

  async confirm(login: string, manager: EntityManager): Promise<CustomerAccountModel> {
    const { account, created } = await this.accounts.findOrCreate(login, manager);
    if (account.status === AccountStatus.BLOCKED) {
      throw new RpcException({ statusCode: 403, code: 'account_blocked', message: 'Account is blocked' });
    }
    if (account.status === AccountStatus.PENDING_CONFIRMATION) {
      account.status = this.machine.transition(account.status, AccountEvent.CONFIRM_CONTACT);
      await this.accounts.save(account, created, manager);
    }
    return account;
  }

  async setPassword(uuid: string, passwordHash: string, manager: EntityManager): Promise<void> {
    const account = await this.accounts.getForUpdate(uuid, manager);
    if (account.status !== AccountStatus.PENDING_PASSWORD) {
      throw new RpcException({
        statusCode: 409,
        code: 'password_already_set',
        message: 'Password setup is no longer available',
      });
    }
    account.status = this.machine.transition(account.status, AccountEvent.SET_PASSWORD);
    account.passwordHash = passwordHash;
    await this.accounts.save(account, false, manager);
  }
}
