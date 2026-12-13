# Контуры учётных записей Identity

## Граница этапа

Ветка `development`. Identity остаётся одним Nest/RabbitMQ сервисом и одной БД.
Внутри выделены модули `staff` и `customer`, модели хранения и общий жизненный цикл
учётной записи. Это основа для последующей регистрации покупателей через OTP.
На этом этапе регистрационные команды, доставка кодов, формы и применение
permissions к бизнес-операциям не добавляются.

## Владение данными

| Модуль | Таблицы |
|---|---|
| staff | `staff_account`, `staff_profile`, `staff_session` |
| staff/access | `staff_role`, `staff_permission`, `staff_account_role`, `staff_role_permission` |
| customer | `customer_account`, `customer_profile`, `customer_session` |

Контуры не имеют общей таблицы пользователей или полиморфного внешнего ключа.
Профиль и сессия ссылаются на аккаунт собственного контура. Применяются настоящие
PostgreSQL FK. Одинаковый контакт в разных контурах не объединяет аккаунты.

И staff, и customer имеют одно обязательное поле `login` (varchar(256)) с уникальным
индексом внутри своего контура. У покупателя это выбранный при регистрации email
или телефон. Отдельных email/phone в аккаунте нет. Контакты профиля и данные
оформления заказа не определяют идентификатор входа. Нормализация ввода относится
к будущему процессу регистрации; этот этап не добавляет команды регистрации.
Профиль покупателя необязателен, его заполнение не является условием регистрации.
Хеш пароля не выбирается обычным ORM-чтением и не выдаётся в ответах.
Оба контура используют общий `account/password/PasswordService`: scrypt со случайной
16-байтной солью, N=32768, r=8, p=3 и 64-байтным ключом. Строка формата
`scrypt$N=32768,r=8,p=3$<salt hex>$<key hex>` помещается в существующий password_hash.
Поддерживается только этот формат scrypt. Старые хеши недействительны. Вход
не изменяет хеш, версию аккаунта и не публикует события изменения аккаунта.
Пароли в открытом виде и их хеши не входят в события или публичные DTO.

## Общая FSM

`account/AccountStateMachine` задаёт единую таблицу переходов для обоих контуров:

```text
pending_confirmation --confirm_contact--> pending_password
pending_password     --set_password-----> active
active               --block------------> blocked
blocked              --unblock----------> active
```

Другие переходы запрещены. Вход и использование аккаунтной сессии разрешены только
для `active`. Состояние хранится в `status`, отдельного `is_blocked` в БД нет.
Ограничения БД запрещают неизвестное состояние и активный/заблокированный аккаунт
без хеша пароля. Переходы регистрации будут вызываться командами следующего этапа;
наличие FSM не означает, что эти команды уже реализованы.

## Сессии и совместимость

Общие механизмы проверки, renewal grace, ротации и отзыва находятся в `session`.
Реестр `sessionRealm` сопоставляет только известные gateway с конкретной моделью:
`admin_gw → staff_session`, `client_gw → customer_session`. Он не принимает
произвольные имена таблиц. Мобильный клиент использует тот же Client Gateway.
Хранилища изолированы также при find/check/renew/revoke. Проверка состояния
аккаунта входит в чтение действующей сессии и продление.

Существующие RMQ-команды `identity.auth.signIn`, `identity.user.get`,
`identity.person.get:userUuid` сохраняются как интерфейс сотрудников. Sign-in
не принимает `client_gw`: учётными данными сотрудника нельзя войти покупателем.
`identity.customer.auth.signIn` обслуживает только покупателей через `client_gw`.
Ответы issue/verify/renew сохраняют `userId`, `ownerUuid`, `sessionId`/`uuid` и TTL;
внутренние модели и FK используют `accountUuid` / `account_uuid`.
`identity.session.find` теперь требует `gateway` и `clientType`, чтобы поиск
не пересекал контуры; действующие HTTP-потоки этот метод не вызывают.

Исторические гостевые сессии сохраняются в customer для истории. Их credentials
больше не проходят verify/renew/check; новые гостевые сессии не выдаются.
`identity.owner.get/getMany` читает только покупателей и гостевых владельцев;
совпадение со staff-аккаунтом не является покупательской идентификацией.

## Миграция

`IdentityAccountRealms1797160000000` выполняется в транзакции после прежних миграций:

1. `user` и `person` переименовываются в `staff_account` и `staff_profile`.
   UUID, хеши, персональные данные и даты сохраняются. `is_blocked` преобразуется
   в `active`/`blocked`, `password` переименовывается в `password_hash`.
2. Создаются независимые customer-модели и таблицы прав staff. Учётные записи
   покупателей не создаются из сотрудников автоматически, права не назначаются.
3. Аккаунтные сессии остаются в `staff_session`; гостевые переносятся
   в `customer_session` с исходными UUID и владельцами.
4. Старые аккаунтные сессии неадминского gateway отзываются с причиной
   `account_realm_separation`, записи сохраняются в истории staff. Это намеренный
   выход из прежнего общего аккаунта, а не миграция сотрудника в покупателя.
   Гость вне `client_gw` блокирует миграцию вместо неявной классификации.
