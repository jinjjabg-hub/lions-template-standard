'use client';
export default ({ reset }: { reset: () => void }) => <div className="card"><h1>화면을 열지 못했습니다</h1><p>잠시 뒤에 다시 해 주세요. 계속되면 총무에게 알려 주세요.</p><button className="full" onClick={reset}>다시 열기</button></div>;
