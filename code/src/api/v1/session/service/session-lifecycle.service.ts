import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { SessionRepository } from '../repository/repository.repository';

@Injectable()
export class SessionLifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionLifecycleService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private stopping = false;

  constructor(private readonly sessions: SessionRepository) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), 1000);
    void this.flush();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }

  flush(): Promise<void> {
    if (this.stopping) return Promise.resolve();
    this.running ??= this.sessions
      .expireGuests()
      .catch(() => {
        this.logger.error('Guest session expiration failed; will retry');
      })
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }
}
