import { Module } from '@nestjs/common';

import { SubjectController } from './subject.controller';
import { SubjectRepository } from './subject.repository';

@Module({ controllers: [SubjectController], providers: [SubjectRepository], exports: [SubjectRepository] })
export class SubjectModule {}
