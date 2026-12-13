import { Injectable } from '@nestjs/common';

import { StaffProfileRepository } from '../repository/staff-profile.repository';

@Injectable()
export class StaffProfileService {
  constructor(private readonly profiles: StaffProfileRepository) {}

  getByUuid(uuid: string) {
    return this.profiles.getByUuid(uuid);
  }

  getByAccountUuid(accountUuid: string) {
    return this.profiles.getByAccountUuid(accountUuid);
  }
}
