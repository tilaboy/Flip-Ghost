// Input mapping for Flip Ghost: keys, pointer taps and tab visibility.
// Maps browser events to callbacks. It never reads or changes engine state.
// The caller decides what each callback means in the current game mode.
//
// Keys: Space and ArrowUp flip, P uses the superpower, Escape pauses,
// Enter resumes or restarts (the caller decides which), M toggles sound.
// A pointer down on the canvas flips. Hiding the tab calls onPause.

const FLIP_KEYS = new Set(['Space', 'ArrowUp']);

/**
 * Attaches input listeners. Returns a function that removes them all.
 * @param {object} env
 * @param {EventTarget} env.keyTarget where key events are listened for (the window)
 * @param {EventTarget} [env.pointerTarget] element that flips on pointer down (the canvas)
 * @param {Document} [env.doc] document, for visibilitychange
 * @param {{
 *   onFlip?: () => void,
 *   onPower?: () => void,
 *   onPause?: () => void,
 *   onRestart?: () => void,
 *   onMute?: () => void,
 * }} handlers callbacks; any that is missing is skipped
 * @returns {() => void} dispose function
 */
export function attachInput({ keyTarget, pointerTarget = null, doc = null }, handlers = {}) {
  const call = (name) => {
    const fn = handlers[name];
    if (typeof fn === 'function') fn();
  };

  function onKeyDown(e) {
    // Focused buttons already turn Space and Enter into clicks. Do not also act on them.
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
    // Holding a key repeats keydown. Act once per press.
    if (e.repeat) return;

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
        call('onPause');
        break;
      case 'Enter':
        call('onRestart');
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
