import { Form } from '@/components/client';
import { saveEvent } from '@/app/actions';
import { toInput } from '@/lib/text';
export const EventForm = ({ e }: { e?: any }) => <Form action={saveEvent} submit={e?.id ? '저장하기' : '행사 만들기'}>{e?.id && <input type="hidden" name="id" value={e.id} />}
  <label>행사 이름<input name="title" defaultValue={e?.title} maxLength={100} placeholder="예: 1월 월례회" required /></label>
  <label>날짜와 시간<input name="starts_at" type="datetime-local" defaultValue={e?.starts_at && toInput(e.starts_at)} required /></label>
  <label>장소<input name="place" defaultValue={e?.place ?? ''} maxLength={200} /></label>
  <label>안내 글<textarea name="body" defaultValue={e?.body ?? ''} maxLength={5000} placeholder="회비, 복장, 주차 안내 등" /></label>
  <label>답변 마감 날짜 (비워 두면 시작할 때까지)<input name="answer_until" type="date" defaultValue={e?.answer_until ?? ''} /></label>
  {!e?.id && <label className="check"><input type="checkbox" name="push" defaultChecked /><span>만들면서 회원에게 앱 알림 보내기</span></label>}</Form>;
