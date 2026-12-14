import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { CustomerAccountModel } from '../account/customer-account.model';

@Entity('customer_auth_attempt')
export class CustomerAuthAttemptModel {
  @PrimaryColumn({ name: 'request_id', type: 'varchar', length: 43 })
  requestId: string;

  @Column({ type: 'varchar', length: 256 })
  login: string;

  @Column({ name: 'context_hash', type: 'varchar', length: 64 })
  contextHash: string;

  @Column({ type: 'varchar', length: 32 })
  status: 'pending_code' | 'pending_password' | 'completed';

  @Column({ name: 'account_uuid', type: 'uuid', nullable: true })
  accountUuid: string | null;

  @ManyToOne(() => CustomerAccountModel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'account_uuid' })
  account: CustomerAccountModel | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;
}
