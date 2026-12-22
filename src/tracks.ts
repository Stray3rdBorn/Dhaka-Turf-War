// the music, written as plain data so tracks can be edited or replaced without touching the engine

// a layer that plays notes
export type SynthLayer = {
  kind: "synth";
  // oscillator shape
  wave: OscillatorType;
  // loudness of one note
  gain: number;
  // low pass filter cutoff in Hz, lower is softer
  lp: number;
  // seconds a note takes to fade in
  attack: number;
  // how many steps a note lasts
  len: number;
  // one entry per step: a note like D3, a chord like D3+F3+A3, or a dot for a rest
  seq: string[];
};

// a layer that plays drum hits
export type DrumLayer = {
  kind: "drum";
  // which drum
  drum: "kick" | "snare" | "hat";
  // loudness
  gain: number;
  // sixteen characters repeated across the loop, x is a hit
  pattern: string;
};

// one piece of music
export type Track = {
  // beats per minute
  bpm: number;
  // the layers played together
  layers: (SynthLayer | DrumLayer)[];
};

// the three moods
export type Mood = "menu" | "map" | "duel";

// one note or chord held for n steps, the rest are rests
const slot = (token: string, n: number): string[] => [
  token,
  ...Array<string>(n - 1).fill("."),
];
// splits a written row into steps
const row = (text: string): string[] => text.trim().split(/\s+/);
// repeats a row
const times = (list: string[], n: number): string[] =>
  Array.from({ length: n }, () => list).flat();

// the main menu: slow and heavy, D minor with a long pad and a lonely melody
const menu: Track = {
  bpm: 72,
  layers: [
    // the wide pad, one chord per bar
    {
      kind: "synth",
      wave: "sawtooth",
      gain: 0.045,
      lp: 650,
      attack: 0.9,
      len: 16,
      seq: [
        ...slot("D3+F3+A3", 16),
        ...slot("Bb2+D3+F3", 16),
        ...slot("G2+Bb2+D3", 16),
        ...slot("A2+C#3+E3", 16),
      ],
    },
    // the deep drone under it
    {
      kind: "synth",
      wave: "sine",
      gain: 0.16,
      lp: 300,
      attack: 0.5,
      len: 16,
      seq: [
        ...slot("D2", 16),
        ...slot("Bb1", 16),
        ...slot("G1", 16),
        ...slot("A1", 16),
      ],
    },
    // the melody, only a few notes per bar
    {
      kind: "synth",
      wave: "triangle",
      gain: 0.09,
      lp: 2200,
      attack: 0.05,
      len: 4,
      seq: [
        ...row("A4 . . . F4 . . . D4 . . . . . . ."),
        ...row("F4 . . . D4 . . . Bb3 . . . . . . ."),
        ...row("G4 . . . Bb4 . . . D5 . . . . . . ."),
        ...row("C#5 . . . A4 . . . E4 . . . . . . ."),
      ],
    },
  ],
};

// the map: a quiet pulse with a rolling arpeggio, tension without noise
const map: Track = {
  bpm: 84,
  layers: [
    // the arpeggio, a different chord each bar
    {
      kind: "synth",
      wave: "square",
      gain: 0.03,
      lp: 1700,
      attack: 0.01,
      len: 1.5,
      seq: [
        ...times(row("D3 F3 A3 D4 A3 F3 A3 F3"), 2),
        ...times(row("Bb2 D3 F3 Bb3 F3 D3 F3 D3"), 2),
        ...times(row("G2 Bb2 D3 G3 D3 Bb2 D3 Bb2"), 2),
        ...times(row("A2 C#3 E3 A3 E3 C#3 E3 C#3"), 2),
      ],
    },
    // the bass walks on the beat
    {
      kind: "synth",
      wave: "triangle",
      gain: 0.13,
      lp: 500,
      attack: 0.02,
      len: 3,
      seq: [
        ...times(row("D2 . . . D2 . . . D2 . . . A2 . . ."), 1),
        ...times(row("Bb1 . . . Bb1 . . . Bb1 . . . F2 . . ."), 1),
        ...times(row("G1 . . . G1 . . . G1 . . . D2 . . ."), 1),
        ...times(row("A1 . . . A1 . . . A1 . . . E2 . . ."), 1),
      ],
    },
    // a soft low drum
    { kind: "drum", drum: "kick", gain: 0.18, pattern: "x.......x......." },
  ],
};

// the duel: fast and driving, drums in front
const duel: Track = {
  bpm: 140,
  layers: [
    // four on the floor
    { kind: "drum", drum: "kick", gain: 0.3, pattern: "x...x...x...x..." },
    // snare on two and four
    { kind: "drum", drum: "snare", gain: 0.16, pattern: "....x.......x..." },
    // hats on the off beats
    { kind: "drum", drum: "hat", gain: 0.1, pattern: "..x...x...x...x." },
    // the bass pumps eighth notes
    {
      kind: "synth",
      wave: "sawtooth",
      gain: 0.1,
      lp: 480,
      attack: 0.005,
      len: 1.8,
      seq: [
        ...times(row("D2 . D2 . D2 . D2 ."), 2),
        ...times(row("D2 . D2 . D2 . D2 ."), 2),
        ...times(row("Bb1 . Bb1 . Bb1 . Bb1 ."), 2),
        ...times(row("A1 . A1 . A1 . A1 ."), 2),
      ],
    },
    // the riff on top
    {
      kind: "synth",
      wave: "square",
      gain: 0.035,
      lp: 2400,
      attack: 0.005,
      len: 1.5,
      seq: [
        ...row("D4 . . D4 . F4 . . A4 . . F4 . D4 . ."),
        ...row("D4 . . D4 . F4 . . A4 . . C5 . A4 . ."),
        ...row("Bb3 . . Bb3 . D4 . . F4 . . D4 . Bb3 . ."),
        ...row("A3 . . A3 . C#4 . . E4 . . A4 . E4 . ."),
      ],
    },
  ],
};

// every mood by name
export const TRACKS: Record<Mood, Track> = { menu, map, duel };
