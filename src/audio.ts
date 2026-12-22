// the sound engine: effects, ambience and music, all made in the browser

// settings and changes to them
import { getSettings, subscribe } from "./settings";
// the music data
import { TRACKS, type Mood, type SynthLayer } from "./tracks";

// the effects
export type Sfx =
  | "click"
  | "shot"
  | "hitHigh"
  | "hitMid"
  | "hitLow"
  | "miss"
  | "win"
  | "lose"
  | "seal"
  | "alert";
// the background sounds
export type Ambience = "rain" | "drizzle" | "wind" | "crickets" | null;

// browsers only allow sound after a tap, so everything starts empty
let ctx: AudioContext | null = null;
// the volume knobs
let master: GainNode;
let musicBus: GainNode;
let sfxBus: GainNode;
let ambBus: GainNode;
// a second of noise, reused by drums and weather
let noise: AudioBuffer;
// what the game wants right now, played as soon as sound is allowed
let wantMood: Mood | null = null;
let wantAmb: Ambience = null;

// turns a note name like C#4 into a MIDI number
function midi(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1] as "C"];
  return (
    12 * (Number(m[3]) + 1) + base + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0)
  );
}
// turns a MIDI number into Hz
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

// sets the knobs from the saved settings
function applyVolumes(): void {
  if (!ctx) return;
  const s = getSettings();
  master.gain.setTargetAtTime(s.muted ? 0 : 1, ctx.currentTime, 0.05);
  musicBus.gain.setTargetAtTime(s.music * 0.6, ctx.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(s.sfx, ctx.currentTime, 0.05);
  ambBus.gain.setTargetAtTime(s.sfx * 0.7, ctx.currentTime, 0.05);
}

// builds the audio graph the first time a tap allows it
function start(): void {
  if (ctx) {
    // a paused context wakes up again
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return;
  ctx = new Ctor();
  master = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus = ctx.createGain();
  ambBus = ctx.createGain();
  musicBus.connect(master);
  sfxBus.connect(master);
  ambBus.connect(master);
  master.connect(ctx.destination);
  // one second of white noise
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  applyVolumes();
  // play whatever the game already asked for
  setMusic(wantMood);
  setAmbience(wantAmb);
}

// one oscillator with a quick envelope
function tone(
  freq: number,
  t: number,
  dur: number,
  type: OscillatorType,
  gain: number,
  to?: number,
  bus: AudioNode = sfxBus,
): void {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  // an optional slide to another pitch
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// a burst of filtered noise
function burst(
  t: number,
  dur: number,
  type: BiquadFilterType,
  freq: number,
  gain: number,
  bus: AudioNode = sfxBus,
): void {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus);
  s.start(t);
  s.stop(t + dur + 0.05);
}

// the effect recipes
const RECIPES: Record<Sfx, (t: number) => void> = {
  click: (t) => tone(880, t, 0.05, "sine", 0.18),
  shot: (t) => {
    burst(t, 0.09, "bandpass", 1400, 0.35);
    tone(240, t, 0.1, "triangle", 0.25, 60);
  },
  hitHigh: (t) => {
    tone(1318, t, 0.25, "triangle", 0.3);
    tone(1976, t + 0.03, 0.2, "sine", 0.18);
  },
  hitMid: (t) => tone(988, t, 0.2, "triangle", 0.26),
  hitLow: (t) => tone(587, t, 0.16, "triangle", 0.22),
  miss: (t) => burst(t, 0.07, "lowpass", 420, 0.2),
  win: (t) =>
    [587, 740, 880, 1175].forEach((f, i) =>
      tone(f, t + i * 0.09, 0.3, "triangle", 0.26),
    ),
  lose: (t) => tone(260, t, 0.6, "sawtooth", 0.14, 90),
  // a low gong with a thump, the sound of a seal landing
  seal: (t) => {
    tone(98, t, 1.8, "sine", 0.5);
    tone(147, t, 1.4, "sine", 0.22);
    tone(233, t, 1.0, "triangle", 0.12);
    burst(t, 0.25, "lowpass", 200, 0.5);
  },
  alert: (t) =>
    [0, 0.22, 0.44].forEach((d, i) =>
      tone(i % 2 ? 440 : 330, t + d, 0.2, "square", 0.16, undefined),
    ),
};

// plays one effect
export function sfx(name: Sfx): void {
  if (!ctx || getSettings().muted) return;
  RECIPES[name](ctx.currentTime);
}

// short phone vibration, only when the player allows it
export function buzz(pattern: number | number[]): void {
  if (getSettings().vibrate && !getSettings().muted && "vibrate" in navigator)
    navigator.vibrate(pattern);
}

// ---- ambience ----
// the running background sound and the knob that fades it
let ambNodes: { stop: () => void } | null = null;

// starts, changes or stops the weather sound
export function setAmbience(kind: Ambience): void {
  wantAmb = kind;
  if (!ctx) return;
  // fade out the old one
  ambNodes?.stop();
  ambNodes = null;
  if (!kind) return;
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = c.createBiquadFilter();
  const g = c.createGain();
  const stoppers: (() => void)[] = [];
  if (kind === "rain" || kind === "drizzle") {
    // rain is hissing noise without the lows
    f.type = "highpass";
    f.frequency.value = kind === "rain" ? 1400 : 2400;
    g.gain.value = kind === "rain" ? 0.22 : 0.1;
  } else if (kind === "wind") {
    // wind is low noise whose volume swells slowly
    f.type = "bandpass";
    f.frequency.value = 420;
    f.Q.value = 0.6;
    g.gain.value = 0.08;
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 0.12;
    depth.gain.value = 0.05;
    lfo.connect(depth).connect(g.gain);
    lfo.start();
    stoppers.push(() => lfo.stop());
  } else {
    // crickets are a high tone switched on and off very fast
    const o = c.createOscillator();
    o.frequency.value = 4300;
    const lfo = c.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 9;
    const depth = c.createGain();
    depth.gain.value = 0.012;
    g.gain.value = 0.012;
    o.connect(g);
    lfo.connect(depth).connect(g.gain);
    o.start();
    lfo.start();
    stoppers.push(
      () => o.stop(),
      () => lfo.stop(),
    );
    // the noise source is not used for crickets
    src.buffer = null;
  }
  src.connect(f).connect(g).connect(ambBus);
  if (src.buffer) src.start();
  ambNodes = {
    stop: () => {
      // quick fade so the change does not click
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0, c.currentTime, 0.2);
      setTimeout(() => {
        try {
          src.stop();
        } catch {
          /* never started */
        }
        stoppers.forEach((s) => s());
      }, 900);
    },
  };
}

// ---- music ----
// the track now playing: its own gain and its scheduler
let playing: { mood: Mood; gain: GainNode; timer: number } | null = null;

// plays a note of a synth layer
function voice(
  l: SynthLayer,
  name: string,
  t: number,
  dur: number,
  dest: AudioNode,
): void {
  const c = ctx!;
  // chords are notes joined with a plus
  for (const part of name.split("+")) {
    const o = c.createOscillator();
    o.type = l.wave;
    o.frequency.value = hz(midi(part));
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = l.lp;
    const g = c.createGain();
    const peak = l.gain / Math.sqrt(name.split("+").length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(l.attack, dur * 0.5));
    g.gain.setValueAtTime(peak, t + Math.max(l.attack, dur - 0.15));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.12);
    o.connect(f).connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.2);
  }
}

