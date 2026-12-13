import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('staff_permission')
export class StaffPermissionModel {
  @PrimaryColumn({ type: 'varchar', length: 128 })
  code: string;

  @Column({ type: 'varchar', length: 256 })
  name: string;
}
