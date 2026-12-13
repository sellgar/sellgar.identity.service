import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PasswordModule } from '../../account/password/password.module';
import { SessionModule } from '../../session/session.module';
import { CustomerAccountModel } from '../account/customer-account.model';

import { CustomerAuthController } from './controller/customer-auth.controller';
import { CustomerAuthRepository } from './repository/customer-auth.repository';
import { CustomerAuthService } from './service/customer-auth.service';

@Module({
  imports: [PasswordModule, SessionModule, TypeOrmModule.forFeature([CustomerAccountModel])],
  controllers: [CustomerAuthController],
  providers: [CustomerAuthRepository, CustomerAuthService],
})
export class CustomerAuthModule {}
