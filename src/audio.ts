import music from './assets/workshop-home.mp3';
import { workshopGearSound as gear } from './gearSound';

export function createWorkshopAudio(initialEffects = true) {
  let state: 'paused' | 'loading' | 'playing' | 'error' = 'paused';
  let effectsEnabled = initialEffects;
  let player: HTMLAudioElement | undefined;
  let ticket = 0;
  const listeners = new Set<() => void>();
  const set = (next: typeof state) => {
    if (state === next) return;
    state = next;
    listeners.forEach(notify => notify());
  };
  const failed = () => { ticket++; set('error'); };
  const paused = () => { if (state === 'playing') set('paused'); };
  const warm = (resume = false) => gear.prepare(resume);
  const warmOnGesture = (event: Event) => {
    if (event.isTrusted && navigator.userActivation?.isActive !== false) warm(true);
  };
  gear.setEnabled(effectsEnabled);
  const warmAfterPaint = window.requestIdleCallback(() => warm());
  const gestures = ['pointerdown', 'pointerup', 'keydown'] as const;
  for (const event of gestures) window.addEventListener(event, warmOnGesture, { capture: true, passive: true });
  const onVisibility = () => {
    if (!document.hidden) return;
    gear.suspend();
    if (state === 'loading' || state === 'playing') {
      ticket++;
      player?.pause();
      set('paused');
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  return {
    snapshot: () => state,
    effectsEnabled: () => effectsEnabled,
    setEffectsEnabled(enabled: boolean) {
      effectsEnabled = Boolean(enabled);
      gear.setEnabled(effectsEnabled);
      listeners.forEach(notify => notify());
    },
    subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); },
    async toggle() {
      const current = ++ticket;
      if (state === 'playing' || state === 'loading') { player?.pause(); set('paused'); return; }
      if (!player) {
        player = new Audio(music);
        player.preload = 'none'; player.loop = true; player.volume = .3;
        player.addEventListener('error', failed);
        player.addEventListener('pause', paused);
      } else if (state === 'error') player.load();
      set('loading');
      try { await player.play(); if (current === ticket) set('playing'); }
      catch { if (current === ticket) set('error'); }
    },
    gear,
    playDetent: (value: number) => {
      if (!effectsEnabled || document.hidden) return;
      gear.playDetent(value);
    },
    dispose() {
      window.cancelIdleCallback(warmAfterPaint);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const event of gestures) window.removeEventListener(event, warmOnGesture, true);
      ticket++;
      if (player) {
        player.removeEventListener('error', failed); player.removeEventListener('pause', paused);
        player.pause(); player.removeAttribute('src'); player.load(); player = undefined;
      }
      gear.setEnabled(false); gear.dispose(); listeners.clear();
    },
  };
}
