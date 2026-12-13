import { Entity, PrimaryColumn, Column, CreateDateColumn, UpdateDateColumn, OneToOne, JoinColumn } from 'typeorm';

import { StaffAccountModel } from '../account/staff-account.model';

import { SexEnum } from '../../account/profile-sex';

@Entity('staff_profile')
export class StaffProfileModel {
  @PrimaryColumn('uuid', { name: 'uuid', default: () => 'gen_random_uuid()' })
  uuid: string;

  @Column({ name: 'name', type: 'varchar', length: 256 })
  name: string;

  @Column({ name: 'surname', type: 'varchar', length: 256 })
  surname: string;

  @Column({ name: 'patronymic', type: 'varchar', length: 256 })
  patronymic: string;

  @Column({ name: 'birthday', type: 'timestamp' })
  birthday: Date;

  @Column({ type: 'enum', enum: SexEnum, enumName: 'profile_sex_enum', nullable: true })
  sex?: SexEnum;

  @Column({ name: 'account_uuid', type: 'uuid' })
  accountUuid: string;

  @JoinColumn({ name: 'account_uuid' })
  @OneToOne(() => StaffAccountModel, { onDelete: 'CASCADE' })
  account: StaffAccountModel;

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