5. На этапе разделения `session_owner_outbox` сохраняется. Следующая миграция переносит его события в общий outbox (см. ниже). Автоматический downgrade
   запрещён: объединение контуров потребовало бы решения конфликтов аккаунтов.

Переименование таблиц требует согласованной миграции и перезапуска Identity;
старый бинарный процесс после миграции несовместим со схемой. Gateway и HTTP
сотрудников не требуют смены payload. Публичные UUID покупателей существующих
заказов/корзин эта миграция не переопределяет.

## Роли и разрешения

Заготовки admin gateway сохранены в `api/identity_srv/api/staff`, пустые
дубли вне `api` удалены. `StaffAccessModule` группирует роли и permissions.
В Identity добавлены модели таблиц и FK назначений. Чтение сотрудника возвращает
его назначенные коды ролей; заглушка `roles: any[]` удалена.
CRUD, каталог бизнес-разрешений и permission guards относятся к следующей
отдельной задаче. Само наличие таблиц не меняет действующую политику доступа
админки и не выдаёт сотрудникам новые права.

## Проверки

Из `code/`:

```bash
yarn test --runInBand
yarn build:identity_srv
IDENTITY_INTEGRATION=true node --env-file=.env --experimental-vm-modules node_modules/jest/bin/jest.js --config test/jest-integration.json --runInBand
```

Интеграционный тест использует PostgreSQL из локального `.env`, создаёт отдельную
случайную схему, применяет прежние миграции, заполняет старые user/person/session
и применяет новую миграцию. Рабочие таблицы не очищаются. Проверяются сохранение
данных, повтор миграции, раздельные FK/сессии, общий жизненный цикл, блокировка,
ротация/grace/logout и назначение ролей только сотрудникам. Последний тест поднимает настоящее Nest-приложение
с тестовым DataSource и отдельной очередью RabbitMQ: проверяет staff sign-in,
verify/revoke, запрет использования staff credentials в client_gw, запрет guest issuance и health.


## Реляционные проекции в Cart и Order

Проекция повторяет нужную часть исходных сущностей Identity, как Product/Variant
в Store. Она не вводит общего пользователя, JSON-документ владельца или собственную
FSM. Account status копируется из источника; авторизация по-прежнему принадлежит Identity.

```text
Cart DB:
carts.owner_uuid ────────────────── FK → customer_account_snapshot.uuid
customer_profile_snapshot.account_uuid ─ UNIQUE FK → customer_account_snapshot.uuid

Order DB:
orders.owner_uuid ───────────────── FK → customer_account_snapshot.uuid
customer_profile_snapshot.account_uuid ─ UNIQUE FK → customer_account_snapshot.uuid
staff_profile_snapshot.account_uuid ──── UNIQUE FK → staff_account_snapshot.uuid
```

Стрелки профилей обозначают FK профиля на аккаунт; carts/orders ссылаются
непосредственно на `customer_account_snapshot.uuid`. Оба UUID каждой пары
сохраняются из источника, новые идентификаторы проекция не генерирует.

- Customer account: uuid, status, source_version, synced_at.
- Staff account: uuid, status, source_version, synced_at.
- Каждый профиль: исходный uuid, account_uuid (UNIQUE + FK), name, surname,
  patronymic, source_version и synced_at. Профиль необязателен, как в Identity.
- Идентификаторы входа (email, phone, login), пароли, сессии, fingerprints, device, OTP, роли и permissions не копируются.
- Версия принадлежит агрегату аккаунта; профиль получает ту же версию снимка,
  а не новый независимый жизненный цикл.

Используется существующий `@sellgar/outbox`, без изменения библиотеки.
Owning repositories блокируют аккаунт, сохраняют account/profile, увеличивают
версию аккаунта и вызывают OutboxWriter в одной транзакции. Consumer одной
транзакцией обновляет реляционные модели, inbox и версии. Используются прежние
правила Store/Product: повтор/старая версия игнорируется, gap паркуется и
восстанавливается авторитетным snapshot через RabbitMQ.

События `identity.customer.updated.v1` и `identity.staff.updated.v1` используют
общий конверт с `schemaVersion=3`. Payload содержит uuid, realm, version, status
и `profile: { uuid, accountUuid, name, surname, patronymic } | null`.
JSON здесь — транспорт события/inbox, а не структура проекции в БД.
Версии bigint передаются строкой без потери точности.

Внутренние команды `identity.subject.getSnapshot {realm,uuid}` и
`identity.subject.getSnapshots {realms,after?}` читают исходные account/profile;
realm допускает только customer/staff. Порция до 100, next — курсор либо null.
Cart запрашивает только customer; Order — оба контура. Binding consumer создаётся
до bootstrap. Равная версия авторитетного снимка может восстановить профиль после
миграции; событие равной версии его не перезаписывает.

