import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SubjectModule } from '../../../integration/subjects/subject.module';

import { CustomerAuthModule } from './auth/customer-auth.module';

import { CustomerAccountRepository } from './account/repository/customer-account.repository';

import { CustomerProfileRepository } from './profile/repository/customer-profile.repository';
import { CustomerProfileController } from './profile/controller/customer-profile.controller';

import { CustomerAccountModel } from './account/customer-account.model';
import { CustomerProfileModel } from './profile/customer-profile.model';
import { CustomerSessionModel } from './session/customer-session.model';

@Module({
  controllers: [CustomerProfileController],
  providers: [CustomerAccountRepository, CustomerProfileRepository],
  exports: [CustomerAccountRepository, CustomerProfileRepository],
  imports: [
    CustomerAuthModule,
    SubjectModule,
    TypeOrmModule.forFeature([CustomerAccountModel, CustomerProfileModel, CustomerSessionModel]),
  ],
})
export class CustomerModule {}
