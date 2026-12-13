import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SubjectModule } from '../../../../integration/subjects/subject.module';

import { StaffProfileRepository } from './repository/staff-profile.repository';
import { StaffProfileService } from './service/staff-profile.service';
import { StaffProfileController } from './controller/staff-profile.controller';

import { StaffProfileModel } from './staff-profile.model';

@Module({
  imports: [SubjectModule, TypeOrmModule.forFeature([StaffProfileModel])],
  controllers: [StaffProfileController],
  providers: [StaffProfileService, StaffProfileRepository],
  exports: [StaffProfileService, StaffProfileRepository],
})
export class StaffProfileModule {}
