import postgres from 'postgres';
import { createDb } from '@booking/db';
import { seedDemo } from '@booking/db/seed';
import { resetTestDb } from '@booking/db/testing';
import { DATABASE_URL, PASSWORD, SERVER_ENV } from './env';

Object.assign(process.env, SERVER_ENV);
const url = new URL(DATABASE_URL);
const name = url.pathname.slice(1);
url.pathname = '/postgres';
const admin = postgres(url.toString(), { max: 1, onnotice: () => {} });
if (!(await admin`select 1 from pg_database where datname = ${name}`).length) await admin.unsafe(`create database "${name}"`);
await admin.end();
await resetTestDb(DATABASE_URL);
const { db, close } = createDb(DATABASE_URL, 2);
await seedDemo(db, { password: PASSWORD, slug: 'beit-nour' });
await close();
