import { AccountEvent, AccountStatus } from './account-status';
import { AccountStateMachine } from './account-state-machine';

const allowed = [
  [AccountStatus.PENDING_CONFIRMATION, AccountEvent.CONFIRM_CONTACT, AccountStatus.PENDING_PASSWORD],
  [AccountStatus.PENDING_PASSWORD, AccountEvent.SET_PASSWORD, AccountStatus.ACTIVE],
  [AccountStatus.ACTIVE, AccountEvent.BLOCK, AccountStatus.BLOCKED],
  [AccountStatus.BLOCKED, AccountEvent.UNBLOCK, AccountStatus.ACTIVE],
];

describe('Account lifecycle shared by staff and customers', () => {
  const machine = new AccountStateMachine();

  it.each(allowed)('%s + %s becomes %s', (status, event, next) => {
    expect(machine.transition(status as AccountStatus, event as AccountEvent)).toBe(next);
  });

  for (const status of Object.values(AccountStatus)) {
    for (const event of Object.values(AccountEvent)) {
      if (allowed.some(([from, action]) => from === status && action === event)) continue;
      it(`rejects ${status} + ${event}`, () => {
        expect(() => machine.transition(status, event)).toThrow();
      });
    }
  }
});
