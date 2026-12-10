import { useState } from 'react';
import { GameScreen } from './ui/Game';
import { Title } from './ui/Title';
import { getGame } from './ui/store';

export default function App() {
  const [screen, setScreen] = useState<'title' | 'game'>(getGame() ? 'game' : 'title');
  return screen === 'title' ? <Title onStart={() => setScreen('game')} /> : <GameScreen onExit={() => setScreen('title')} />;
}
