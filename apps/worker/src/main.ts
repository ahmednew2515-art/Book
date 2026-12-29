import { PgBoss } from 'pg-boss';
import { createDb, loadEnv, requireEnv, bookingToken } from '@booking/db';
import { MAX_ATTEMPTS, dueMessages, maintenance, sendMessage } from './jobs';
import { providerFromEnv } from './providers';

loadEnv();
bookingToken('check');
const url = requireEnv('DATABASE_URL');
const provider = providerFromEnv();
const { db, close } = createDb(url, 5);
const boss = new PgBoss(url);
boss.on('error', (e) => console.error('pg-boss', e.message));
await boss.start();

// exclusive: مفيش أكتر من job لنفس الرسالة في نفس الوقت
await boss.createQueue('send-message', { policy: 'exclusive', retryLimit: MAX_ATTEMPTS, retryDelay: 30, retryBackoff: true });
await boss.createQueue('maintenance', { policy: 'stately' });
await boss.work<{ id: string }>('send-message', { batchSize: 1, pollingIntervalSeconds: 1, localConcurrency: 3 }, async ([job]) => {
  await sendMessage(db, provider, job!.data.id);
});
await boss.work('maintenance', async () => {
  await maintenance(db);
});
await boss.schedule('maintenance', '* * * * *');
await boss.send('maintenance', {});

let busy = false;
const timer = setInterval(() => {
  if (busy) return;
  busy = true;
  dueMessages(db)
    .then(async (ids) => {
      for (const id of ids) await boss.send('send-message', { id }, { singletonKey: id });
    })
    .catch((e: Error) => console.error('dispatch', e.message))
    .finally(() => (busy = false));
}, 2000);

console.log(`worker: started (${process.env.WHATSAPP_PROVIDER ?? 'log'})`);
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    clearInterval(timer);
    void boss.stop({ graceful: true, timeout: 10_000 }).then(close).then(() => process.exit(0));
  });
}
