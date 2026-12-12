import { Suspense, lazy, useState } from 'react';
import { initCloud } from './cloud/cloud';
import { GameScreen } from './ui/Game';
import { Title } from './ui/Title';
import { getGame, toast } from './ui/store';
import { AskHost, ToastHost } from './ui/dialog';

void initCloud(toast); // 저장된 로그인 확인 (설정이 없으면 아무것도 안 한다)

const Lab = lazy(() => import('./ui/Lab'));
const EmblemSheet = lazy(() => import('./ui/EmblemSheet'));

export default function App() {
  const [screen, setScreen] = useState<'title' | 'game'>(getGame() ? 'game' : 'title');
  if (new URLSearchParams(location.search).has('emblems')) return <Suspense fallback={null}><EmblemSheet /></Suspense>;
  if (new URLSearchParams(location.search).has('lab')) return <Suspense fallback={null}><Lab /></Suspense>; // 3D 확인용
  return (
    <>
      {screen === 'title' ? <Title onStart={() => setScreen('game')} /> : <GameScreen onExit={() => setScreen('title')} />}
      <ToastHost />
      <AskHost />
    </>
  );
}
