import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';
import { SessionLifecycleService } from './service/session-lifecycle.service';
import { TypeOrmModule } from '@nestjs/typeorm';

import { IDENTITY_OUTBOX_OPTIONS } from '../../../integration/subjects/identity-outbox.options';

import { SubjectModule } from '../../../integration/subjects/subject.module';

import { SessionController } from './controller/session.controller';
import { SessionService } from './service/session.service';
import { SessionRepository } from './repository/repository.repository';

import { StaffSessionModel } from '../staff/session/staff-session.model';
import { CustomerSessionModel } from '../customer/session/customer-session.model';

@Module({
  imports: [
    SubjectModule,
    TypeOrmModule.forFeature([StaffSessionModel, CustomerSessionModel]),
    ClientsModule.registerAsync({
      isGlobal: true,
      clients: [
        {
          name: IDENTITY_OUTBOX_OPTIONS.eventClientToken,
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            transport: Transport.RMQ,
            options: {
              urls: [
                {
                  hostname: config.getOrThrow('AMQP_HOSTNAME'),
                  port: Number(config.get('AMQP_PORT')),
                  username: config.getOrThrow('AMQP_USERNAME'),
                  password: config.getOrThrow('AMQP_PASSWORD'),
                },
              ],
              queue: '',
              queueOptions: { durable: false, autoDelete: true },
              persistent: true,
              exchange: config.getOrThrow<string>('AMQP_EVENTS_EXCHANGE'),
              exchangeType: 'topic',
              wildcards: true,
            },
          }),
        },
      ],
    }),
  ],
  controllers: [SessionController],
  providers: [SessionService, SessionRepository, SessionLifecycleService],
  exports: [SessionService, SessionRepository],
})
export class SessionModule {}
