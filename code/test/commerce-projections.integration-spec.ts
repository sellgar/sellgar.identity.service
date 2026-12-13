import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { OutboxRepository, OutboxRelayService, OutboxWriter } from '@sellgar/outbox';
import { DataSource } from 'typeorm';

import database from '../src/data-source';
import { SubjectController } from '../src/integration/subjects/subject.controller';
import { SubjectRepository } from '../src/integration/subjects/subject.repository';
import { IDENTITY_OUTBOX_OPTIONS } from '../src/integration/subjects/identity-outbox.options';
import { StaffAccountModel } from '../src/api/v1/staff/account/staff-account.model';
import { StaffProfileModel } from '../src/api/v1/staff/profile/staff-profile.model';
import { StaffProfileRepository } from '../src/api/v1/staff/profile/repository/staff-profile.repository';
import { CustomerAccountModel } from '../src/api/v1/customer/account/customer-account.model';
import { CustomerAccountRepository } from '../src/api/v1/customer/account/repository/customer-account.repository';
import { CustomerProfileModel } from '../src/api/v1/customer/profile/customer-profile.model';
import { CustomerProfileRepository } from '../src/api/v1/customer/profile/repository/customer-profile.repository';

const integration = process.env.IDENTITY_PROJECTIONS_INTEGRATION === 'true' ? describe : describe.skip;
integration('Identity → Cart/Order PostgreSQL and RabbitMQ projections', () => {
  const suffix = randomUUID().replace(/-/g, '');
  const staffUuid = randomUUID(),
    customerUuid = randomUUID(),
    guestUuid = randomUUID();
  const schemas = [`identity_projection_${suffix}`, `cart_projection_${suffix}`, `order_projection_${suffix}`];
  const replicas: any[] = [];
  const apps: any[] = [];
  const receivers: any[] = [];
  const recoveries: any[] = [];
  let source: DataSource;
  let subjects: SubjectRepository;
  let publisher: any;
  let sourceApp: any;
  let recoveryClient: any;
  let relay: OutboxRelayService;
  let cartId: string;
  let orderId: string;
  let cartQueries: any;
  let orderQueries: any;

  const commandOptions = {
    urls: [
      {
        hostname: process.env.AMQP_HOSTNAME,
        port: Number(process.env.AMQP_PORT),
        username: process.env.AMQP_USERNAME,
        password: process.env.AMQP_PASSWORD,
      },
    ],
  };
  const exchange = `identity.projection.test.${suffix}`;

  const event = (data: any) => ({
    eventUuid: randomUUID(),
    eventType: `identity.${data.realm}.updated.v1`,
    producer: 'identity_srv',
    schemaVersion: 3,
    aggregateType: data.realm,
    aggregateUuid: data.uuid,
    aggregateVersion: data.version,
    occurredAt: new Date().toISOString(),
    payload: data,
  });

  beforeAll(async () => {
    const sourceOptions = {
      ...database.options,
      schema: schemas[0],
      extra: { options: `-c search_path=${schemas[0]},public` },
    };
    source = await new DataSource(sourceOptions).initialize();
    await source.query(`CREATE SCHEMA "${schemas[0]}"`);
    await source.runMigrations();
    subjects = new SubjectRepository(source, new OutboxWriter(IDENTITY_OUTBOX_OPTIONS));
    await source.query(
      `INSERT INTO staff_account(uuid,login,password_hash,status) VALUES($1,'staff@example.org','fixture','active')`,
      [staffUuid],
    );
    await source.query(
      `INSERT INTO staff_profile(account_uuid,name,surname,patronymic,birthday)
      VALUES($1,'Staff','Person','','2000-01-01')`,
      [staffUuid],
    );
    const customers = new CustomerAccountRepository(source, subjects);
    await customers.save(Object.assign(new CustomerAccountModel(), { uuid: customerUuid, login: 'buyer@example.org' }));
    await source.query(
      `INSERT INTO customer_session(uuid,owner_uuid,account_uuid,device,fingerprint_hash,secret_hash,
      client_type,gateway,auth_method,assurance_level,status,is_revoked,renew_required_at,expires_at)
      VALUES($1,$2,NULL,'fixture','fixture','fixture','web','client_gw','guest','anonymous','active',false,
      now()+interval '1 hour',now()+interval '1 day')`,
      [randomUUID(), guestUuid],
    );

    await source.query(`INSERT INTO customer_account(login)
      SELECT 'projection-fixture-'||n||'@example.org' FROM generate_series(1,105) n`);

    const sourceModule = await Test.createTestingModule({
      controllers: [SubjectController],
      providers: [{ provide: SubjectRepository, useValue: subjects }],
    }).compile();
    sourceApp = sourceModule.createNestApplication({ logger: false });
    const brokerOptions = {
      ...commandOptions,
      queue: `identity.snapshot.test.${suffix}`,
      queueOptions: { durable: true },
    };
    sourceApp.connectMicroservice({ transport: Transport.RMQ, options: brokerOptions });
    await sourceApp.init();
    await sourceApp.startAllMicroservices();
    recoveryClient = ClientProxyFactory.create({ transport: Transport.RMQ, options: brokerOptions });

    for (const [index, name] of ['cart', 'order'].entries()) {
      const requireService = createRequire(resolve(process.cwd(), `../../sellgar.${name}.service/code/package.json`));
      const { DataSource: ServiceDataSource } = requireService('typeorm');
      const { ConfigService: ServiceConfig } = requireService('@nestjs/config');
      const { Test: ServiceTest } = requireService('@nestjs/testing');
      const { IdentityProjectionRepository } = requireService(
        './dist/integration/identity/identity-projection.repository',
      );
      const { IdentityProjectionRecoveryService } = requireService(
        './dist/integration/identity/identity-projection-recovery.service',
      );
      const db = await new ServiceDataSource({
        ...database.options,
        entities: [],
        migrations: [],
        schema: schemas[index + 1],
        extra: { options: `-c search_path=${schemas[index + 1]},public` },
      }).initialize();
      replicas.push(db);
      await db.query(`CREATE SCHEMA "${schemas[index + 1]}"`);
      // Existing application schemas, followed by the new projection migration.
      const optionsModule = requireService(`./dist/database/${name}-database.options`);
      const options = optionsModule[`${name === 'cart' ? 'Cart' : 'Order'}DatabaseOptions`].create(process.env);
      const migrations = await new ServiceDataSource({
        ...db.options,
        entities: options.entities,
        migrations: options.migrations,
      }).initialize();
      await migrations.runMigrations();
      await db.destroy();
      replicas[index] = migrations;
      process.env.CART_CURRENCY_CODE = 'RUB';
      const { AppModule: ServiceAppModule } = requireService('./dist/app.module');
      const module = await ServiceTest.createTestingModule({ imports: [ServiceAppModule] })
        .overrideProvider(ServiceDataSource)
        .useValue(migrations)
        .overrideProvider(ServiceConfig)
        .useValue(
          new ServiceConfig({
            ...process.env,
            AMQP_IDENTITY_SRV_COMMAND_QUEUE: brokerOptions.queue,
            AMQP_CART_SRV_COMMAND_QUEUE: `cart.commands.test.${suffix}`,
            AMQP_STORE_SRV_COMMAND_QUEUE: `store.commands.test.${suffix}`,
            PRODUCT_COMMAND_QUEUE: `product.commands.test.${suffix}`,
            AMQP_SHOP_SRV_COMMAND_QUEUE: `shop.commands.test.${suffix}`,
            AMQP_PAYMENT_SRV_COMMAND_QUEUE: `payment.commands.test.${suffix}`,
            AMQP_EVENTS_EXCHANGE: exchange,
            CART_BOOTSTRAP_ON_START: 'false',
            IDENTITY_PROJECTION_RECOVERY_INTERVAL_MS: 100,
            ORDER_WORKER_ENABLED: 'false',
            PAGINATION_TOKEN_SECRET: 'identity-projection-pagination-secret-32-chars',
          }),
        )
        .compile();
      const app = module.createNestApplication({ logger: false });
      app.connectMicroservice({
        transport: Transport.RMQ,
        options: {
          ...commandOptions,
          queue: `${name}.identity.test.${suffix}`,
          queueOptions: { durable: false, autoDelete: true },
          wildcards: true,
          noAck: false,
          exchange,
          exchangeType: 'topic',
        },
      });
      await app.init();
      await app.startAllMicroservices();
      apps.push(app);
      const receiver = app.get(IdentityProjectionRepository);
      receivers.push(receiver);
      const recovery = app.get(IdentityProjectionRecoveryService);
      recoveries.push(recovery);
      recovery.start();
      await recovery.recover();
      if (name === 'cart') {
        const { CartAdminQueryRepository } = requireService(
          './dist/api/v1/cart/repository/cart-admin-query.repository',
        );
        cartQueries = app.get(CartAdminQueryRepository);
      } else {
        const { OrderAdminQueryRepository } = requireService(
          './dist/order/management/repository/order-admin-query.repository',
        );
        orderQueries = app.get(OrderAdminQueryRepository);
      }
    }
    const shopUuid = randomUUID();
    cartId = randomUUID();
    orderId = randomUUID();
    await replicas[0].query('INSERT INTO carts(uuid,owner_uuid,shop_uuid) VALUES($1,$2,$3)', [
      cartId,
      customerUuid,
      shopUuid,
    ]);
    const checkout = randomUUID(),
      reservation = randomUUID();
    const snapshot = {
      cartUuid: cartId,
      ownerUuid: customerUuid,
      shop: { uuid: shopUuid, name: 'Fixture' },
      currencyCode: 'RUB',
      itemsTotal: '0.00',
      items: [
        {
          recordUuid: randomUUID(),
          offerUuid: randomUUID(),
          productUuid: randomUUID(),
          variantUuid: randomUUID(),
          productName: 'Fixture',
          variantName: 'Variant',
          article: null,
          imageUuid: null,
          clarifications: [],
          quantity: 1,
          unitPrice: { uuid: randomUUID(), value: '0.00', currencyCode: 'RUB' },
          subtotal: '0.00',
        },
      ],
    };
    await replicas[1].query(
      `INSERT INTO orders(uuid,owner_uuid,shop_uuid,cart_uuid,checkout_uuid,reservation_uuid,command_ids,snapshot)
      VALUES($1,$2,$3,$4,$5,$6,'{}',$7)`,
      [orderId, customerUuid, shopUuid, cartId, checkout, reservation, JSON.stringify(snapshot)],
    );
  }, 30000);

  afterAll(async () => {
    await relay?.onModuleDestroy();
    for (const recovery of recoveries) await recovery.onModuleDestroy();
    for (const app of apps) await app.close();
    await publisher?.close();
    await recoveryClient?.close();
    await sourceApp?.close();
    const { connect } = require('amqplib');
    const broker = await connect(commandOptions.urls[0]);
    const channel = await broker.createChannel();
    await channel.deleteQueue(`identity.snapshot.test.${suffix}`);
    await channel.deleteExchange(exchange);
    await channel.close();
    await broker.close();
    for (const [index, db] of [source, ...replicas].entries()) {
      if (!db) continue;
      if (!db.isInitialized) await db.initialize();
      await db.query(`DROP SCHEMA IF EXISTS "${schemas[index]}" CASCADE`);
      await db.destroy();
    }
  });

  it('bootstraps existing owners and staff without copying credentials', async () => {
    expect((await receivers[0].owners(replicas[0].manager, [customerUuid])).get(customerUuid)).toMatchObject({
      kind: 'user',
      user: { name: null, surname: null, patronymic: null },
    });
    expect((await receivers[0].owners(replicas[0].manager, [guestUuid])).has(guestUuid)).toBe(false);
    expect(
      (await replicas[0].query(`SELECT to_regclass('${schemas[1]}.staff_account_snapshot') name`))[0].name,
    ).toBeNull();
    expect((await receivers[1].staff(replicas[1].manager, [staffUuid])).get(staffUuid)).toMatchObject({
      user: { name: 'Staff' },
    });
    for (const db of replicas)
      expect((await db.query('SELECT count(*)::int count FROM customer_account_snapshot'))[0].count).toBe(106);
    expect(
      JSON.stringify(
        await replicas[1].query(
          'SELECT a.*,row_to_json(p) profile FROM customer_account_snapshot a LEFT JOIN customer_profile_snapshot p ON p.account_uuid=a.uuid',
        ),
      ),
    ).not.toMatch(/password_hash|secret_hash|fingerprint_hash|email|phone|login/);
  });

  it('exports only account metadata and profile data, preserving source login identifiers', async () => {
    const customer = await subjects.snapshot({ realm: 'customer', uuid: customerUuid });
    const staff = await subjects.snapshot({ realm: 'staff', uuid: staffUuid });
    expect(JSON.stringify([customer, staff])).not.toMatch(/email|phone|login|password/);
    expect((await source.query('SELECT login FROM customer_account WHERE uuid=$1', [customerUuid]))[0].login).toBe(
      'buyer@example.org',
    );
    expect((await source.query('SELECT login FROM staff_account WHERE uuid=$1', [staffUuid]))[0].login).toBe(
      'staff@example.org',
    );
    for (const [index, receiver] of receivers.entries()) {
      const uuid = randomUUID();
      const payload = {
        ...customer,
        uuid,
        version: '1',
        profile: null,
        email: 'private@example.org',
        phone: '+79991234567',
        login: 'private-login',
      };
      // Previously published schema 2 may still carry these fields. Never persist them.
      const previous = { ...event(payload), schemaVersion: 2 };
      expect(await receiver.apply(previous)).toBe('processed');
      const legacy = { ...event({ ...payload, version: '2' }), schemaVersion: 1 };
      expect(await receiver.apply(legacy)).toBe('parked');
      const rows = await replicas[index].query('SELECT payload FROM inbox_event WHERE event_uuid=ANY($1::uuid[])', [
        [previous.eventUuid, legacy.eventUuid],
      ]);
      expect(rows).toHaveLength(2);
      expect(JSON.stringify(rows)).not.toMatch(/email|phone|login|private/);
      expect(JSON.stringify((await receiver.owners(replicas[index].manager, [uuid])).get(uuid))).not.toMatch(
        /email|phone|login/,
      );
      await receiver.synchronize({ ...payload, version: '2' });
    }
  });

  it('removes login columns from already-applied local draft schemas and scrubs inbox payloads', async () => {
    for (const [index, db] of replicas.entries()) {
      await db.query(
        'ALTER TABLE customer_account_snapshot ADD COLUMN email varchar(256), ADD COLUMN phone varchar(16)',
      );
      await db.query("UPDATE customer_account_snapshot SET email='private@example.org',phone='+79991234567'");
      if (index === 1) {
        await db.query('ALTER TABLE staff_account_snapshot ADD COLUMN login varchar(256)');
        await db.query("UPDATE staff_account_snapshot SET login='private-login'");
      }
      const uuid = randomUUID();
      await db.query(
        `INSERT INTO inbox_event(event_uuid,producer,event_type,schema_version,aggregate_type,aggregate_uuid,aggregate_version,payload,status)
        VALUES($1,'identity_srv','identity.customer.updated.v1',2,'customer',$2,1,'{"email":"private@example.org","phone":"+79991234567","login":"private-login"}','ignored')`,
        [uuid, customerUuid],
      );
      const migration = db.migrations.find((item) => item.name === 'RemoveIdentityLoginData1797200000000')!;
      const runner = db.createQueryRunner();
      try {
        await migration.up(runner);
      } finally {
        await runner.release();
      }
      const columns = await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema=$1
        AND table_name IN ('customer_account_snapshot','staff_account_snapshot')`,
        [schemas[index + 1]],
      );
      expect(columns.map((item) => item.column_name)).not.toEqual(expect.arrayContaining(['email']));
      expect(columns.map((item) => item.column_name)).not.toEqual(expect.arrayContaining(['phone']));
      expect(columns.map((item) => item.column_name)).not.toEqual(expect.arrayContaining(['login']));
      expect((await db.query('SELECT payload FROM inbox_event WHERE event_uuid=$1', [uuid]))[0].payload).toEqual({});
    }
  });

  it('rolls back source data, version and shared outbox together', async () => {
    const before = await subjects.snapshot({ realm: 'customer', uuid: customerUuid });
    const [{ count }] = await source.query('SELECT count(*)::int count FROM outbox_event');
    await expect(
      source.transaction(async (manager) => {
        await manager.query("UPDATE customer_account SET login='rollback@example.org' WHERE uuid=$1", [customerUuid]);
        await subjects.changed(manager, 'customer', customerUuid);
        throw new Error('rollback fixture');
      }),
    ).rejects.toThrow('rollback fixture');
    expect(await subjects.snapshot({ realm: 'customer', uuid: customerUuid })).toEqual(before);
    expect((await source.query('SELECT count(*)::int count FROM outbox_event'))[0].count).toBe(count);
  });

  it('parks version gaps and recovers the authoritative snapshot without overwriting newer data', async () => {
    const id = randomUUID();
    const profiles = new CustomerProfileRepository(source, subjects);
    await profiles.save(
      Object.assign(new CustomerProfileModel(), { uuid: id, accountUuid: customerUuid, name: 'Buyer' }),
    );
    const latest = await subjects.snapshot({ realm: 'customer', uuid: customerUuid });
    const future = event({ ...latest, version: String(BigInt(latest.version) + BigInt(2)) });
    expect(await receivers[0].apply(future)).toBe('parked');
    await recoveries[0].recover();
    expect(
      (await replicas[0].query('SELECT name FROM customer_profile_snapshot WHERE account_uuid=$1', [customerUuid]))[0]
        .name,
    ).toBe('Buyer');
    const applied = event({
      ...latest,
      version: String(BigInt(latest.version) + BigInt(1)),
      profile: { ...(latest.profile as object), name: 'Newer' },
    });
    expect(await receivers[0].apply(applied)).toBe('processed');
    expect(await receivers[0].apply(applied)).toBe('ignored');
    await receivers[0].synchronize(latest);
    expect(
      (await replicas[0].query('SELECT name FROM customer_profile_snapshot WHERE account_uuid=$1', [customerUuid]))[0]
        .name,
    ).toBe('Newer');
    await replicas[0].query('DELETE FROM sync_issue');
    await replicas[0].query('DELETE FROM inbox_event');
    await replicas[0].query('UPDATE customer_account_snapshot SET source_version=1 WHERE uuid=$1', [customerUuid]);
    await receivers[0].synchronize(latest);
  });

  it('preserves bigint versions beyond JavaScript safe integer range', async () => {
    const snapshot = await subjects.snapshot({ realm: 'customer', uuid: customerUuid });
    const value = { ...snapshot, uuid: randomUUID(), profile: null, version: '9007199254740993' };
    for (const [index, receiver] of receivers.entries()) {
      await receiver.synchronize(value);
      expect(await receiver.apply(event({ ...value, version: '9007199254740994' }))).toBe('processed');
      expect(await receiver.apply(event(value))).toBe('ignored');
      expect(
        (
          await replicas[index].query('SELECT source_version FROM customer_account_snapshot WHERE uuid=$1', [
            value.uuid,
          ])
        )[0].source_version,
      ).toBe('9007199254740994');
    }
  });

  it('preserves source profile IDs and enforces local account/profile/order foreign keys', async () => {
    const snapshot = await subjects.snapshot({ realm: 'customer', uuid: customerUuid });
    const profile = snapshot.profile as { uuid: string; accountUuid: string };
    for (const [index, receiver] of receivers.entries()) {
      await receiver.synchronize(snapshot);
      const [stored] = await replicas[index].query(
        'SELECT uuid,account_uuid FROM customer_profile_snapshot WHERE account_uuid=$1',
        [customerUuid],
      );
      expect(stored).toEqual({ uuid: profile.uuid, account_uuid: customerUuid });
      await expect(
        replicas[index].query(
          `INSERT INTO customer_profile_snapshot(uuid,account_uuid,source_version) VALUES($1,$2,1)`,
          [randomUUID(), randomUUID()],
        ),
      ).rejects.toThrow('customer_profile_snapshot_account_fk');
      await expect(
        replicas[index].query(
          `INSERT INTO customer_profile_snapshot(uuid,account_uuid,source_version) VALUES($1,$2,1)`,
          [randomUUID(), customerUuid],
        ),
      ).rejects.toThrow('unique');
      await expect(
        replicas[index].query('DELETE FROM customer_account_snapshot WHERE uuid=$1', [customerUuid]),
      ).rejects.toThrow('foreign key');
      await expect(
        receiver.synchronize({ ...snapshot, profile: { ...profile, accountUuid: randomUUID() } }),
      ).rejects.toThrow('another account');
      await expect(receiver.synchronize({ ...snapshot, status: 'expired' })).rejects.toThrow(
        'Invalid Identity snapshot',
      );
      await expect(receiver.apply(event({ ...snapshot, version: '9223372036854775808' }))).rejects.toThrow(
        'bigint range',
      );
      expect(
        (
          await replicas[index].query('SELECT source_version FROM customer_account_snapshot WHERE uuid=$1', [
            customerUuid,
          ])
        )[0].source_version,
      ).toBe(snapshot.version);
    }
    await expect(
      replicas[0].query('UPDATE carts SET owner_uuid=$1 WHERE uuid=$2', [randomUUID(), cartId]),
    ).rejects.toThrow('carts_customer_account_fk');
    const [order] = await replicas[1].query('SELECT * FROM orders WHERE uuid=$1', [orderId]);
    const unknownCustomer = randomUUID();
    await expect(
      replicas[1].query(
        `INSERT INTO orders(uuid,owner_uuid,shop_uuid,cart_uuid,checkout_uuid,reservation_uuid,snapshot,command_ids) VALUES($1,$2,$3,$4,$5,$6,$7,'{}')`,
        [
          randomUUID(),
          unknownCustomer,
          order.shop_uuid,
          order.cart_uuid,
          randomUUID(),
          randomUUID(),
          JSON.stringify({ ...order.snapshot, ownerUuid: unknownCustomer }),
        ],
      ),
    ).rejects.toThrow('orders_customer_account_fk');
  });

  it('rolls back the whole projection when a profile write fails and removes absent profiles', async () => {
    const snapshot = await subjects.snapshot({ realm: 'customer', uuid: customerUuid });
    const first = randomUUID(),
      second = randomUUID(),
      profileId = randomUUID();
    for (const [index, receiver] of receivers.entries()) {
      const account = {
        ...snapshot,
        uuid: first,
        version: '1',
        profile: { uuid: profileId, accountUuid: first, name: 'First', surname: null, patronymic: null },
      };
      await receiver.synchronize(account);
      await replicas[index].query(
        `CREATE FUNCTION reject_profile_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.name='reject-fixture' THEN RAISE EXCEPTION 'fixture write rejected'; END IF; RETURN NEW; END $$`,
      );
      await replicas[index].query(
        `CREATE TRIGGER reject_profile_fixture BEFORE INSERT OR UPDATE ON customer_profile_snapshot FOR EACH ROW EXECUTE FUNCTION reject_profile_fixture()`,
      );
      try {
        await expect(
          receiver.synchronize({
            ...account,
            uuid: second,
            profile: { ...account.profile, uuid: randomUUID(), accountUuid: second, name: 'reject-fixture' },
          }),
        ).rejects.toThrow('fixture write rejected');
        expect(
          await replicas[index].query('SELECT uuid FROM customer_account_snapshot WHERE uuid=$1', [second]),
        ).toHaveLength(0);
      } finally {
        await replicas[index].query('DROP TRIGGER reject_profile_fixture ON customer_profile_snapshot');
        await replicas[index].query('DROP FUNCTION reject_profile_fixture()');
      }
      await receiver.synchronize({ ...account, version: '2', profile: null });
      expect(
        await replicas[index].query('SELECT uuid FROM customer_profile_snapshot WHERE account_uuid=$1', [first]),
      ).toHaveLength(0);
      // Equal-version authoritative recovery repairs the projection after migration.
      await receiver.synchronize({ ...account, version: '2' });
      expect(
        (await replicas[index].query('SELECT uuid FROM customer_profile_snapshot WHERE account_uuid=$1', [first]))[0]
          .uuid,
      ).toBe(profileId);
    }
  });

  it('recovers legacy events from Identity without inventing missing profile IDs', async () => {
    const uuid = randomUUID(),
      profileUuid = randomUUID();
    await new CustomerAccountRepository(source, subjects).save(
      Object.assign(new CustomerAccountModel(), { uuid, login: `${uuid}@example.org` }),
    );
    await new CustomerProfileRepository(source, subjects).save(
      Object.assign(new CustomerProfileModel(), { uuid: profileUuid, accountUuid: uuid, name: 'Legacy buyer' }),
    );
    const snapshot = await subjects.snapshot({ realm: 'customer', uuid });
    for (const [index, receiver] of receivers.entries()) {
      const { profile, ...account } = snapshot;
      const legacy = {
        ...event({ ...account, name: 'Legacy buyer', surname: null, patronymic: null }),
        schemaVersion: 1,
      };
      expect(await receiver.apply(legacy)).toBe('parked');
      expect(
        await replicas[index].query('SELECT uuid FROM customer_account_snapshot WHERE uuid=$1', [uuid]),
      ).toHaveLength(0);
      await recoveries[index].recover();
      expect(
        (
          await replicas[index].query('SELECT uuid,account_uuid FROM customer_profile_snapshot WHERE account_uuid=$1', [
            uuid,
          ])
        )[0],
      ).toEqual({ uuid: profileUuid, account_uuid: uuid });
      expect(
        (await replicas[index].query('SELECT status FROM inbox_event WHERE event_uuid=$1', [legacy.eventUuid]))[0]
          .status,
      ).toBe('ignored');
    }
  });

  it('uses the shared relay to deliver real RabbitMQ updates to both services', async () => {
    const profile = await source.getRepository(StaffProfileModel).findOneByOrFail({ accountUuid: staffUuid });
    profile.name = 'Updated staff';
    await new StaffProfileRepository(source, subjects).save(profile);
    const customer = await source.getRepository(CustomerProfileModel).findOneByOrFail({ accountUuid: customerUuid });
    customer.name = 'Updated buyer';
    await new CustomerProfileRepository(source, subjects).save(customer);
    publisher = ClientProxyFactory.create({
      transport: Transport.RMQ,
      options: {
        ...commandOptions,
        queue: '',
        queueOptions: { durable: false, autoDelete: true },
        persistent: true,
        wildcards: true,
        exchange,
        exchangeType: 'topic',
      },
    });
    const options = { ...IDENTITY_OUTBOX_OPTIONS, publishIntervalMs: 100 };
    relay = new OutboxRelayService(publisher, options, new OutboxRepository(source, options), new ConfigService({}));
    relay.onModuleInit();
    const until = Date.now() + 10000;
    let applied = false;
    while (Date.now() < until) {
      const owners = await Promise.all(
        receivers.map((receiver, index) => receiver.owners(replicas[index].manager, [customerUuid])),
      );
      const staff = await receivers[1].staff(replicas[1].manager, [staffUuid]);
      if (
        owners.every((owner) => owner.get(customerUuid)?.user?.name === 'Updated buyer') &&
        staff.get(staffUuid)?.user?.name === 'Updated staff'
      ) {
        applied = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(applied).toBe(true);
    expect(
      (await source.query("SELECT count(*)::int count FROM outbox_event WHERE status<>'published'"))[0].count,
    ).toBe(0);
    await relay.onModuleDestroy();
    await publisher.close();
  });

  it('builds Cart and Order answers entirely from local projections while Identity is offline', async () => {
    await recoveryClient.close();
    await sourceApp.close();
    const cart = await cartQueries.getByUuid(replicas[0].manager, cartId);
    expect(cart.owner).toMatchObject({ user: { name: 'Updated buyer' } });
    const order = await orderQueries.detail(orderId);
    expect(order.owner).toMatchObject({ user: { name: 'Updated buyer' } });
    const { uuid } = await source.getRepository(StaffAccountModel).findOneByOrFail({ uuid: staffUuid });
    await replicas[1].query(
      `INSERT INTO order_operation(uuid,order_uuid,kind,status,actor_uuid,actor_type,reason,amount,items,next_items,next_total,next_status,step,stock_command_uuid,refund_uuid)
      VALUES($1,$2,'cancel','completed',$3,'staff','fixture','0.00','[]','[]',0,'cancelled','done',$4,$5)`,
      [randomUUID(), orderId, uuid, randomUUID(), randomUUID()],
    );
    const receipt = await orderQueries.operationResult(orderId);
    await replicas[1].query('UPDATE orders SET version=version+1 WHERE uuid=$1', [orderId]);
    const enriched = await orderQueries.withIdentity(receipt);
    expect(enriched.version).toBe(receipt.version);
    expect(enriched.operations[0].actor.user.name).toBe('Updated staff');
    const detail = await orderQueries.detail(orderId);
    expect(detail.operations[0].actor).toMatchObject({ user: { name: 'Updated staff' } });
    const list = await orderQueries.list({ limit: 50 });
    expect(list.items.find((item: any) => item.uuid === orderId).owner).toMatchObject({
      user: { name: 'Updated buyer' },
    });
  });
});
