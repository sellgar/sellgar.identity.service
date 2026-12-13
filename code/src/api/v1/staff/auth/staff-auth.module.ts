import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PasswordModule } from '../../account/password/password.module';
import { SessionModule } from '../../session/session.module';
import { StaffAccountModel } from '../account/staff-account.model';

import { StaffAuthController } from './controller/staff-auth.controller';
import { StaffAuthRepository } from './repository/staff-auth.repository';
import { StaffAuthService } from './service/staff-auth.service';

@Module({
  imports: [PasswordModule, SessionModule, TypeOrmModule.forFeature([StaffAccountModel])],
  controllers: [StaffAuthController],
  providers: [StaffAuthService, StaffAuthRepository],
})
export class StaffAuthModule {}
