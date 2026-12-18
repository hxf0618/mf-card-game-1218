// Emberfall Duel — all sound is synthesised with WebAudio, no audio files.
// A soft plucked-lute arpeggio under card play, a thock for the clash,
// a rising chime for a win and a low toll for a loss.

let ctx = null;
let master = null;
let muted = false;

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

/** One plucked note: triangle fundamental + a quiet octave, fast decay. */
function pluck(freq, when, dur = 0.5, vol = 0.32) {
  if (!ensureContext() || muted) return;
  const t = ctx.currentTime + when;
  for (const [mult, gain] of [[1, vol], [2, vol * 0.35], [3, vol * 0.12]]) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq * mult;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
}

/** Filtered noise burst — card slides, thocks and whooshes. */
function noise(when, dur, freqFrom, freqTo, vol = 0.2) {
  if (!ensureContext() || muted) return;
  const t = ctx.currentTime + when;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.1;
  filter.frequency.setValueAtTime(freqFrom, t);
  filter.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t);
}

const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];

export const sfx = {
  deal() { noise(0, 0.16, 2400, 700, 0.14); },
  play(value) { noise(0, 0.2, 900, 2600, 0.18); pluck(SCALE[Math.min(9, value - 1)], 0.05, 0.55); },
  answer(value) { noise(0, 0.2, 700, 1800, 0.16); pluck(SCALE[Math.min(9, value - 1)] / 2, 0.05, 0.6, 0.3); },
  clash() { noise(0, 0.28, 300, 90, 0.4); pluck(110, 0, 0.7, 0.4); pluck(116.54, 0.02, 0.7, 0.3); },
  win() { [440, 523.25, 659.25, 880].forEach((f, i) => pluck(f, i * 0.09, 0.7, 0.3)); },
  lose() { [220, 196, 164.81].forEach((f, i) => pluck(f, i * 0.14, 0.8, 0.3)); },
  flare() { noise(0, 0.45, 500, 4200, 0.3); pluck(880, 0.08, 0.6, 0.25); pluck(1318.5, 0.16, 0.7, 0.2); },
  heal() { pluck(659.25, 0, 0.5, 0.22); pluck(987.77, 0.12, 0.6, 0.2); },
  steal() { pluck(1174.66, 0, 0.35, 0.2); pluck(783.99, 0.1, 0.4, 0.2); },
  fanfare() { [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => pluck(f, i * 0.13, 1.1, 0.32)); },
  toll() { [130.81, 130.81, 98].forEach((f, i) => pluck(f, i * 0.45, 1.4, 0.42)); },
};
