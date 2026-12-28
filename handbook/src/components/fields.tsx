import { Fragment } from 'react';
type F = [name: string, label: string, type?: string];
const Fields = ({ list, v }: { list: F[]; v: Record<string, any> }) => list.map(([n, l, t]) => <Fragment key={n}>
  <label>{l}<input name={n} type={t ?? 'text'} defaultValue={v[n] ?? ''} maxLength={300} /></label>
  {n === 'birth_date' && <label className="check"><input type="checkbox" name="birth_lunar" defaultChecked={v.birth_lunar} /><span>음력입니다</span></label>}</Fragment>);
export const Basic = ({ v }: { v: any }) => <Fields v={v} list={[['name_hanja', '한자 이름'], ['name_en', '영문 이름'], ['birth_date', '생년월일', 'date'], ['email', '이메일', 'email']]} />;
export const Work = ({ v }: { v: any }) => <Fields v={v} list={[['company', '사업장'], ['industry', '업종'], ['work_address', '사업장 주소'], ['work_phone', '사업장 전화', 'tel'], ['work_fax', '팩스', 'tel']]} />;
export const HomeF = ({ v }: { v: any }) => <Fields v={v} list={[['home_address', '집 주소'], ['home_phone', '집 전화', 'tel']]} />;
export { Fields };
