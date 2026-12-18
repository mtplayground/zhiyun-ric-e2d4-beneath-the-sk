export const VOWEL_SECONDS = 0.16;
export const CONSONANT_SECONDS = 0.09;

export const PHONEME_NAMES = [
  "rest",
  "A",
  "E",
  "I",
  "O",
  "U",
  "M",
  "F",
  "TH",
  "T",
  "L",
  "S",
  "SH",
  "R",
  "W",
  "K",
  "Y",
  "N",
  "AA",
  "EH",
  "IY",
  "UW",
  "V",
] as const;

export type PhonemeName = (typeof PHONEME_NAMES)[number];

export type VisemePose = {
  name: PhonemeName;
  jawDegrees: number;
  spreadMm: number;
  protrudeMm: number;
  closeMm: number;
  tuckMm: number;
};

const VOWELS = new Set<PhonemeName>(["A", "E", "I", "O", "U", "AA", "EH", "IY", "UW"]);

/** Reference articulations. Jaw is degrees. Spread, protrude, close, and tuck are millimetres. */
export const REFERENCE_PHONEME_TABLE: readonly VisemePose[] = [
  { name: "rest", jawDegrees: 0, spreadMm: 0, protrudeMm: 0, closeMm: 0, tuckMm: 0 },
  { name: "A", jawDegrees: 12, spreadMm: 4, protrudeMm: 0, closeMm: 0, tuckMm: 0 },
  { name: "E", jawDegrees: 6, spreadMm: 8, protrudeMm: 0, closeMm: 1, tuckMm: 0 },
  { name: "I", jawDegrees: 4, spreadMm: 10, protrudeMm: 0, closeMm: 1, tuckMm: 0 },
  { name: "O", jawDegrees: 10, spreadMm: 0, protrudeMm: 6, closeMm: 2, tuckMm: 0 },
  { name: "U", jawDegrees: 6, spreadMm: 0, protrudeMm: 8, closeMm: 3, tuckMm: 1 },
  { name: "M", jawDegrees: 0, spreadMm: 0, protrudeMm: 0, closeMm: 4, tuckMm: 0 },
  { name: "F", jawDegrees: 2, spreadMm: 2, protrudeMm: 1, closeMm: 2, tuckMm: 2 },
  { name: "TH", jawDegrees: 3, spreadMm: 2, protrudeMm: 2, closeMm: 1, tuckMm: 0 },
  { name: "T", jawDegrees: 2, spreadMm: 1, protrudeMm: 0, closeMm: 3, tuckMm: 1 },
  { name: "L", jawDegrees: 4, spreadMm: 2, protrudeMm: 1, closeMm: 1, tuckMm: 0 },
  { name: "S", jawDegrees: 2, spreadMm: 4, protrudeMm: 0, closeMm: 2, tuckMm: 0 },
  { name: "SH", jawDegrees: 3, spreadMm: 2, protrudeMm: 4, closeMm: 2, tuckMm: 0 },
  { name: "R", jawDegrees: 4, spreadMm: 1, protrudeMm: 3, closeMm: 1, tuckMm: 1 },
  { name: "W", jawDegrees: 3, spreadMm: 0, protrudeMm: 7, closeMm: 3, tuckMm: 0 },
  { name: "K", jawDegrees: 5, spreadMm: 2, protrudeMm: 0, closeMm: 2, tuckMm: 1 },
  { name: "Y", jawDegrees: 3, spreadMm: 6, protrudeMm: 1, closeMm: 1, tuckMm: 0 },
  { name: "N", jawDegrees: 1, spreadMm: 1, protrudeMm: 0, closeMm: 3, tuckMm: 0 },
  { name: "AA", jawDegrees: 18, spreadMm: 6, protrudeMm: 0, closeMm: 0, tuckMm: 0 },
  { name: "EH", jawDegrees: 8, spreadMm: 7, protrudeMm: 0, closeMm: 1, tuckMm: 0 },
  { name: "IY", jawDegrees: 3, spreadMm: 12, protrudeMm: 0, closeMm: 2, tuckMm: 0 },
  { name: "UW", jawDegrees: 5, spreadMm: 0, protrudeMm: 9, closeMm: 3, tuckMm: 1 },
  { name: "V", jawDegrees: 2, spreadMm: 2, protrudeMm: 1, closeMm: 2, tuckMm: 3 },
];

export function isPhonemeName(value: string): value is PhonemeName {
  return (PHONEME_NAMES as readonly string[]).includes(value);
}

export function referencePose(name: PhonemeName): VisemePose {
  const pose = REFERENCE_PHONEME_TABLE.find((row) => row.name === name);
  if (!pose) throw new Error("Unknown phoneme " + name);
  return { ...pose };
}

export function isVowel(name: PhonemeName) {
  return VOWELS.has(name);
}

export function defaultDuration(name: PhonemeName) {
  if (name === "rest") return CONSONANT_SECONDS;
  return isVowel(name) ? VOWEL_SECONDS : CONSONANT_SECONDS;
}

export type TimelineCue = {
  name: PhonemeName;
  duration: number;
  pose: VisemePose;
};

