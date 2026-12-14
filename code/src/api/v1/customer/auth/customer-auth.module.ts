import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SubjectModule } from '../../../../integration/subjects/subject.module';
import { CustomerAuthAttemptModel } from './customer-auth-attempt.model';
import { OtpGateway, OTP_COMMAND_SERVICE } from './gateway/otp.gateway';
import { CustomerAuthAttemptRepository } from './repository/customer-auth-attempt.repository';
import { CustomerRegistrationService } from './service/customer-registration.service';
import { CustomerOtpAuthService } from './service/customer-otp-auth.service';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PasswordModule } from '../../account/password/password.module';
import { SessionModule } from '../../session/session.module';
import { CustomerAccountModel } from '../account/customer-account.model';

import { CustomerAuthController } from './controller/customer-auth.controller';
import { CustomerAuthRepository } from './repository/customer-auth.repository';
import { CustomerRegistrationRepository } from './repository/customer-registration.repository';
import { CustomerAuthService } from './service/customer-auth.service';

@Module({
  imports: [
    PasswordModule,
    SessionModule,
    SubjectModule,
    TypeOrmModule.forFeature([CustomerAccountModel, CustomerAuthAttemptModel]),
    ClientsModule.registerAsync([
      {
        name: OTP_COMMAND_SERVICE,
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.RMQ,
          options: {
            urls: [
              {
                hostname: config.getOrThrow('AMQP_HOSTNAME'),
                port: config.getOrThrow('AMQP_PORT'),
                username: config.getOrThrow('AMQP_USERNAME'),
                password: config.getOrThrow('AMQP_PASSWORD'),
              },
            ],
            queue: config.getOrThrow<string>('AMQP_OTP_SRV_COMMAND_QUEUE'),
            queueOptions: { durable: true },
          },
        }),
      },
    ]),
  ],
  controllers: [CustomerAuthController],
  providers: [
    CustomerAuthRepository,
    CustomerAuthService,
    CustomerRegistrationRepository,
    OtpGateway,
    CustomerAuthAttemptRepository,
    CustomerRegistrationService,
    CustomerOtpAuthService,
  ],
})
export class CustomerAuthModule {}
