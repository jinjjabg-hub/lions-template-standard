export const fmtPhone = (p?: string | null) => (p ?? '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
/** 한 번에 올릴 수 있는 파일 크기. 서버(Vercel)가 4.5MB까지 받는다 */
export const MAX_FILE = 4_000_000;
/** 시각이 붙어 있으면 한국 날짜로 바꾼다 */
export const fmtDate = (d?: string | null) => (d ? (d.length > 10 ? toInput(d) : d).slice(0, 10).replaceAll('-', '. ') : '');
export const fmtTime = (d: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d));
const part = (o: Intl.DateTimeFormatOptions, d: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', ...o }).format(new Date(d));
/** 1월 18일 (월) 오후 6:30. 올해가 아니면 연도를 붙인다 */
export const fmtWhen = (d: string) => (part({ year: 'numeric' }, d) === part({ year: 'numeric' }, new Date().toISOString()) ? '' : part({ year: 'numeric' }, d) + ' ')
  + `${part({ month: 'long', day: 'numeric' }, d)} (${part({ weekday: 'short' }, d)}) ${part({ hour: 'numeric', minute: '2-digit' }, d)}`;
/** 날짜 칸에 넣을 한국 시간 값 */
export const toInput = (d: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d)).replace(' ', 'T');
export const today = () => toInput(new Date().toISOString()).slice(0, 10);
export const won = (n: number) => n.toLocaleString('ko-KR') + '원';
export const KINDS = { notice: '공지', family: '경조사', service: '봉사' } as const;
export const toIntl = (p: string) => '+82' + p.replace(/\D/g, '').replace(/^82/, '').replace(/^0/, '');
export const isMobile = (p: string) => /^01[016789]\d{7,8}$/.test(p.replace(/\D/g, ''));

export const SCOPES = { private: '비공개', club: '우리 클럽', linked: '연결 클럽', district: '지구 전체' } as const;
export type Scope = keyof typeof SCOPES;
export const ITEMS: Record<string, string> = {
  name: '이름과 직책', photo: '사진', phone: '휴대폰 번호', business: '사업장과 업종', email: '이메일', birthday: '생일 (월·일만)', home: '집 주소와 집 전화', spouse: '배우자 이름, 번호, 사진',
};
export const ROLES = { president: '회장', secretary: '총무', treasurer: '재무' } as const;
export const MEMBER_TYPES = ['정회원', '자유회원', '명예회원', '우대회원', '평생회원', '원로회원'];
export const TITLES = ['회장', '직전회장', '제1부회장', '제2부회장', '제3부회장', '총무', '재무', '라이온테마', '테일튀스터', '부총무', '부재무', '감사', '이사', '고문', '위원장', '위원'];
export const ACTIONS: Record<string, string> = {
  view_private: '비공개 항목까지 열어 봄', edit_member: '회원 정보 고침', add_member: '회원 더함', withdraw: '퇴회 처리', restore: '퇴회 되돌림', erase: '완전 삭제',
  unlink_account: '로그인 끊음', create_invite: '초대 링크 만듦', revoke_invites: '초대 링크 닫음', approve_signup: '가입 승인', reject_signup: '가입 거절',
  add_position: '임원 넣음', remove_position: '임원 뺌', grant_role: '관리 권한 줌', revoke_role: '관리 권한 뺌', import_members: '명단 올림', set_photo: '회원 사진 올림', set_spouse: '배우자 이름과 사진 올림', export_roster: '명단 내려받음', edit_club: '클럽 정보 고침',
  add_event: '행사 만듦', edit_event: '행사 고침', cancel_event: '행사 취소', reopen_event: '행사 취소 되돌림', remove_event: '행사 지움',
  add_notice: '소식 씀', edit_notice: '소식 고침', remove_notice: '소식 지움',
  add_dues: '회비 청구', add_payment: '회비 받음', remove_payment: '회비 받은 기록 지움', remove_charge: '회비 청구 지움',
  start_term: '새 회기 준비 시작', copy_officers: '지난 임원 가져옴', edit_term: '회기 정보 고침',
};
