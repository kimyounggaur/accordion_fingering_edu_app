// Types for accordion-voice.js, the free-reed voice. The engine itself stays plain JavaScript
// so that the same file can run in a page without a build step.

/** Reed tables from the physical model, as stored in reeds.json. */
export interface ReedData {
  press: number[];
  qs: number[];
  lo: number;
  notes: {
    K: number;
    l: { r: number; c: number; g: number; e: number[]; a: string; p: string }[];
  }[];
}

export type RegisterName =
  | "single"
  | "swing"
  | "musette"
  | "bandoneon"
  | "master"
  | "bassoon";
export type ChordType = "maj" | "min" | "sev" | "dim";

export interface VoiceOptions {
  /** How long the reeds take to speak. 1 is typical, larger is slower. */
  speak?: number;
  /** Share of the modelled pitch rise during the onset that is kept. */
  scoop?: number;
  source?: "buffer" | "wave";
  rawWaves?: boolean;
  /** Room sound, 0 to 0.6. */
  room?: number;
  /** Key clicks and air noise. */
  noise?: boolean;
  /** Unsteadiness of the bellows arm, 0 to 1. */
  wobble?: number;
  /** Treble register used when a note asks for 8'. */
  register?: RegisterName;
  /** Right and left hand volume, 0 to 1. */
  volume?: [number, number];
}

export const REGISTERS: Record<
  RegisterName,
  {
    body: "M" | "L";
    level: number;
    octave?: number;
    tune?: "light" | "wide";
    sign?: number;
  }[]
>;

export class AccordionVoice {
  constructor(ctx: BaseAudioContext, data: ReedData, options?: VoiceOptions);
  static probeRawWaves(): Promise<boolean>;
  /** midi is the pitch that sounds. register is a name, or 8 / 16 as the note model gives it. */
  trebleOn(
    id: string,
    midi: number,
    register?: RegisterName | 8 | 16,
    when?: number,
  ): void;
  bassOn(id: string, pitchClass: number, when?: number): void;
  /** type is a chord name or the intervals above the root in semitones. */
  chordOn(
    id: string,
    rootPitchClass: number,
    type?: ChordType | number[],
    when?: number,
  ): void;
  noteOff(id: string, when?: number): void;
  /** Lets go of every note. Notes whose end was scheduled for later are cut at `when` too. */
  stopAll(when?: number): void;
  /** Bellows pressure, 0 (soft) to 1 (loud). */
  setPressure(u: number, when?: number, seconds?: number): void;
  reverse(when?: number): void;
  setTone(db: number): void;
  setRoom(amount: number): void;
  setNoise(on: boolean): void;
  setRegister(name: RegisterName): void;
  setVolume(right: number, left: number): void;
}

export function harmonicLevels(
  data: ReedData,
  body: "M" | "L" | "bass" | "chord",
  midi: number,
  sampleRate?: number,
): { f: number; level: number }[][];
