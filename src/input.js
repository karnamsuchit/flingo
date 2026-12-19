// Unified input: Space / click / tap = press. P / Esc = pause. Blur / hidden tab = pause.
export function makeDeduper(ms) {
  let last = -Infinity;
  return (now) => { if (now - last < ms) return false; last = now; return true; };
}

export function keyAction(e) {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.code === 'Space') return 'press';
  if (e.code === 'KeyP' || e.code === 'Escape') return 'pause';
  if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') return 'mute';
  return null;
}

export function createInput({ canvas, onPress, onPause, onHide, onMute }) {
  const ok = makeDeduper(50);
  const stop = (e) => e.preventDefault();
  window.addEventListener('keydown', (e) => {
    const a = keyAction(e);
    if (e.code === 'Space') e.preventDefault(); // no page scroll
    if (a === 'press' && ok(performance.now())) onPress(null);
    else if (a === 'pause') onPause();
    else if (a === 'mute' && onMute) onMute();
  });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!ok(performance.now())) return;
    const r = canvas.getBoundingClientRect();
    onPress({ x: e.clientX - r.left, y: e.clientY - r.top });
  });
  // block scroll, pinch-zoom and context menu on touch devices
  for (const t of ['touchstart', 'touchmove', 'touchend']) canvas.addEventListener(t, stop, { passive: false });
  for (const t of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) document.addEventListener(t, stop);
  window.addEventListener('blur', onHide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) onHide(); });
}
