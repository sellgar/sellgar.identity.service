import { Injectable } from '@nestjs/common';

import { StaffAccountRepository } from '../repository/staff-account.repository';

@Injectable()
export class StaffAccountService {
  constructor(private readonly userRepository: StaffAccountRepository) {}

  getByUuid(uuid: string) {
    return this.userRepository.getByUuid(uuid);
  }
}
