import { Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { CustomerAuthAttemptModel } from '../customer-auth-attempt.model';

@Injectable()
export class CustomerAuthAttemptRepository {
  constructor(@InjectDataSource() private readonly source: DataSource) {}

  async create(input: Partial<CustomerAuthAttemptModel>): Promise<void> {
    await this.source.getRepository(CustomerAuthAttemptModel).insert(input);
  }

  async withPending<T>(
    requestId: string,
    contextHash: string,
    status: CustomerAuthAttemptModel['status'],
    action: (attempt: CustomerAuthAttemptModel, manager: EntityManager, now: Date) => Promise<T>,
  ): Promise<T> {
    return this.source.transaction(async (manager) => {
      const attempt = await manager.findOne(CustomerAuthAttemptModel, {
        where: { requestId, contextHash },
        lock: { mode: 'pessimistic_write' },
      });
      const [{ now }] = await manager.query('SELECT clock_timestamp() AS now');
      if (!attempt || attempt.status !== status || attempt.expiresAt <= now) {
        throw new RpcException({
          statusCode: 410,
          code: 'confirmation_expired',
          message: 'Confirmation is no longer available',
        });
      }
      const result = await action(attempt, manager, now);
      await manager.save(CustomerAuthAttemptModel, attempt);
      return result;
    });
  }
}
