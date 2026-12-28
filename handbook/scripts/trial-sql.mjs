// 시험용 Supabase의 SQL Editor에 한 번에 붙여 넣을 파일을 만든다: node scripts/trial-sql.mjs <저장할 파일>
// 자료 구조와 지어낸 회원만 들어간다. 중간에 오류가 나면 아무것도 남지 않는다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const dir = 'supabase/migrations/', files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
writeFileSync(process.argv[2], ['-- 회원수첩 시험용. 빈 프로젝트에 한 번만 실행한다.', 'begin;', ...files.map((f) => `-- ${f}\n${readFileSync(dir + f, 'utf8')}`), `select set_config('demo.all_joined', 'on', false);`, readFileSync('scripts/demo.sql', 'utf8'), 'commit;',
  `select '모두 넣었습니다. 회원 ' || count(*) || '명' as "결과" from public.memberships;`, ''].join('\n'));
