import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SubjectModule } from '../../../../integration/subjects/subject.module';

import { StaffAccountRepository } from './repository/staff-account.repository';
import { StaffAccountService } from './service/staff-account.service';
import { StaffAccountController } from './controller/staff-account.controller';

import { StaffAccountModel } from './staff-account.model';

@Module({
  imports: [SubjectModule, TypeOrmModule.forFeature([StaffAccountModel])],
  controllers: [StaffAccountController],
  providers: [StaffAccountService, StaffAccountRepository],
  exports: [StaffAccountService],
})
export class StaffAccountModule {}