`RelationalIdentityProjections1797190000000` удаляет прежнюю
`identity_subject_snapshot`, создаёт отдельные модели и обязательные FK владельца.
Из старого плоского снимка переносится аккаунт; UUID профиля не выдумывается —
настоящий профиль восстанавливает bootstrap. Старое событие schemaVersion=1
паркуется для recovery, если его версия ещё не покрыта локальным аккаунтом.
Перед миграцией старые гостевые cart/order записи удаляются вместе с зависимостями
отдельной проверенной операцией, с резервной копией. Миграция не удаляет их
автоматически: неизвестный owner блокирует FK. Пустая БД проходит весь migration chain.

Новые корзины/заказы требуют покупателя. FK не допускает неизвестного владельца;
пока проекция аккаунта не получена, команда отвечает 503 без создания записи.
Admin list/detail и авторы операций собираются локально; gateway не обогащает их
запросами к Identity. Receipt хранит прежний business result, актуальный owner/actor
добавляется после чтения receipt без пересчёта версии и результата операции.

Гостевые сессии больше не выдаются; исторические guest credentials не проходят
verify/renew/check. Просмотр каталога/предложения остаётся публичным. HTTP auth UI
и регистрация покупателей через OTP — отдельный следующий этап. Персональные
capability-ссылки заказов этим изменением не закрываются авторизацией.

Порядок запуска: Identity migration/application → Cart/Order migration/application
и bootstrap → gateways. В потребителях требуется AMQP_IDENTITY_SRV_COMMAND_QUEUE;
интервал recovery по умолчанию 5000 мс. Повторный запуск bootstrap безопасен.

### Сквозная локальная проверка

После сборки Identity, Cart, Order и Admin Gateway из Identity `code/`:

```bash
IDENTITY_INTEGRATION=true IDENTITY_PROJECTIONS_INTEGRATION=true ADMIN_IDENTITY_SMOKE=true \
  DOTENV_CONFIG_QUIET=true node --env-file=.env --experimental-vm-modules \
  node_modules/jest/bin/jest.js --config test/jest-integration.json --runInBand
```

Используются реальный локальный PostgreSQL и RabbitMQ из `.env`. Таблицы находятся
в отдельных тестовых схемах; основная схема не изменяется. Проверяются source
rollback, общий relay, доставка двум consumers, gap/recovery, повторы/старые версии,
локальное чтение после остановки Identity RMQ и настоящий HTTP вход в админку:
неверный пароль, защищённый профиль, продление cookie, выход и отказ отозванной
сессии. Сквозной suite требует соседние собранные repositories workspace; обычные
unit и realm integration от них не зависят без соответствующих флагов.


`RemoveIdentityLoginData1797200000000` удаляет ошибочно скопированные email/phone
покупателя и login сотрудника из уже применённой локальной версии проекций и
очищает эти поля в Identity inbox. Неопубликованная базовая миграция исправлена
для чистых БД. При откате очистки поля входа не воссоздаются. Старый конверт v2
принимается с отбрасыванием лишних полей; для v1 в inbox остаётся только ссылка
на аккаунт для recovery. Исходные идентификаторы входа в Identity не меняются.

Профиль пока содержит ФИО, пол и дату рождения; в проекции нужны только ФИО.
Контактов профиля сейчас нет. Email/phone самого заказа являются отдельными
данными оформления, не берутся из аккаунта и не удаляются вместе с логином.


`CustomerAccountLogin1797180000000` приводит исходный customer_account к тому же
полю login, что у staff. UUID, статус, хеш, версия, даты, профиль и сессии сохраняются.
Email-only и phone-only аккаунты переносятся без изменения значения. Если в старой
записи заполнены оба поля, миграция останавливается до явного выбора идентификатора;
сама она не назначает приоритет email или телефону. Автоматический откат к двум
идентификаторам запрещён: произвольный login нельзя надёжно разделить обратно.


## Вход покупателя

`identity.customer.auth.signIn` принимает login/password и session context от
Client Gateway. CustomerAuthRepository читает исключительно customer_account.
Выдача сессии разрешена только для active и client_gw; ownerUuid определяется
проверенным UUID покупателя. pending_confirmation/pending_password/blocked и
неверные credentials получают одинаковый 401 invalid_credentials.
`identity.auth.signIn` остаётся входом staff только для admin_gw.
При одинаковом login записи контуров и их пароли остаются независимыми.
Оба auth service используют общий PasswordService и существующий SessionService.
Регистрация и OTP не входят в команды входа и будут отдельным процессом.

Проверка HTTP Client Gateway → RMQ Identity → PostgreSQL включается флагом
`CLIENT_IDENTITY_SMOKE=true` в общем integration-наборе (сначала собрать Client Gateway).
Helper находится в репозитории gateway: `code/scripts/smoke-customer-auth.cjs`.
Он проверяет отказ с паролем сотрудника, cookie, binding устройства, повторный
вход, продление и выход. Отдельно проверены отказ для старых хешей и отсутствие
изменений аккаунта при проверке credentials.

Параметры scrypt сверены с
[OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
Используется [асинхронный crypto.scrypt Node.js](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback).
