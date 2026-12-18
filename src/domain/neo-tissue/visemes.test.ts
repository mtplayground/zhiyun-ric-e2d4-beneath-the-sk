import { describe, expect, it } from "vitest";

import { phonemePoseMappings } from "@/domain/poses/pose-library";
import {
  CONSONANT_SECONDS,
  REFERENCE_PHONEME_TABLE,
  VOWEL_SECONDS,
  blendPoses,
  defaultDuration,
  minimumJerkBlend,
  parsePhonemeText,
  poseToJawRadians,
  referencePose,
  sampleTimeline,
  timelineFromPhonemes,
} from "@/domain/neo-tissue/visemes";

describe("phoneme table and timeline", () => {
  it("lists every reference phoneme with jaw degrees and millimetre controls", () => {
    expect(REFERENCE_PHONEME_TABLE.map((row) => row.name)).toEqual([
      "rest", "A", "E", "I", "O", "U", "M", "F", "TH", "T", "L", "S", "SH", "R", "W", "K", "Y", "N", "AA", "EH", "IY", "UW", "V",
    ]);
    for (const row of REFERENCE_PHONEME_TABLE) {
      expect(Number.isFinite(row.jawDegrees)).toBe(true);
      expect(Number.isFinite(row.spreadMm)).toBe(true);
      expect(Number.isFinite(row.protrudeMm)).toBe(true);
      expect(Number.isFinite(row.closeMm)).toBe(true);
      expect(Number.isFinite(row.tuckMm)).toBe(true);
    }
    expect(phonemePoseMappings.map((pose) => pose.id)).toContain("phoneme-aa");
  });

  it("builds a word or explicit names with rest at both ends and default durations", () => {
    expect(parsePhonemeText("cat")).toEqual(["K", "A", "T"]);
    expect(parsePhonemeText("AA UW")).toEqual(["AA", "UW"]);
    const cues = timelineFromPhonemes(parsePhonemeText("see"));
    expect(cues.map((cue) => cue.name)).toEqual(["rest", "S", "IY", "rest"]);
    expect(cues[0].duration).toBe(CONSONANT_SECONDS);
    expect(cues[2].duration).toBe(VOWEL_SECONDS);
    expect(defaultDuration("T")).toBe(0.09);
    expect(defaultDuration("AA")).toBe(0.16);
  });

  it("blends neighbouring poses with minimum jerk", () => {
    expect(minimumJerkBlend(0)).toBe(0);
    expect(minimumJerkBlend(1)).toBe(1);
    expect(minimumJerkBlend(0.5)).toBeCloseTo(0.5, 5);
    const cues = timelineFromPhonemes(["AA"]);
    const mid = sampleTimeline(cues, cues[0].duration / 2);
    const halfway = blendPoses(referencePose("rest"), referencePose("AA"), 0.5);
    expect(mid.jawDegrees).toBeCloseTo(halfway.jawDegrees, 5);
    expect(poseToJawRadians(referencePose("AA"))).toBeCloseTo((18 * Math.PI) / 180, 6);
  });
});
