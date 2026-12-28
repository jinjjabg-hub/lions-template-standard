// 클럽 자료(윤리강령, 헌장, 규정)를 한꺼번에 넣는다. 제목이 같으면 바꾼다.
// 쓰는 법: npx tsx scripts/load-docs.ts <클럽 이름> <자료.json>   자료 파일은 저장소에 올리지 않는다.
import { readFileSync } from 'node:fs';
import { config } from 'dotenv';
import pg from 'pg';
config({ path: '.env.local', quiet: true });
(async () => {
  const [, , name, file] = process.argv, docs = JSON.parse(readFileSync(file, 'utf8')) as { category: string; title: string; body: string; sort: number }[];
  const db = new pg.Client({ connectionString: process.env.DB_URL }); await db.connect();
  const club = (await db.query('select id from public.clubs where name=$1', [name])).rows[0]?.id;
  if (!club) throw new Error('그 이름의 클럽이 없습니다.');
  await db.query('begin');
  for (const d of docs) {
    await db.query('delete from public.club_documents where club_id=$1 and title=$2', [club, d.title]);
    await db.query('insert into public.club_documents(club_id,category,title,body,sort) values ($1,$2,$3,$4,$5)', [club, d.category, d.title, d.body, d.sort]);
  }
  await db.query('commit'); await db.end(); console.log(`${docs.length}개를 넣었습니다.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
