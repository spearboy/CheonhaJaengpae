import { Suspense, lazy, useState } from 'react';
import { GameScreen } from './ui/Game';
import { Title } from './ui/Title';
import { getGame } from './ui/store';

const Lab = lazy(() => import('./ui/Lab'));

export default function App() {
  const [screen, setScreen] = useState<'title' | 'game'>(getGame() ? 'game' : 'title');
  if (new URLSearchParams(location.search).has('lab')) return <Suspense fallback={null}><Lab /></Suspense>; // 3D 확인용
  return screen === 'title' ? <Title onStart={() => setScreen('game')} /> : <GameScreen onExit={() => setScreen('title')} />;
}
