// 타이틀의 계정 칸: 아이디·비밀번호로 로그인/가입, 동기화 상태
import { useState } from 'react';
import { cloud, signIn, signOut, signUp, useCloud } from '../cloud/cloud';
import { Icon } from './Icon';
import { ask } from './dialog';
import { toast } from './store';

const timeText = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });

export function CloudPanel({ onSync }: { onSync: () => void }) {
  const c = useCloud();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!c.configured) return null;
  if (!c.ready) return <div className="card cloud-card small muted"><Icon name="clock" size={14} /> 로그인 확인 중…</div>;

  if (c.user) {
    const state = c.status === 'syncing' ? '맞추는 중…'
      : c.status === 'error' ? `동기화 실패: ${c.error}`
      : c.lastSync ? `동기화됨 ${timeText(c.lastSync)}` : '연결됨';
    return (
      <div className="card cloud-card">
        <div className="cloud-row">
          <Icon name="user" size={16} />
          <div className="grow"><b>{c.user.name}</b> <span className="small muted" role="status">{state}</span>
            {c.held.size > 0 && <div className="small" style={{ color: 'var(--danger)' }}>고르지 않은 충돌이 있어 일부 슬롯은 올리지 않고 있다</div>}
          </div>
          <button className="btn sm ghost" disabled={c.status === 'syncing'} onClick={onSync}><Icon name="clock" size={14} /> 지금 맞추기</button>
          <button className="btn sm ghost" onClick={async () => {
            if (!(await ask('이 브라우저의 저장은 그대로 남는다. 다시 로그인하면 이어서 맞춘다.', { title: '로그아웃', ok: '로그아웃' }))) return;
            await signOut();
            toast('로그아웃했다', 'info');
          }}><Icon name="exit" size={14} /> 로그아웃</button>
        </div>
      </div>
    );
  }

  const run = async (kind: 'in' | 'up') => {
    setBusy(true); setErr(null);
    const e = kind === 'in' ? await signIn(id, pw) : await signUp(id, pw);
    setBusy(false);
    if (e) { setErr(e); return; }
    setPw(''); setOpen(false);
    toast(kind === 'in' ? '로그인했다' : `가입했다. 어느 브라우저에서든 ${cloud.user?.name ?? id}(으)로 이어 할 수 있다`, 'good');
  };

  return (
    <div className="card cloud-card">
      <div className="cloud-row">
        <Icon name="user" size={16} />
        <span className="grow small muted">로그인하면 어느 브라우저에서든 같은 저장으로 이어 한다</span>
        {!open && <button className="btn sm" onClick={() => setOpen(true)}>로그인 / 가입</button>}
      </div>
      {open && (
        <form className="cloud-form" onSubmit={(e) => { e.preventDefault(); void run('in'); }}>
          <input type="text" autoComplete="username" placeholder="아이디 (영문 소문자·숫자·_ 3~20자)" aria-label="아이디" value={id} maxLength={20} onChange={(e) => setId(e.target.value)} />
          <input type="password" autoComplete="current-password" placeholder="비밀번호 (6자 이상)" aria-label="비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} />
          {err && <p className="small cloud-err" role="alert">{err}</p>}
          <div className="cloud-row">
            <button type="submit" className="btn" disabled={busy}>로그인</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => void run('up')}>새로 가입</button>
            <button type="button" className="btn sm ghost" onClick={() => { setOpen(false); setErr(null); }}>닫기</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>이메일 없이 아이디로만 가입한다. 비밀번호를 잊으면 되찾을 수 없다.</p>
        </form>
      )}
    </div>
  );
}
