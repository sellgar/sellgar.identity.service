import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';

import { SessionModule } from './session/session.module';
import { StaffModule } from './staff/staff.module';
import { CustomerModule } from './customer/customer.module';

import { OwnerModule } from './owner/owner.module';

@Module({
  imports: [
    StaffModule,
    CustomerModule,
    SessionModule,
    OwnerModule,

    ClientsModule.registerAsync({
      isGlobal: true,
      clients: [
        {
          name: 'IDENTITY_EVENT_SERVICE',
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (config: ConfigService) => {
            return {
              urls: [
                {
                  port: config.getOrThrow<number>('AMQP_PORT'),
                  hostname: config.getOrThrow<string>('AMQP_HOSTNAME'),
                  username: config.getOrThrow<string>('AMQP_USERNAME'),
                  password: config.getOrThrow<string>('AMQP_PASSWORD'),
                },
              ],
              transport: Transport.RMQ,
              options: {
                wildcards: true,
                persistent: true,
                queue: '',
                queueOptions: {
                  durable: false,
                  exclusive: true,
                  autoDelete: true,
                },
                exchange: config.getOrThrow<string>('AMQP_IDENTITY_SRV_EXCHANGE'),
                exchangeType: 'topic',
              },
            };
          },
        },
      ],
    }),
  ],
})
export class ApiV1Module {}
