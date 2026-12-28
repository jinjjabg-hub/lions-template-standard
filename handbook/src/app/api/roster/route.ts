import { AppError, call, whoami } from '@/lib/supabase';
import { writeTable, xlsxResponse } from '@/lib/excel';
import { fmtPhone } from '@/lib/text';
// POST로만 받는다. 링크를 미리 읽는 것만으로 명단이 나가거나 기록이 남지 않게.
export async function POST() {
  const club = (await whoami()).clubs[0];
  try {
    const rows = await call<Record<string, string | null>[]>('export_roster', { p_club: club?.id });
    const cols: [string, string][] = [['name', '이름'], ['phone', '휴대폰'], ['title', '직책'], ['member_type', '회원 구분'], ['joined_on', '입회일'], ['company', '사업장'], ['industry', '업종'], ['email', '이메일']];
    return xlsxResponse(await writeTable('명단', cols.map((c) => c[1]), rows.map((r) => cols.map(([k]) => (k === 'phone' ? fmtPhone(r[k]) : r[k] ?? '')))), `${club.name} 명단.xlsx`);
  } catch (e) { if (e instanceof AppError) return new Response(e.message, { status: 403 }); throw e; }
}
