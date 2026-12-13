import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';

import { SessionModel } from '../../session/session.model';
import { CustomerAccountModel } from '../account/customer-account.model';

@Entity('customer_session')
export class CustomerSessionModel extends SessionModel {
  @Column({ type: 'bigint', default: 1 })
  version: string;

  @Column({ name: 'account_uuid', type: 'uuid', nullable: true })
  accountUuid: string | null;

  @JoinColumn({ name: 'account_uuid' })
  @ManyToOne(() => CustomerAccountModel, { onDelete: 'CASCADE', nullable: true })
  account: CustomerAccountModel | null;
}
