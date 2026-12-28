// 개발용 Supabase의 주소와 열쇠를 .env.local 에 적는다 (이 파일은 저장소에 올리지 않는다)
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateVAPIDKeys } from 'web-push';
const s = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
// 알림 열쇠가 바뀌면 이미 켠 알림이 모두 끊기므로, 있으면 그대로 쓴다
const old = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '', had = (k) => old.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1];
const made = generateVAPIDKeys(), keep = had('VAPID_PUBLIC_KEY') && had('VAPID_PRIVATE_KEY');
writeFileSync('.env.local', `NEXT_PUBLIC_SUPABASE_URL=${s.API_URL}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${s.PUBLISHABLE_KEY}\nSUPABASE_SECRET_KEY=${s.SECRET_KEY}\nDB_URL=${s.DB_URL}\nVAPID_PUBLIC_KEY=${keep ? had('VAPID_PUBLIC_KEY') : made.publicKey}\nVAPID_PRIVATE_KEY=${keep ? had('VAPID_PRIVATE_KEY') : made.privateKey}\nVAPID_SUBJECT=mailto:admin@example.com\n`);
