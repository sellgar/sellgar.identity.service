import { Column, CreateDateColumn, PrimaryColumn, UpdateDateColumn } from 'typeorm';

import { AccountStatus } from './account-status';

export abstract class AccountModel {
  @Column({ type: 'bigint', default: 1 })
  version: string;

  @PrimaryColumn('uuid', { default: () => 'gen_random_uuid()' })
  uuid: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 256, nullable: true, select: false })
  passwordHash: string | null;

  @Column({ type: 'varchar', length: 32, default: AccountStatus.PENDING_CONFIRMATION })
  status: AccountStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}
