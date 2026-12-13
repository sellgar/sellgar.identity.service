import { OutboxModuleOptions } from '@sellgar/outbox';

export const IDENTITY_OUTBOX_OPTIONS: OutboxModuleOptions = {
  producer: 'identity_srv',
  eventClientToken: 'IDENTITY_EVENTS',
  aggregateIdField: 'aggregateUuid',
  storage: { aggregateIdColumn: 'aggregate_uuid', hasProducerColumn: false, exhaustedStatus: 'dead' },
};
