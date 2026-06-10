/**
 * Tiny synthesized sound design — zero assets, pure WebAudio.
 * Muted by default (autoplay etiquette); preference persisted.
 */
const MUTE_KEY = "apex.muted.v1";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined" || isMuted()) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function isMuted(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(MUTE_KEY) !== "off";
}

export function setMuted(muted: boolean) {
  window.localStorage.setItem(MUTE_KEY, muted ? "on" : "off");
}

/** Engine rev — fires when a generation launches. */
export function rev() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);

  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 900;

  for (const [type, mult] of [["sawtooth", 1], ["square", 1.5]] as const) {
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(62 * mult, t);
    osc.frequency.exponentialRampToValueAtTime(310 * mult, t + 0.55);
    osc.frequency.exponentialRampToValueAtTime(180 * mult, t + 0.9);
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + 0.95);
  }
  lp.connect(gain).connect(ac.destination);
}

/** Short blip — one per scored candidate. */
export function tick() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "square";
  osc.frequency.value = 1320;
  gain.gain.setValueAtTime(0.05, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.07);
}

/** Two-note chime — winner reveal. */
export function chime() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  [660, 990].forEach((f, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    const at = t + i * 0.13;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.14, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
    osc.connect(gain).connect(ac.destination);
    osc.start(at);
    osc.stop(at + 0.4);
  });
}