// plays a drum hit
function drum(
  kind: "kick" | "snare" | "hat",
  t: number,
  gain: number,
  dest: AudioNode,
): void {
  if (kind === "kick") tone(150, t, 0.16, "sine", gain, 40, dest);
  else if (kind === "snare") {
    burst(t, 0.12, "bandpass", 1800, gain, dest);
    tone(190, t, 0.08, "triangle", gain * 0.6, undefined, dest);
  } else burst(t, 0.04, "highpass", 7000, gain, dest);
}

// changes the music, null stops it
export function setMusic(mood: Mood | null): void {
  wantMood = mood;
  if (!ctx) return;
  // the same mood keeps playing
  if (playing?.mood === mood) return;
  // fade the old track out and stop its scheduler
  if (playing) {
    const old = playing;
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    window.clearInterval(old.timer);
    setTimeout(() => old.gain.disconnect(), 2500);
    playing = null;
  }
  if (!mood) return;
  const c = ctx;
  const track = TRACKS[mood];
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, c.currentTime);
  gain.gain.setTargetAtTime(1, c.currentTime, 0.6);
  gain.connect(musicBus);
  // seconds per sixteenth step
  const step = 60 / track.bpm / 4;
  // the loop is as long as the longest synth row
  const steps = Math.max(
    ...track.layers.map((l) => (l.kind === "synth" ? l.seq.length : 16)),
  );
  let index = 0;
  let next = c.currentTime + 0.1;
  // every 50 ms schedule the steps that fall in the next 200 ms, this keeps the timing tight
  const tick = () => {
    while (next < c.currentTime + 0.2) {
      for (const l of track.layers) {
        if (l.kind === "synth") {
          const token = l.seq[index % l.seq.length];
          if (
            index < l.seq.length * Math.ceil(steps / l.seq.length) &&
            token !== "."
          )
            voice(l, token, next, l.len * step, gain);
        } else if (l.pattern[index % 16] === "x")
          drum(l.drum, next, l.gain, gain);
      }
      next += step;
      index = (index + 1) % steps;
    }
  };
  tick();
  playing = { mood, gain, timer: window.setInterval(tick, 50) };
}

// ---- wiring ----
// sound can only start after a tap or a key press
const unlock = () => start();
window.addEventListener("pointerdown", unlock);
window.addEventListener("keydown", unlock);
// every button click gets the click sound
window.addEventListener(
  "click",
  (e) => {
    if (e.target instanceof Element && e.target.closest("button")) sfx("click");
  },
  true,
);
// settings changes move the knobs
subscribe(applyVolumes);
// the page is silent while the tab is hidden
document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  if (document.hidden) void ctx.suspend();
  else void ctx.resume();
});
