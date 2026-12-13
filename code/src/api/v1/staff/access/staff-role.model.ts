import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('staff_role')
export class StaffRoleModel {
  @PrimaryColumn({ type: 'varchar', length: 128 })
  code: string;

  @Column({ type: 'varchar', length: 256 })
  name: string;
}
