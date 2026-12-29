import { parseArgs } from 'node:util';
import { createDb } from '../client';
import { loadEnv, requireEnv } from '../env';
import { createVenue } from '../venue';

loadEnv();
const { values } = parseArgs({ args: process.argv.slice(2).filter((a) => a !== '--'), options: { slug: { type: 'string' }, name: { type: 'string' }, owner: { type: 'string' } } });
if (!values.slug || !values.name || !values.owner) {
  console.error('الاستخدام: pnpm venue:create --slug beit-nour --name "بيت نور" --owner "اسم صاحبة المكان"');
  process.exit(1);
}
const { db, close } = createDb(requireEnv('DATABASE_URL'), 1);
try {
  const r = await createVenue(db, { slug: values.slug, name: values.name, ownerName: values.owner });
  console.log(`تم إنشاء المكان. لينك دعوة صاحبة المكان (مرة واحدة، 7 أيام):\n${r.inviteUrl}`);
} finally {
  await close();
}
