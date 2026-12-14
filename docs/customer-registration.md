# Customer OTP authentication and registration

Only the customer contour is changed. Staff password authentication and its role/permission model are unchanged.

## Commands

- `identity.customer.auth.requestCode`: email login plus trusted client context → requestId, expiresAt, retryAt.
- `identity.customer.auth.verifyCode`: requestId, six-digit code and the same context → authenticated session or password setup grant.
- `identity.customer.auth.setPassword`: confirmed requestId, new password and the same context → session.
- Existing `identity.customer.auth.signIn` remains the alternative password login.

HTTP belongs to Client Gateway. Identity calls the independent OTP service over the existing RabbitMQ connection using `AMQP_OTP_SRV_COMMAND_QUEUE=otp_srv.command.queue`. OTP issue adds `retryAt` to its response; deploy that compatible producer extension before the new Identity consumer.

## Persistence and state

Migration `CustomerAuthAttempt1797190000000` adds `customer_auth_attempt`: request_id, login, context_hash, status, nullable account_uuid FK, expires_at. It contains no password or OTP code. The request ID is the opaque OTP request token, never a database UUID or URL parameter.

Before successful OTP verification no account is created. The attempt binds that request to email, device, fingerprint, client type and gateway. Row locking, expiry and expected state are checked before OTP consumption. A confirmed new account and its separate profile are created transactionally through the existing relational models. Shared AccountStateMachine transitions pending_confirmation → pending_password → active. Standard SubjectRepository/OutboxWriter snapshots remain in the same transaction and contain no login or credentials.

An active account signs in immediately after OTP. An unfinished account resumes password setup. A blocked account cannot sign in. A password setup grant lasts 15 minutes from successful confirmation and is consumed once. Two grants cannot overwrite an already established password. Account/profile creation for the same unique login is serialized, including the initially absent row.

SessionService issues the same client session after activation or successful OTP authentication. A failure between commit and session issuance does not roll back another service or reuse an OTP: the customer can retry with a new confirmation or their established password. No compatibility password algorithms are introduced.

## Verification

Unit tests cover the customer flow and unchanged password authentication. PostgreSQL integration uses isolated schemas to exercise account/profile FK, standard outbox snapshots, parallel registration, browser binding, expiry and single consumption. The existing realms integration smoke checks staff/admin and customer/client HTTP/RMQ login.

Local manual HTTP checks use the actual `identity_srv` and `otp_srv` databases and real RabbitMQ. Test customers are retained for inspection. OTP email delivery is still deferred; development mode accepts `000000` while enforcing expiry, attempts and single use.