export function timelineFromPhonemes(names: readonly PhonemeName[], poses: readonly VisemePose[] = REFERENCE_PHONEME_TABLE): TimelineCue[] {
  const byName = new Map(poses.map((pose) => [pose.name, pose]));
  const sequence: PhonemeName[] = ["rest", ...names.filter((name) => name !== "rest"), "rest"];
  return sequence.map((name) => {
    const pose = byName.get(name) ?? referencePose(name);
    return { name, duration: defaultDuration(name), pose: { ...pose } };
  });
}

const DIGRAPHS: Record<string, PhonemeName[]> = {
  th: ["TH"],
  sh: ["SH"],
  ph: ["F"],
  ee: ["IY"],
  oo: ["UW"],
  ea: ["EH"],
  ai: ["A"],
  ay: ["A"],
  ey: ["EH"],
  igh: ["I"],
};

const LETTERS: Record<string, PhonemeName[]> = {
  a: ["A"],
  e: ["E"],
  i: ["I"],
  o: ["O"],
  u: ["U"],
  y: ["Y"],
  m: ["M"],
  f: ["F"],
  t: ["T"],
  l: ["L"],
  s: ["S"],
  r: ["R"],
  w: ["W"],
  k: ["K"],
  c: ["K"],
  q: ["K"],
  n: ["N"],
  v: ["V"],
  b: ["M"],
  p: ["M"],
  d: ["T"],
  g: ["K"],
  j: ["SH"],
  z: ["S"],
  x: ["K", "S"],
};

export function parsePhonemeText(text: string): PhonemeName[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const tokens = trimmed.split(/[s,]+/).filter(Boolean);
  if (tokens.every((token) => isPhonemeName(token) || isPhonemeName(token.toUpperCase()) || token.toLowerCase() === "rest")) {
    return tokens.map((token) => (token.toLowerCase() === "rest" ? "rest" : (token.toUpperCase() as PhonemeName)));
  }
  return spellWord(trimmed);
}

export function spellWord(word: string): PhonemeName[] {
  const letters = word.toLowerCase().replace(/[^a-z]/g, "");
  const phonemes: PhonemeName[] = [];
  for (let index = 0; index < letters.length; index += 1) {
    const rest = letters.slice(index);
    if (rest.startsWith("igh")) {
      phonemes.push("I");
      index += 2;
      continue;
    }
    const pair = letters.slice(index, index + 2);
    if (DIGRAPHS[pair]) {
      phonemes.push(...DIGRAPHS[pair]);
      index += 1;
      continue;
    }
    const letter = letters[index];
    if (letter === "e" && index === letters.length - 1 && phonemes.some((name) => isVowel(name))) continue;
    if (letter === "h") continue;
    if (letter === "y" && index === letters.length - 1) {
      phonemes.push("IY");
      continue;
    }
    phonemes.push(...(LETTERS[letter] ?? []));
  }
  return phonemes;
}

export function minimumJerkBlend(amount: number) {
  const u = Math.min(1, Math.max(0, amount));
  return 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5;
}

export function blendPoses(from: VisemePose, to: VisemePose, amount: number): VisemePose {
  const weight = minimumJerkBlend(amount);
  const mix = (start: number, end: number) => start + (end - start) * weight;
  return {
    name: weight < 0.5 ? from.name : to.name,
    jawDegrees: mix(from.jawDegrees, to.jawDegrees),
    spreadMm: mix(from.spreadMm, to.spreadMm),
    protrudeMm: mix(from.protrudeMm, to.protrudeMm),
    closeMm: mix(from.closeMm, to.closeMm),
    tuckMm: mix(from.tuckMm, to.tuckMm),
  };
}

export function sampleTimeline(cues: readonly TimelineCue[], timeSeconds: number): VisemePose {
  if (cues.length === 0) return referencePose("rest");
  let elapsed = 0;
  for (let index = 0; index < cues.length - 1; index += 1) {
    const duration = Math.max(cues[index].duration, 1e-4);
    if (timeSeconds <= elapsed + duration) {
      return blendPoses(cues[index].pose, cues[index + 1].pose, (timeSeconds - elapsed) / duration);
    }
    elapsed += duration;
  }
  return { ...cues[cues.length - 1].pose };
}

export function timelineDuration(cues: readonly TimelineCue[]) {
  return cues.reduce((sum, cue) => sum + cue.duration, 0);
}

const LIP_LANDMARKS = [0, 13, 14, 17, 61, 291];
const UPPER_LIP = [0, 13];
const LOWER_LIP = [14, 17];
const MOUTH_CORNERS = [61, 291];

export function poseToLandmarkTargets(pose: VisemePose, restPositions: ArrayLike<number>): Float64Array {
  const targets = Float64Array.from(restPositions);
  const millimetre = 0.001;
  const spread = pose.spreadMm * millimetre;
  const depth = (pose.protrudeMm - pose.tuckMm) * millimetre;
  const close = pose.closeMm * millimetre;
  for (const id of LIP_LANDMARKS) targets[id * 3 + 2] += depth;
  for (const id of UPPER_LIP) targets[id * 3 + 1] -= close;
  for (const id of LOWER_LIP) targets[id * 3 + 1] += close;
  targets[MOUTH_CORNERS[0] * 3] -= spread;
  targets[MOUTH_CORNERS[1] * 3] += spread;
  return targets;
}

export function poseToJawRadians(pose: VisemePose) {
  return (pose.jawDegrees * Math.PI) / 180;
}
