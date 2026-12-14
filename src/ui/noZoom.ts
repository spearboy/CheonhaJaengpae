// 모바일에서 화면 확대 막기
// - 안드로이드 크롬: index.html 뷰포트의 maximum-scale=1, user-scalable=no 로 손가락 확대가 막힌다
// - iOS 사파리: 접근성 때문에 user-scalable=no 를 무시하므로, 두 손가락 제스처(gesture*)를 직접 막는다
// - 두 번 탭 확대: CSS touch-action: manipulation (index.css)
export function blockZoom() {
  const stop = (e: Event) => e.preventDefault();
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, stop, { passive: false });
  // iOS 사파리 두 손가락 핀치가 gesture 이벤트를 건너뛰는 경우 대비: 확대 비율이 바뀌는 touchmove만 막는다 (두 손가락 조작 자체는 그대로 전달된다)
  document.addEventListener('touchmove', (e) => {
    const scale = (e as TouchEvent & { scale?: number }).scale;
    if (scale !== undefined && scale !== 1) e.preventDefault();
  }, { passive: false });
}
