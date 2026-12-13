import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';

import { SessionModel } from '../../session/session.model';
import { StaffAccountModel } from '../account/staff-account.model';

@Entity('staff_session')
export class StaffSessionModel extends SessionModel {
  @Column({ name: 'account_uuid', type: 'uuid', nullable: false })
  accountUuid: string;

  @JoinColumn({ name: 'account_uuid' })
  @ManyToOne(() => StaffAccountModel, { onDelete: 'CASCADE', nullable: false })
  account: StaffAccountModel;
}
