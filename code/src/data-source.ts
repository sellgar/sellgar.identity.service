import 'dotenv/config';

import { DataSource } from 'typeorm';

import { CustomerAuthAttempt1797190000000 } from './migrations/1797190000000-customer-auth-attempt';

import { CustomerAccountLogin1797180000000 } from './migrations/1797180000000-customer-account-login';
import { IdentitySubjectProjections1797170000000 } from './migrations/1797170000000-identity-subject-projections';
import { IdentityAccountRealms1797160000000 } from './migrations/1797160000000-identity-account-realms';
import { GuestSessions1794870000000 } from './migrations/1794870000000-guest-sessions';
import { identityModels } from './api/v1/identity.models';

import { SessionFirstAuth1718450000000 } from './migrations/1718450000000-session-first-auth';
import { SessionBindingRenewWindow1718451000000 } from './migrations/1718451000000-session-binding-renew-window';
import { DropLegacySessionColumns1718452000000 } from './migrations/1718452000000-drop-legacy-session-columns';
import { SessionRenewSecretGrace1718453000000 } from './migrations/1718453000000-session-renew-secret-grace';
import { InitialIdentitySchema1718449000000 } from './migrations/1718449000000-initial-identity-schema';

declare const process: {
  env: Record<string, string | undefined>;
};

export default new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT),
  username: process.env.DATABASE_USERNAME,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_DATABASE_NAME,
  entities: identityModels,
  migrations: [
    InitialIdentitySchema1718449000000,
    SessionFirstAuth1718450000000,
    SessionBindingRenewWindow1718451000000,
    DropLegacySessionColumns1718452000000,
    SessionRenewSecretGrace1718453000000,
    GuestSessions1794870000000,
    IdentityAccountRealms1797160000000,
    IdentitySubjectProjections1797170000000,
    CustomerAccountLogin1797180000000,
    CustomerAuthAttempt1797190000000,
  ],
  migrationsTableName: 'typeorm_migrations',
  synchronize: false,
});
