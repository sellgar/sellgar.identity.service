# @service/identity

`code/` - доменный сервис идентификации. Он владеет пользователями, персонами, auth, access/refresh tokens и сессиями.

## Что здесь находится

- `code/src/main.ts` - Nest bootstrap как RMQ microservice command consumer.
- `code/src/app.module.ts` - `ConfigModule`, PostgreSQL через TypeORM и `ApiV1Module`.
- `code/src/api/v1/auth` - авторизация и refresh flow.
- `code/src/api/v1/user` - пользовательская модель и операции.
- `code/src/api/v1/person` - персональные данные.
- `code/src/api/v1/session` - сессии и их repository/service/controller слои.
- `code/src/api/v1/access-token` и `code/src/api/v1/refresh-token` - выпуск и проверка токенов.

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
аккаунта ownerUuid определяется здесь как userUuid; consumers не выводят его
самостоятельно. Гость имеет отдельный стабильный ownerUuid и userUuid=null; фиктивный User не создаётся.
Это общий session context посетителя, независимый от Cart.
Внутренний `identity.session.check { sessionUuid }` предназначен Socket Gateway:
читает только client_gw-сессию, проверяет revoke/expiry и возвращает тот же principal
без secret/hash. Не требует renewal внутри короткой socket lease. HTTP его не
публикует; ticket предварительно проверяется Socket Gateway. Logout с предыдущим
секретом в renew grace отзывает ту же связанную сессию.


## Гостевые сессии

- identity.session.issueGuest доступен для storefront client_gw/web; сессия не создаёт корзину.
- Session.ownerUuid хранится явно. Issue/verify/renew/check возвращают userId=null гостю, ownerUuid остаётся стабильным.
- Guest TTL: GUEST_SESSION_IDLE_TIMEOUT_MS, default 30 дней. Renew обновляет срок; verify/check его не продлевают.
- Sign-in проверяет пароль до изменения сессий. Выпуск аккаунта, отзыв прежнего гостя и запись owner.closed выполняются одной транзакцией; область замены аккаунта включает gateway/clientType.
- Отзыв и истечение гостя пишут identity.owner.closed.v1 в session_owner_outbox. Worker завершает истёкшие сессии и публикует события с повтором; бизнес-политики принадлежат consumers. Отзыв аккаунтной сессии не закрывает владельца.
- AMQP_EVENTS_EXCHANGE обязателен. Consumer durable queue/binding разворачивается до первого события.
- Migration: GuestSessions1794870000000. synchronize не включать. Без локального ts-node: после build выполнить node node_modules/typeorm/cli.js -d dist/data-source.js migration:run.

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
- Зарегистрированный владелец определяется по User.uuid = ownerUuid; Person
  необязателен. Возвращаются только login, name, surname, patronymic.
- Гость подтверждается существующей Session с owner_uuid и user_uuid IS NULL.
  Состояние/срок сессии не меняют тип владельца сохранённой корзины.
- expiresAt возвращает текущий срок гостевой сессии; у user/unknown — null.
  Renew может сдвигать этот срок. Уже истёкшая/отозванная сессия остаётся
  свидетельством гостевого типа; expiresAt не является фактом закрытия Cart.
- Отсутствие обоих источников означает unknown; ошибки БД не превращаются в guest.
- Пакетная query `identity.owner.getMany { ownerUuids }` принимает до 100 уникальных
  UUID и возвращает `{ items: [{ ownerUuid, owner }] }`. Один SQL-запрос читает
  пользователей/Person, второй — гостевых владельцев среди оставшихся UUID.
  Неизвестные владельцы присутствуют в результате явно; ошибки не скрываются.
- Новых таблиц/проекций и миграций нет: используются существующие PK и индекс
  session_guest_owner_uindex. Cart не получает копии персональных данных.
- Проверки: owner.service.spec.ts и SQL-smoke на изолированной PostgreSQL.
