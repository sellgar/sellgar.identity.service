import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, OneToOne, JoinColumn } from 'typeorm';

import { CustomerAccountModel } from '../account/customer-account.model';

import { SexEnum } from '../../account/profile-sex';

@Entity('customer_profile')
export class CustomerProfileModel {
  @PrimaryColumn('uuid', { name: 'uuid', default: () => 'gen_random_uuid()' })
  uuid: string;

  @Column({ name: 'name', type: 'varchar', length: 256, nullable: true })
  name: string | null;

  @Column({ name: 'surname', type: 'varchar', length: 256, nullable: true })
  surname: string | null;

  @Column({ name: 'patronymic', type: 'varchar', length: 256, nullable: true })
  patronymic: string | null;

  @Column({ name: 'birthday', type: 'timestamp', nullable: true })
  birthday: Date | null;

  @Column({ type: 'enum', enum: SexEnum, enumName: 'profile_sex_enum', nullable: true })
  sex?: SexEnum | null;

  @Column({ name: 'account_uuid', type: 'uuid' })
  accountUuid: string;

  @JoinColumn({ name: 'account_uuid' })
  @OneToOne(() => CustomerAccountModel, { onDelete: 'CASCADE' })
  account: CustomerAccountModel;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;
}
