import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';

import { SubjectQueryDto, GetSubjectDto } from './subject-query.dto';
import { SubjectRepository } from './subject.repository';

@Controller()
export class SubjectController {
  constructor(private readonly subjects: SubjectRepository) {}

  @MessagePattern({ cmd: 'identity.subject.getSnapshot' })
  snapshot(@Payload() query: GetSubjectDto) {
    return this.subjects.snapshot(query);
  }

  @MessagePattern({ cmd: 'identity.subject.getSnapshots' })
  snapshots(@Payload() query: SubjectQueryDto) {
    return this.subjects.snapshots(query);
  }
}
