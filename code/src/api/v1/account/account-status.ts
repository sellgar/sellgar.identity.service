export enum AccountStatus {
  PENDING_CONFIRMATION = 'pending_confirmation',
  PENDING_PASSWORD = 'pending_password',
  ACTIVE = 'active',
  BLOCKED = 'blocked',
}

export enum AccountEvent {
  CONFIRM_CONTACT = 'confirm_contact',
  SET_PASSWORD = 'set_password',
  BLOCK = 'block',
  UNBLOCK = 'unblock',
}
