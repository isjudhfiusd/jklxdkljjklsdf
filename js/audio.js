/* Subtle Web Audio API chess sound effects */
(function (root) {
  'use strict';

  let ctx = null;
  let enabled = true;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.08, delay = 0, endFreq = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function play(kind) {
    if (!enabled) return;
    switch (kind) {
      case 'move':
        tone(240, 0.055, 'triangle', 0.09, 0, 110);
        break;
      case 'capture':
        tone(190, 0.075, 'sawtooth', 0.06, 0, 75);
        tone(340, 0.04, 'triangle', 0.05, 0.01, 140);
        break;
      case 'castle':
        tone(250, 0.05, 'triangle', 0.08, 0, 120);
        tone(290, 0.055, 'triangle', 0.08, 0.09, 140);
        break;
      case 'check':
        tone(520, 0.09, 'triangle', 0.09, 0, 420);
        tone(660, 0.11, 'sine', 0.06, 0.03, 520);
        break;
      case 'correct':
        tone(523.25, 0.09, 'sine', 0.07, 0);
        tone(659.25, 0.12, 'sine', 0.07, 0.06);
        break;
      case 'wrong':
        tone(195, 0.12, 'sawtooth', 0.055, 0, 140);
        tone(155, 0.16, 'sawtooth', 0.045, 0.08, 115);
        break;
      case 'complete':
        tone(523.25, 0.12, 'sine', 0.08, 0);
        tone(659.25, 0.12, 'sine', 0.08, 0.09);
        tone(783.99, 0.14, 'sine', 0.08, 0.18);
        tone(1046.5, 0.28, 'triangle', 0.09, 0.27);
        break;
    }
  }

  root.OT = root.OT || {};
  root.OT.Audio = {
    play,
    setEnabled(val) { enabled = !!val; },
    isEnabled() { return enabled; }
  };
})(window);
