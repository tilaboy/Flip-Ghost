// Input mapping for Flip Ghost: keys, pointer taps and tab visibility.
// Maps browser events to callbacks. It never reads or changes engine state.
// The caller decides what each callback means in the current game mode.
//
// Keys: Space and ArrowUp flip, except Space restarts in gameover. P uses the superpower, M toggles sound.
// Escape and Enter depend on the game mode, which the caller reports through
// getMode(): playing pauses, paused resumes, gameover restarts (Enter only).
// A pointer down on the canvas flips. Hiding the tab calls onPause.

const FLIP_KEYS = new Set(['Space', 'ArrowUp']);

/**
 * Attaches input listeners. Returns a function that removes them all.
 * @param {object} env
 * @param {EventTarget} env.keyTarget where key events are listened for (the window)
 * @param {EventTarget} [env.pointerTarget] element that flips on pointer down (the canvas)
 * @param {Document} [env.doc] document, for visibilitychange
 * @param {() => string} [env.getMode] returns the current mode: ready, playing, paused or gameover.
 *   Escape and Enter need it to know whether to pause, resume or restart. Without it they do nothing.
 * @param {{
 *   onFlip?: () => void,
 *   onPower?: () => void,
 *   onPause?: () => void,
 *   onResume?: () => void,
 *   onRestart?: () => void,
 *   onMute?: () => void,
 * }} handlers callbacks; any that is missing is skipped
 * @returns {() => void} dispose function
 */
export function attachInput({ keyTarget, pointerTarget = null, doc = null, getMode = null }, handlers = {}) {
  const call = (name) => {
    const fn = handlers[name];
    if (typeof fn === 'function') fn();
  };

  const mode = () => (typeof getMode === 'function' ? getMode() : null);

  // playing pauses and paused resumes. Other modes do nothing.
  function pauseOrResume() {
    const m = mode();
    if (m === 'playing') call('onPause');
    else if (m === 'paused') call('onResume');
  }

  function onKeyDown(e) {
    // Focused buttons already turn Space and Enter into clicks. Do not also act on them.
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
    // Holding a key repeats keydown. Act once per press.
    if (e.repeat) return;

    // Space restarts from gameover. Every other mode, and ArrowUp, flip.
    if (e.code === 'Space' && mode() === 'gameover') {
      e.preventDefault();
      call('onRestart');
      return;
    }
    if (FLIP_KEYS.has(e.code)) {
      e.preventDefault();
      call('onFlip');
      return;
    }
    switch (e.code) {
      case 'KeyP':
        call('onPower');
        break;
      case 'Escape':
        pauseOrResume();
        break;
      case 'Enter':
        if (mode() === 'gameover') call('onRestart');
        else pauseOrResume();
        break;
      case 'KeyM':
        call('onMute');
        break;
      default:
        break;
    }
  }

  function onPointerDown() {
    call('onFlip');
  }

  function onVisibilityChange() {
    if (doc && doc.hidden) call('onPause');
  }

  keyTarget?.addEventListener?.('keydown', onKeyDown);
  pointerTarget?.addEventListener?.('pointerdown', onPointerDown);
  doc?.addEventListener?.('visibilitychange', onVisibilityChange);

  return function dispose() {
    keyTarget?.removeEventListener?.('keydown', onKeyDown);
    pointerTarget?.removeEventListener?.('pointerdown', onPointerDown);
    doc?.removeEventListener?.('visibilitychange', onVisibilityChange);
  };
}
