// 연습용 클럽을 개발용 DB에 다시 넣는다. 내용은 demo.sql 에 있다.
import { readFileSync } from 'node:fs';
import { config } from 'dotenv';
import pg from 'pg';
config({ path: '.env.local', quiet: true });
if (!/127\.0\.0\.1|localhost/.test(process.env.DB_URL ?? '')) throw new Error('개발용 DB에서만 쓴다');
const db = new pg.Client({ connectionString: process.env.DB_URL });

(async () => {
  await db.connect();
  await db.query(`delete from auth.users where phone like '821000001%'`);
  await db.query(`delete from public.clubs where name = '한빛라이온스클럽'`);
  await db.query(`delete from public.people p where not exists (select 1 from public.memberships m where m.person_id = p.id)`);
  await db.query(readFileSync('scripts/demo.sql', 'utf8'));
  console.log(JSON.stringify((await db.query(`select current_setting('demo.token') as token`)).rows[0]));
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
