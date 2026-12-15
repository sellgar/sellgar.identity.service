# @service/identity

`code/` - доменный сервис идентификации. Он владеет учётными записями сотрудников и покупателей, профилями, auth и сессиями.

## Что здесь находится

- `code/src/main.ts` - Nest bootstrap как RMQ microservice command consumer.
- `code/src/app.module.ts` - `ConfigModule`, PostgreSQL через TypeORM и `ApiV1Module`.
- `code/src/api/v1/staff/auth` - вход сотрудников по паролю.
- `code/src/api/v1/staff/account` - учётная запись сотрудника и её чтение.
- `code/src/api/v1/staff/profile` - персональные данные.
- `code/src/api/v1/session` - сессии и их repository/service/controller слои.
- `code/src/api/v1/account` — общая FSM; `staff/access` — роли, permissions и назначения.
- `code/src/api/v1/customer` — независимые модели аккаунта, профиля и сессии покупателя.

## Правила изменений

- Этот сервис является владельцем identity-данных; gateway должны адаптировать его контракт, а не дублировать бизнес-логику.
- При изменении сущностей TypeORM проверяйте связанные `model`, `entity`, `repository`, `service` и DTO.
- Изменения auth/token/session должны сверяться с `gateways/admin`, `gateways/client` и `gateways/mobile`.
- RMQ queue берется из `AMQP_IDENTITY_SRV_COMMAND_QUEUE`; не меняйте его без согласования потребителей.

## Проверка

Из `code/`: `node .yarn/releases/yarn-4.18.0.cjs test --runInBand` и
`node .yarn/releases/yarn-4.18.0.cjs build:identity_srv`.
Docker target `tests` запускается отдельной блокирующей job; после Helm-деплоя CI проверяет readiness и digest.

## Владелец корзины и приватные сокеты

Issue/renew/active verify возвращают ownerUuid и expiresAt. Для существующего
аккаунта ownerUuid определяется здесь по UUID аккаунта своего контура; consumers не выводят его
самостоятельно. Исторические guest credentials отклоняются; фиктивный аккаунт для них не создаётся.
Это общий session context посетителя, независимый от Cart.
Внутренний `identity.session.check { sessionUuid }` предназначен Socket Gateway:
читает только client_gw-сессию, проверяет revoke/expiry и возвращает тот же principal
без secret/hash. Не требует renewal внутри короткой socket lease. HTTP его не
публикует; ticket предварительно проверяется Socket Gateway. Logout с предыдущим
секретом в renew grace отзывает ту же связанную сессию.

## Исторические гостевые сессии

- Новые гости отключены: identity.session.issueGuest возвращает 401. verify/renew/check не принимают историческую сессию без account_uuid.
- История прежних customer_session сохранена. Lifecycle worker может завершать старые сессии и публиковать owner.closed через общий outbox; отдельной guest-проекции больше нет.
- Просмотр публичного каталога не требует сессии. Cart/Order требуют покупательский аккаунт.

## Deployment

- Структура: `code/`, root `Dockerfile`, `.github/`, `helm/values.app.yaml`,
  `helm/dev/values.yaml`, `helm/prod/values.yaml`. Общий chart в infrastructure.
