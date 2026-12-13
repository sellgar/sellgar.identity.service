import { ConflictException } from '@nestjs/common';

import { AccountEvent, AccountStatus } from './account-status';

const transitions: Partial<Record<AccountStatus, Partial<Record<AccountEvent, AccountStatus>>>> = {
  [AccountStatus.PENDING_CONFIRMATION]: { [AccountEvent.CONFIRM_CONTACT]: AccountStatus.PENDING_PASSWORD },
  [AccountStatus.PENDING_PASSWORD]: { [AccountEvent.SET_PASSWORD]: AccountStatus.ACTIVE },
  [AccountStatus.ACTIVE]: { [AccountEvent.BLOCK]: AccountStatus.BLOCKED },
  [AccountStatus.BLOCKED]: { [AccountEvent.UNBLOCK]: AccountStatus.ACTIVE },
};

export class AccountStateMachine {
  transition(status: AccountStatus, event: AccountEvent): AccountStatus {
    const next = transitions[status]?.[event];
    if (!next) throw new ConflictException(`Account transition ${status} + ${event} is not allowed`);
    return next;
  }
}
