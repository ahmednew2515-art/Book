import { loadEnv, requireEnv } from '@booking/db';
import { resetTestDb } from '@booking/db/testing';

export default async function () {
  loadEnv();
  await resetTestDb(requireEnv('TEST_DATABASE_URL'));
}
