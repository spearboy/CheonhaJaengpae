// 나중에 불러오는 화면(3D 무대·액션 전투)을 감싼다.
// 새 버전이 배포되면 예전 페이지가 찾는 파일(assets/Stage3D-옛해시.js)이 사라져 불러오기가 실패한다.
// 그때 앱 전체가 멈추지 않도록 잡아서 onFail로 대체 화면(2D 무대·턴제 전투)으로 넘기고, 새로고침을 안내한다.
import { Component, type ReactNode } from 'react';
import { toast } from './store';

let warned = false;
/** 새 버전 안내는 한 번만 */
function warnStaleBuild() {
  if (warned) return;
  warned = true;
  toast('게임이 새 버전으로 바뀌었다. 저장한 뒤 새로고침(F5)하면 3D 화면이 돌아온다', 'warn');
}

interface Props { children: ReactNode; onFail: () => void }
export class LoadGuard extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) {
    console.warn('화면 모듈을 불러오지 못해 대체 화면으로 넘어간다', e);
    warnStaleBuild();
    this.props.onFail();
  }
  render() { return this.state.failed ? null : this.props.children; }
}
