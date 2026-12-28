// 개발용 Supabase의 주소와 열쇠를 .env.local 에 적는다 (이 파일은 저장소에 올리지 않는다)
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const s = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
writeFileSync('.env.local', `NEXT_PUBLIC_SUPABASE_URL=${s.API_URL}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${s.PUBLISHABLE_KEY}\nSUPABASE_SECRET_KEY=${s.SECRET_KEY}\nDB_URL=${s.DB_URL}\n`);
