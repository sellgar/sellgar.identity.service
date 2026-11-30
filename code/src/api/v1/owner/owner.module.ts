import { Module } from '@nestjs/common';

import { OwnerService } from './application/owner.service';
import { OwnerRepository } from './data/owner.repository';
import { OwnerController } from './presentation/owner.controller';

@Module({ controllers: [OwnerController], providers: [OwnerService, OwnerRepository] })
export class OwnerModule {}