- Рабочая ветка development; release/* → master и ручное продвижение того же image digest.
- `/health` — внутренний operational endpoint на PORT (default 8080), проверяет
  соединение command consumer с RabbitMQ и запрос PostgreSQL. Доменные операции — RMQ.
- Не добавлять внешний Ingress для Identity. Secret refs остаются в Helm values;
  значения генерируются Kubernetes bootstrap, не попадают в image/Git/ConfigMap.
- `InitialIdentitySchema1718449000000` создаёт базовые user/person/session в пустой
  БД до прежних миграций; существующие три таблицы принимает без изменения данных.
  Неполная базовая схема блокирует миграцию. Автоматический откат baseline запрещён.
- Миграционная Kubernetes Job должен завершиться до старта новой реплики. Synchronize запрещён.

## Контракт CI/CD

- Отдельный Docker target `tests` и job `unit` обязательны; сборка и деплой зависят от успешных юнит-тестов.
- Есть отдельный `migration` image и job `migrate`; unit запускается до build, migrate — после publish.
- CI/CD и конфигурация описаны в разделе «CI и доставка» README. Python/smoke wrappers удалены; команды Helm/kubectl видны в общих workflows.

## Сведения о владельце корзины

- Внутренняя query `identity.owner.get { ownerUuid }` возвращает `{ kind, user }`.
  kind: user, guest или unknown. HTTP endpoint не добавлен.
- Зарегистрированный владелец определяется по CustomerAccount.uuid = ownerUuid;
  CustomerProfile необязателен. Возвращаются только login аккаунта,
  name, surname, patronymic; staff не является покупательским владельцем.
- Гость подтверждается существующей customer_session с owner_uuid и account_uuid IS NULL.
  Состояние/срок сессии не меняют тип владельца сохранённой корзины.
- expiresAt возвращает текущий срок гостевой сессии; у user/unknown — null.
  Renew может сдвигать этот срок. Уже истёкшая/отозванная сессия остаётся
  свидетельством гостевого типа; expiresAt не является фактом закрытия Cart.
- Отсутствие обоих источников означает unknown; ошибки БД не превращаются в guest.
- Пакетная query `identity.owner.getMany { ownerUuids }` принимает до 100 уникальных
  UUID и возвращает `{ items: [{ ownerUuid, owner }] }`. Один SQL-запрос читает
  покупателей/CustomerProfile, второй — гостевых владельцев среди оставшихся UUID.
  Неизвестные владельцы присутствуют в результате явно; ошибки не скрываются.
- Owner lookup не создаёт собственных проекций: используются PK аккаунта
  и частичный уникальный индекс customer_session по owner_uuid гостей. Эти legacy queries не используются Cart/Order: их admin read models читают локальные реляционные проекции.
- Проверки: owner.service.spec.ts и SQL-smoke на изолированной PostgreSQL.

## Контуры staff/customer

- Модули `api/v1/staff` и `api/v1/customer` имеют отдельные таблицы аккаунтов,
  профилей и сессий. Общие FSM и поля принадлежат `api/v1/account`, механизмы
  сессий — `api/v1/session`; `identity.models.ts` задаёт единый список ORM-моделей.
- Роли, permissions и назначения принадлежат только `staff/access`.
  Заготовки gateway сохранены в `api/identity_srv/api/staff`. Реальной проверки
  business permissions пока нет; не выдавать хранение ролей за готовый RBAC.
- Одинаковый login не связывает контуры. Клиентский вход не использует staff
  credentials, owner lookup читает customer/guest, не staff.
- FSM общая: pending_confirmation → pending_password → active ⇄ blocked.
  Существующий `is_blocked` мигрирует в status; в legacy staff-ответе isBlocked
  остаётся вычисляемым представлением для текущего gateway.
- При миграции сохранять UUID, credentials, профили, гостевые сессии и outbox.
  Учётные записи customer из staff автоматически не создавать. Старые staff
  сессии client_gw отзываются с сохранением истории. Детали и проверки:
  [docs/account-realms.md](docs/account-realms.md).
- Customer OTP registration реализована отдельным процессом в customer/auth; контракты, миграция, роли repositories и проверки описаны в [docs/customer-registration.md](docs/customer-registration.md). Staff auth остаётся прежним.

## Публикация и проекции Identity

- Используется существующая `@sellgar/outbox` как nested submodule, без собственной реализации relay.
  Конфигурация — `integration/subjects/identity-outbox.options.ts`; снимки и transactional
  события — `SubjectRepository`. Полный контракт и команды проверки: `docs/account-realms.md`.
- `staff/customer` owning repositories записывают source version +
  `OutboxWriter` в одной транзакции. HTTP регистрации/редактирования ещё не добавлены.
- Старый private relay `session_owner_outbox` удалён; миграция сохраняет его события в `outbox_event`.
  SessionLifecycleService только запускает expiration. Общий OutboxModule публикует все события.
- Cart хранит customer_account/profile snapshots, Order — customer и staff account/profile snapshots с локальными FK. Сборка их read models не
  требует синхронных запросов к Identity. Auth самой админки продолжает проверяться в Identity.

- Аккаунты обоих контуров используют одно обязательное уникальное поле login. У customer нет отдельных email/phone: это возможные значения login, а не контакты. CustomerAccountLogin1797180000000 переносит прежний единственный идентификатор, сохраняя UUID/пароль/связи; наличие обоих старых значений требует явного выбора до миграции.

## Общая проверка паролей и клиентский вход

- `api/v1/account/password` — единый PasswordService для staff/customer: scrypt, случайная соль, без новых зависимостей. Поддерживается только формат scrypt. Старые хеши недействительны; вход не изменяет credentials.
- `identity.customer.auth.signIn` читает только customer_account и принимает только client_gw. Обычный `identity.auth.signIn` — staff/admin_gw. Активность повторно проверяет SessionRepository при создании сессии.
- HTTP/session smoke: IDENTITY_INTEGRATION=true IDENTITY_PROJECTIONS_INTEGRATION=true ADMIN_IDENTITY_SMOKE=true CLIENT_IDENTITY_SMOKE=true yarn test:integration, после build Identity/Cart/Order/Admin Gateway/Client Gateway. Весь набор работает на отдельных схемах локального PostgreSQL и отдельных RMQ-очередях.

- Для customer OTP требуется AMQP_OTP_SRV_COMMAND_QUEUE. Бизнес-HTTP не добавляется в Identity. Подтверждение email и password grant проверяются в сервисе; браузер не передаёт доверенный признак verified.

## Чтение профиля покупателя

- RMQ query `identity.customer.profile.get { accountUuid }` возвращает профиль customer по локальному FK либо null, если профиль ещё отсутствует. Читает только UUID, ФИО, дату рождения и пол; аккаунт и credentials не загружаются.
- Наличие/renewal сессии проверяет Client Gateway перед вызовом. HTTP в Identity не добавляется; миграции не нужны.
- `identity.customer.profile.update` принимает accountUuid и patch ФИО, birthday (YYYY-MM-DD), sex (MALE/FEMALE); null очищает поле, отсутствие сохраняет его. Запись блокирует аккаунт и сохраняет профиль, повышенную версию subject и outbox в одной транзакции. Отсутствующий профиль создаётся с настоящим FK; неизвестный аккаунт не создаётся.
