import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

import { Injectable } from '@nestjs/common';

const OPTIONS = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const PARAMETERS = `N=${OPTIONS.N},r=${OPTIONS.r},p=${OPTIONS.p}`;

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await this.derive(password, salt);
    return ['scrypt', PARAMETERS, salt.toString('hex'), key.toString('hex')].join('$');
  }

  async verify(password: string, encoded: string | null): Promise<boolean> {
    const parts = encoded?.split('$') ?? [];
    const valid =
      parts.length === 4 &&
      parts[0] === 'scrypt' &&
      parts[1] === PARAMETERS &&
      /^[a-f0-9]{32}$/.test(parts[2]) &&
      /^[a-f0-9]{128}$/.test(parts[3]);
    const salt = valid ? Buffer.from(parts[2], 'hex') : Buffer.alloc(16);
    const expected = valid ? Buffer.from(parts[3], 'hex') : Buffer.alloc(64);
    const actual = await this.derive(password, salt);
    return timingSafeEqual(actual, expected) && valid;
  }

  private derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scrypt(password, salt, 64, OPTIONS, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
  }
}
