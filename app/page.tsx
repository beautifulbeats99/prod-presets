"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import * as Tone from "tone";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase";

type TabType = "Home" | "Presets" | "Samples" | "Packs" | "My Library";
type SynthEngine = "All" | "Analog Lab" | "Serum" | "Vital" | "Omnisphere" | "WAV";
type PresetMidiCategory = "arp" | "bass" | "keys" | "pad" | "lead" | "chords";
type SubscriptionPlan = "monthly" | "annual";

interface AudioAsset {
  id: string;
  filename: string;
  storagePath?: string;
  previewPath?: string | null;
  packId: string;
  packTitle: string;
  coverGradient: string;
  engine: Exclude<SynthEngine, "All">;
  extension: string;
  category: string;
  tags: string[];
  duration: string;
  musicalKey: string;
  bpm: number | null;
  credits: number;
  baseFreq: number;
  waveformBars: string;
}

interface Pack {
  id: string;
  title: string;
  creator: string;
  coverGradient: string;
  description: string;
  genre: string;
}

interface MidiRollNote {
  id: string;
  note: string;
  step: number; // 0 to 127 (8 bars * 16 sixteenth-notes)
  durationSteps: number; // 1 to 128
}

interface MidiVariation {
  name: string;
  notes: MidiRollNote[];
}

interface RollKeyInfo {
  note: string;
  midiNum: number;
  freq: number;
  isBlack: boolean;
  isC: boolean;
}

// Lightweight Web MIDI interfaces for clean TypeScript builds across all environments
interface MidiMessageEventLike {
  data: Uint8Array | null;
}

interface MidiInputLike {
  id: string;
  name?: string | null;
  state?: string;
  onmidimessage: ((event: MidiMessageEventLike) => void) | null;
}

interface MidiAccessLike {
  inputs: { forEach: (cb: (input: MidiInputLike) => void) => void };
  onstatechange: (() => void) | null;
}

const TOTAL_BARS = 8;
const STEPS_PER_BAR = 16;
const TOTAL_STEPS = TOTAL_BARS * STEPS_PER_BAR; // 128 steps
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FAST_CUT_SEC = 0.015; // 15ms perceptually instant fade (prevents clicks)

function midiNumberToNoteName(midiNum: number): string {
  const name = NOTE_NAMES[midiNum % 12];
  const octave = Math.floor(midiNum / 12) - 1;
  return `${name}${octave}`;
}

function midiNumberToFreq(midiNum: number): number {
  return 440 * Math.pow(2, (midiNum - 69) / 12);
}

// 3 Full Octaves: C2 (MIDI 36) through C5 (MIDI 72)
const ROLL_KEYS_ASC: RollKeyInfo[] = Array.from({ length: 37 }, (_, i) => {
  const midiNum = 36 + i;
  const name = NOTE_NAMES[midiNum % 12];
  const note = midiNumberToNoteName(midiNum);
  const isBlack = name.includes("#");
  const freq = midiNumberToFreq(midiNum);
  return { note, midiNum, freq, isBlack, isC: name === "C" };
});

// Top-to-bottom (C5 at top, C2 at bottom)
const ROLL_ROWS: RollKeyInfo[] = [...ROLL_KEYS_ASC].reverse();

function getMidiNoteFreq(noteName: string): number {
  const found = ROLL_KEYS_ASC.find((k) => k.note === noteName);
  return found ? found.freq : 261.63;
}

type RawNoteTuple = [string, number, number]; // [noteName, step, durationSteps]

function buildNotes(prefix: string, tuples: RawNoteTuple[]): MidiRollNote[] {
  return tuples.map(([note, step, durationSteps], idx) => ({
    id: `${prefix}-${idx}-${step}-${note}`,
    note,
    step,
    durationSteps,
  }));
}

function tileTo8Bars(prefix: string, motif: RawNoteTuple[], motifSteps: number): MidiRollNote[] {
  const out: MidiRollNote[] = [];
  let count = 0;
  for (let offset = 0; offset < TOTAL_STEPS; offset += motifSteps) {
    for (const [note, step, dur] of motif) {
      const absStep = offset + step;
      if (absStep >= TOTAL_STEPS) continue;
      out.push({
        id: `${prefix}-${count++}-${absStep}-${note}`,
        note,
        step: absStep,
        durationSteps: Math.min(dur, TOTAL_STEPS - absStep),
      });
    }
  }
  return out;
}

function chordBlock(notes: string[], step: number, durationSteps: number): RawNoteTuple[] {
  return notes.map((n) => [n, step, durationSteps]);
}

// 4 MIDI Variations Per Preset Type (All C2–C5, full 8 bars)
const MIDI_BANKS: Record<PresetMidiCategory, MidiVariation[]> = {
  arp: [
    {
      name: "C3 Hold",
      notes: buildNotes("arp1", [["C3", 0, 128]]),
    },
    {
      name: "C3 2-Bar",
      notes: tileTo8Bars("arp2", [["C3", 0, 32]], 32),
    },
    {
      name: "C3 1-Bar",
      notes: tileTo8Bars("arp3", [["C3", 0, 16]], 16),
    },
    {
      name: "Root Holds",
      notes: buildNotes("arp4", [
        ["C3", 0, 32],
        ["G#2", 32, 32],
        ["D#3", 64, 32],
        ["A#2", 96, 32],
      ]),
    },
  ],

  bass: [
    {
      name: "EDM Drive",
      notes: tileTo8Bars(
        "bs1",
        [
          ["C2", 0, 2], ["C2", 2, 2], ["C2", 4, 2], ["C2", 6, 2],
          ["C2", 8, 2], ["C2", 10, 2], ["D#2", 12, 2], ["F2", 14, 2],
          ["G#2", 16, 2], ["G#2", 18, 2], ["G#2", 20, 2], ["G#2", 22, 2],
          ["G#2", 24, 2], ["G#2", 26, 2], ["G2", 28, 2], ["F2", 30, 2],
          ["D#2", 32, 2], ["D#2", 34, 2], ["D#2", 36, 2], ["D#2", 38, 2],
          ["D#2", 40, 2], ["D#2", 42, 2], ["F2", 44, 2], ["G2", 46, 2],
          ["A#2", 48, 2], ["A#2", 50, 2], ["A#2", 52, 2], ["A#2", 54, 2],
          ["G2", 56, 2], ["G2", 58, 2], ["F2", 60, 2], ["D#2", 62, 2],
        ],
        64
      ),
    },
    {
      name: "Sub Bounce",
      notes: tileTo8Bars(
        "bs2",
        [
          ["C2", 0, 3], ["C3", 4, 2], ["C2", 6, 2], ["G2", 10, 3], ["F2", 14, 2],
          ["D#2", 16, 3], ["D#3", 20, 2], ["D#2", 22, 2], ["A#2", 26, 3], ["G2", 30, 2],
          ["G#2", 32, 3], ["G#2", 36, 2], ["G2", 38, 2], ["F2", 42, 3], ["D#2", 46, 2],
          ["G2", 48, 4], ["F2", 54, 2], ["D#2", 56, 3], ["D2", 60, 4],
        ],
        64
      ),
    },
    {
      name: "Deep Rolling",
      notes: tileTo8Bars(
        "bs3",
        [
          ["C2", 0, 3], ["C2", 3, 3], ["D#2", 6, 2], ["F2", 8, 3], ["G2", 11, 3], ["F2", 14, 2],
          ["G#2", 16, 3], ["G#2", 19, 3], ["G2", 22, 2], ["F2", 24, 3], ["D#2", 27, 3], ["D2", 30, 2],
        ],
        32
      ),
    },
    {
      name: "Trap 808",
      notes: tileTo8Bars(
        "bs4",
        [
          ["C2", 0, 6], ["C2", 6, 4], ["C2", 10, 4], ["D#2", 14, 2],
          ["G#2", 16, 6], ["G#2", 22, 4], ["G2", 26, 6],
          ["F2", 32, 6], ["F2", 38, 4], ["G2", 42, 4], ["G#2", 46, 2],
          ["G2", 48, 6], ["F2", 54, 4], ["D#2", 58, 6],
        ],
        64
      ),
    },
  ],

  pad: [
    {
      name: "Blissful Cm9",
      notes: buildNotes("pd1", [
        ...chordBlock(["C3", "D#3", "G3", "A#3", "D4"], 0, 32),
        ...chordBlock(["G#2", "C3", "D#3", "G3", "A#3"], 32, 32),
        ...chordBlock(["D#3", "G3", "A#3", "D4", "F4"], 64, 32),
        ...chordBlock(["A#2", "D3", "F3", "G3", "C4"], 96, 32),
      ]),
    },
    {
      name: "Dreamy Am9",
      notes: buildNotes("pd2", [
        ...chordBlock(["A2", "C3", "E3", "G3", "B3"], 0, 32),
        ...chordBlock(["F2", "A2", "C3", "E3", "G3"], 32, 32),
        ...chordBlock(["C3", "E3", "G3", "B3", "D4"], 64, 32),
        ...chordBlock(["G2", "B2", "D3", "E3", "A3"], 96, 32),
      ]),
    },
    {
      name: "Velvet R&B",
      notes: buildNotes("pd3", [
        ...chordBlock(["D3", "F3", "A3", "C4", "E4"], 0, 32),
        ...chordBlock(["A#2", "D3", "F3", "A3", "D4"], 32, 32),
        ...chordBlock(["G2", "A#2", "D3", "F3", "A3"], 64, 32),
        ...chordBlock(["A2", "C#3", "G3", "C4", "E4"], 96, 32),
      ]),
    },
    {
      name: "Cinema Lush",
      notes: buildNotes("pd4", [
        ...chordBlock(["F2", "G#2", "C3", "D#3", "G3"], 0, 32),
        ...chordBlock(["C#3", "F3", "G#3", "C4", "D#4"], 32, 32),
        ...chordBlock(["G#2", "C3", "D#3", "G3", "C4"], 64, 32),
        ...chordBlock(["D#3", "G3", "A#3", "D4", "F4"], 96, 32),
      ]),
    },
  ],

  chords: [
    {
      name: "Future Chords",
      notes: tileTo8Bars(
        "ch1",
        [
          ...chordBlock(["C3", "D#3", "G3", "A#3"], 0, 6),
          ...chordBlock(["C3", "D#3", "G3", "A#3"], 8, 6),
          ...chordBlock(["G#2", "C3", "D#3", "G3"], 16, 6),
          ...chordBlock(["G#2", "C3", "D#3", "G3"], 24, 6),
          ...chordBlock(["D#3", "G3", "A#3", "D4"], 32, 6),
          ...chordBlock(["D#3", "G3", "A#3", "D4"], 40, 6),
          ...chordBlock(["A#2", "D3", "F3", "A#3"], 48, 6),
          ...chordBlock(["A#2", "D3", "F3", "A#3"], 56, 6),
        ],
        64
      ),
    },
    {
      name: "House Stabs",
      notes: tileTo8Bars(
        "ch2",
        [
          ...chordBlock(["A2", "C3", "E3", "G3"], 0, 3),
          ...chordBlock(["A2", "C3", "E3", "G3"], 6, 3),
          ...chordBlock(["A2", "C3", "E3", "G3"], 12, 3),
          ...chordBlock(["F2", "A2", "C3", "E3"], 16, 3),
          ...chordBlock(["F2", "A2", "C3", "E3"], 22, 3),
          ...chordBlock(["F2", "A2", "C3", "E3"], 28, 3),
          ...chordBlock(["C3", "E3", "G3", "B3"], 32, 3),
          ...chordBlock(["C3", "E3", "G3", "B3"], 38, 3),
          ...chordBlock(["C3", "E3", "G3", "B3"], 44, 3),
          ...chordBlock(["G2", "B2", "D3", "G3"], 48, 3),
          ...chordBlock(["G2", "B2", "D3", "G3"], 54, 3),
          ...chordBlock(["G2", "B2", "D3", "G3"], 60, 3),
        ],
        64
      ),
    },
    {
      name: "Soulful 7ths",
      notes: tileTo8Bars(
        "ch3",
        [
          ...chordBlock(["F2", "G#2", "C3", "D#3", "G3"], 0, 14),
          ...chordBlock(["D#2", "G2", "A#2", "C3", "F3"], 16, 14),
          ...chordBlock(["C#3", "F3", "G#3", "C4"], 32, 14),
          ...chordBlock(["C3", "E3", "G3", "A#3"], 48, 14),
        ],
        64
      ),
    },
    {
      name: "Anthem 4-Bar",
      notes: tileTo8Bars(
        "ch4",
        [
          ...chordBlock(["C3", "G3", "C4", "D#4"], 0, 16),
          ...chordBlock(["G#2", "D#3", "G#3", "C4"], 16, 16),
          ...chordBlock(["D#3", "A#3", "D#4", "G4"], 32, 16),
          ...chordBlock(["A#2", "F3", "A#3", "D4"], 48, 16),
        ],
        64
      ),
    },
  ],

  keys: [
    {
      name: "Euphoric Top",
      notes: tileTo8Bars(
        "ky1",
        [
          ...chordBlock(["C3", "D#3", "G3"], 0, 16),
          ["G4", 0, 4], ["A#4", 4, 4], ["G4", 8, 4], ["F4", 12, 4],
          ...chordBlock(["G#2", "C3", "D#3"], 16, 16),
          ["D#4", 16, 6], ["F4", 22, 2], ["G4", 24, 4], ["D#4", 28, 4],
          ...chordBlock(["D#3", "G3", "A#3"], 32, 16),
          ["A#4", 32, 4], ["C5", 36, 4], ["A#4", 40, 4], ["G4", 44, 4],
          ...chordBlock(["A#2", "D3", "F3"], 48, 16),
          ["F4", 48, 6], ["G4", 54, 2], ["D4", 56, 8],
        ],
        64
      ),
    },
    {
      name: "Midnight Keys",
      notes: tileTo8Bars(
        "ky2",
        [
          ...chordBlock(["A2", "C3", "E3"], 0, 16),
          ["E4", 0, 4], ["G4", 4, 2], ["A4", 6, 4], ["G4", 10, 2], ["E4", 12, 4],
          ...chordBlock(["F2", "A2", "C3"], 16, 16),
          ["C4", 16, 4], ["E4", 20, 4], ["G4", 24, 4], ["A4", 28, 4],
          ...chordBlock(["C3", "E3", "G3"], 32, 16),
          ["B4", 32, 4], ["C5", 36, 4], ["G4", 40, 4], ["E4", 44, 4],
          ...chordBlock(["G2", "B2", "D3"], 48, 16),
          ["D4", 48, 6], ["E4", 54, 2], ["G4", 56, 8],
        ],
        64
      ),
    },
    {
      name: "Sunset Pluck",
      notes: tileTo8Bars(
        "ky3",
        [
          ...chordBlock(["C3", "D#3", "G3"], 0, 6),
          ...chordBlock(["C3", "D#3", "G3"], 8, 6),
          ["C4", 0, 2], ["D#4", 2, 2], ["G4", 4, 2], ["F4", 6, 2],
          ["D#4", 8, 2], ["G4", 10, 2], ["A#4", 12, 4],
          ...chordBlock(["G#2", "C3", "D#3"], 16, 6),
          ...chordBlock(["G#2", "C3", "D#3"], 24, 6),
          ["G#4", 16, 2], ["G4", 18, 2], ["F4", 20, 2], ["D#4", 22, 2],
          ["C4", 24, 4], ["D#4", 28, 4],
          ...chordBlock(["D#3", "G3", "A#3"], 32, 6),
          ...chordBlock(["D#3", "G3", "A#3"], 40, 6),
          ["G4", 32, 2], ["A#4", 34, 2], ["C5", 36, 4], ["A#4", 40, 4], ["G4", 44, 4],
          ...chordBlock(["A#2", "D3", "F3"], 48, 6),
          ...chordBlock(["A#2", "D3", "F3"], 56, 6),
          ["F4", 48, 2], ["G4", 50, 2], ["F4", 52, 4], ["D4", 56, 4], ["C4", 60, 4],
        ],
        64
      ),
    },
    {
      name: "Velvet Hook",
      notes: tileTo8Bars(
        "ky4",
        [
          ...chordBlock(["D3", "F3", "A3", "C4"], 0, 14),
          ["A4", 2, 4], ["G4", 6, 2], ["F4", 8, 4], ["E4", 12, 4],
          ...chordBlock(["A#2", "D3", "F3", "A3"], 16, 14),
          ["F4", 18, 4], ["G4", 22, 2], ["A4", 24, 4], ["C5", 28, 4],
          ...chordBlock(["G2", "A#2", "D3", "F3"], 32, 14),
          ["A#4", 34, 4], ["A4", 38, 2], ["G4", 40, 4], ["F4", 44, 4],
          ...chordBlock(["A2", "C#3", "E3", "G3"], 48, 14),
          ["E4", 50, 4], ["F4", 54, 2], ["G4", 56, 4], ["E4", 60, 4],
        ],
        64
      ),
    },
  ],

  lead: [
    {
      name: "Festival Anthem",
      notes: tileTo8Bars(
        "ld1",
        [
          ["C4", 0, 3], ["D#4", 3, 3], ["G4", 6, 4], ["F4", 10, 2], ["D#4", 12, 4],
          ["D4", 16, 3], ["D#4", 19, 3], ["F4", 22, 4], ["D#4", 26, 2], ["C4", 28, 4],
          ["G4", 32, 3], ["A#4", 35, 3], ["C5", 38, 4], ["A#4", 42, 2], ["G4", 44, 4],
          ["F4", 48, 4], ["G4", 52, 4], ["D#4", 56, 4], ["D4", 60, 4],
        ],
        64
      ),
    },
    {
      name: "Hyper Hook",
      notes: tileTo8Bars(
        "ld2",
        [
          ["G4", 0, 2], ["A#4", 2, 2], ["C5", 4, 3], ["A#4", 8, 2], ["G4", 10, 2], ["F4", 12, 4],
          ["D#4", 16, 2], ["F4", 18, 2], ["G4", 20, 3], ["F4", 24, 2], ["D#4", 26, 2], ["C4", 28, 4],
          ["C5", 32, 2], ["A#4", 34, 2], ["G4", 36, 3], ["F4", 40, 2], ["G4", 42, 2], ["A#4", 44, 4],
          ["G4", 48, 3], ["F4", 51, 3], ["D#4", 54, 4], ["D4", 58, 6],
        ],
        64
      ),
    },
    {
      name: "Melodic Drift",
      notes: tileTo8Bars(
        "ld3",
        [
          ["D#4", 0, 6], ["F4", 6, 2], ["G4", 8, 8],
          ["A#4", 16, 6], ["G4", 22, 2], ["F4", 24, 8],
          ["C5", 32, 6], ["A#4", 38, 2], ["G4", 40, 6], ["F4", 46, 2],
          ["D#4", 48, 6], ["D4", 54, 2], ["C4", 56, 8],
        ],
        64
      ),
    },
    {
      name: "Neon Riff",
      notes: tileTo8Bars(
        "ld4",
        [
          ["C4", 0, 2], ["G4", 2, 2], ["F4", 4, 2], ["D#4", 6, 2],
          ["D4", 8, 2], ["D#4", 10, 2], ["G4", 12, 4],
          ["G#4", 16, 2], ["G4", 18, 2], ["F4", 20, 2], ["D#4", 22, 2],
          ["C4", 24, 4], ["A#3", 28, 4],
        ],
        32
      ),
    },
  ],
};

const MIDI_CATEGORY_LABELS: Record<PresetMidiCategory, string> = {
  arp: "ARP / SEQ",
  bass: "BASS",
  keys: "KEYS / PLUCK",
  pad: "PAD",
  lead: "LEAD",
  chords: "CHORDS",
};

function detectPresetMidiCategory(asset: AudioAsset): PresetMidiCategory {
  const name = asset.filename.toUpperCase();
  const cat = (asset.category || "").toLowerCase();
  const tags = (asset.tags || []).map((t) => t.toLowerCase());
  const combined = `${cat} ${tags.join(" ")} ${name.toLowerCase()}`;

  if (/^(ARP|SEQ)[\s_-]/i.test(name) || cat.includes("arp") || cat.includes("seq") || tags.includes("arp") || tags.includes("sequencer")) {
    return "arp";
  }
  if (/^(CH|CHD)[\s_-]/i.test(name) || cat === "chord" || cat === "chords") {
    return "chords";
  }
  if (/^(BA|BS|SUB|808)[\s_-]/i.test(name) || cat.includes("bass") || tags.includes("bass") || tags.includes("sub") || tags.includes("808")) {
    return "bass";
  }
  if (/^(PD|PAD|AT|ATM)[\s_-]/i.test(name) || cat.includes("pad") || cat.includes("atmos") || tags.includes("pad") || tags.includes("ambient") || tags.includes("atmosphere")) {
    return "pad";
  }
  if (/^(LD|LEAD)[\s_-]/i.test(name) || cat.includes("lead") || tags.includes("lead")) {
    return "lead";
  }
  if (/^(KY|KEY|PL|PLK|PLUCK|PIANO|SYN)[\s_-]/i.test(name) || cat.includes("key") || cat.includes("pluck") || tags.includes("keys") || tags.includes("pluck")) {
    return "keys";
  }
  if (combined.includes("chord")) {
    return "chords";
  }
  return "keys";
}

function getDefaultVariationIndex(assetId: string, category: PresetMidiCategory): number {
  if (category === "arp") return 0;
  let hash = 0;
  for (let i = 0; i < assetId.length; i++) {
    hash = (hash * 31 + assetId.charCodeAt(i)) >>> 0;
  }
  return hash % MIDI_BANKS[category].length;
}

function parseMidiFile(buffer: ArrayBuffer): {
  notes: MidiRollNote[];
  detectedBpm: number | null;
} {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 14) return { notes: [], detectedBpm: null };

  const readUint32 = (offset: number) =>
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0;

  const readUint16 = (offset: number) => (bytes[offset] << 8) | bytes[offset + 1];

  const headerId = String.fromCharCode(...bytes.slice(0, 4));
  if (headerId !== "MThd") return { notes: [], detectedBpm: null };

  const headerLength = readUint32(4);
  const ticksPerQuarter = readUint16(12) || 480;
  const ticksPer16th = ticksPerQuarter / 4;

  let cursor = 8 + headerLength;
  const rawEvents: { tick: number; noteNum: number; channel: number; on: boolean }[] = [];
  let detectedBpm: number | null = null;

  while (cursor + 8 <= bytes.length) {
    const chunkId = String.fromCharCode(...bytes.slice(cursor, cursor + 4));
    const chunkLen = readUint32(cursor + 4);
    const trackStart = cursor + 8;
    const trackEnd = Math.min(bytes.length, trackStart + chunkLen);

    if (chunkId === "MTrk") {
      let pos = trackStart;
      let absTick = 0;
      let runningStatus = 0;

      while (pos < trackEnd) {
        let delta = 0;
        while (pos < trackEnd) {
          const b = bytes[pos++];
          delta = (delta << 7) | (b & 0x7f);
          if ((b & 0x80) === 0) break;
        }
        absTick += delta;
        if (pos >= trackEnd) break;

        let status = bytes[pos];
        if (status < 0x80) {
          status = runningStatus;
        } else {
          pos++;
          if (status < 0xf0) runningStatus = status;
        }

        const eventType = status & 0xf0;
        const channel = status & 0x0f;

        if (eventType === 0x90 || eventType === 0x80) {
          const noteNum = bytes[pos++];
          const velocity = bytes[pos++];
          const isNoteOn = eventType === 0x90 && velocity > 0;
          rawEvents.push({ tick: absTick, noteNum, channel, on: isNoteOn });
        } else if (eventType === 0xa0 || eventType === 0xb0 || eventType === 0xe0) {
          pos += 2;
        } else if (eventType === 0xc0 || eventType === 0xd0) {
          pos += 1;
        } else if (status === 0xff) {
          const metaType = bytes[pos++];
          let metaLen = 0;
          while (pos < trackEnd) {
            const b = bytes[pos++];
            metaLen = (metaLen << 7) | (b & 0x7f);
            if ((b & 0x80) === 0) break;
          }
          if (metaType === 0x51 && metaLen === 3 && pos + 3 <= trackEnd && detectedBpm === null) {
            const usPerQuarter =
              (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
            if (usPerQuarter > 0) {
              const bpm = Math.round(60_000_000 / usPerQuarter);
              detectedBpm = Math.min(240, Math.max(40, bpm));
            }
          }
          pos += metaLen;
        } else if (status === 0xf0 || status === 0xf7) {
          let sysexLen = 0;
          while (pos < trackEnd) {
            const b = bytes[pos++];
            sysexLen = (sysexLen << 7) | (b & 0x7f);
            if ((b & 0x80) === 0) break;
          }
          pos += sysexLen;
        } else {
          break;
        }
      }
    }

    cursor = trackEnd;
  }

  rawEvents.sort((a, b) => a.tick - b.tick);

  const activeStarts = new Map<string, number>();
  const parsed: MidiRollNote[] = [];

  for (const ev of rawEvents) {
    let folded = ev.noteNum;
    while (folded < 36) folded += 12;
    while (folded > 72) folded -= 12;

    const matchedKey = ROLL_KEYS_ASC.find((k) => k.midiNum === folded);
    if (!matchedKey) continue;

    const mapKey = `${ev.channel}-${ev.noteNum}`;

    if (ev.on) {
      activeStarts.set(mapKey, ev.tick);
    } else if (activeStarts.has(mapKey)) {
      const startTick = activeStarts.get(mapKey)!;
      activeStarts.delete(mapKey);

      const startStep = Math.round(startTick / ticksPer16th);
      if (startStep >= TOTAL_STEPS) continue;

      const rawSteps = Math.max(1, Math.round((ev.tick - startTick) / ticksPer16th));
      const durationSteps = Math.min(TOTAL_STEPS - startStep, Math.min(32, rawSteps));

      parsed.push({
        id: `imp-${parsed.length}-${startStep}-${matchedKey.note}`,
        note: matchedKey.note,
        step: startStep,
        durationSteps,
      });
    }
  }

  return { notes: parsed.slice(0, 512), detectedBpm };
}

const FALLBACK_PACKS: Pack[] = [
  {
    id: "p1",
    title: "Midnight Serum & Analog Vol. 1",
    creator: "ProdPresets Sound Lab",
    coverGradient: "from-blue-600 via-indigo-600 to-cyan-500",
    description:
      "Lush analog-modeled pads, warm sub basses, and crisp modern plucks engineered for Serum and Analog Lab.",
    genre: "Melodic Trap / R&B",
  },
  {
    id: "p2",
    title: "Hyper-Vital & Omnisphere Textures",
    creator: "Kairo Audio",
    coverGradient: "from-sky-500 via-blue-700 to-slate-900",
    description:
      "Cinematic granular atmospheres, futuristic Vital leads, and tape-saturated songstarters.",
    genre: "Electronic / Ambient",
  },
  {
    id: "p3",
    title: "Velvet Soul & Boom Bap Drums",
    creator: "Nostalgic Sounds",
    coverGradient: "from-amber-500 via-orange-600 to-rose-600",
    description:
      "Dusty 24-bit acoustic drum breaks, vinyl-cut Rhodes chords, and warm bass loops.",
    genre: "Hip Hop / Soul",
  },
];

const FALLBACK_ASSETS: AudioAsset[] = [
  {
    id: "a1",
    filename: "PP_Midnight_Warm_Sub_Bass.fxp",
    packId: "p1",
    packTitle: "Midnight Serum & Analog Vol. 1",
    coverGradient: "from-blue-600 via-indigo-600 to-cyan-500",
    engine: "Serum",
    extension: ".fxp",
    category: "Bass",
    tags: ["bass", "sub", "trap", "analog", "warm"],
    duration: "0:06",
    musicalKey: "F min",
    bpm: 140,
    credits: 2,
    baseFreq: 110,
    waveformBars: "35,60,85,95,70,50,90,100,80,65,45,75,90,60,40,70,85,55,35,25,65,80,55,40",
  },
  {
    id: "a2",
    filename: "PP_Velvet_Juno_Pad_Lush.labx",
    packId: "p1",
    packTitle: "Midnight Serum & Analog Vol. 1",
    coverGradient: "from-blue-600 via-indigo-600 to-cyan-500",
    engine: "Analog Lab",
    extension: ".labx",
    category: "Pad",
    tags: ["pad", "chords", "rnb", "vintage", "lush"],
    duration: "0:08",
    musicalKey: "C# min",
    bpm: 95,
    credits: 2,
    baseFreq: 220,
    waveformBars: "25,40,55,70,85,95,90,85,80,75,85,90,80,70,60,50,45,35,30,20,40,55,45,30",
  },
  {
    id: "a3",
    filename: "PP_Glass_Arp_Sequence.vital",
    packId: "p2",
    packTitle: "Hyper-Vital & Omnisphere Textures",
    coverGradient: "from-sky-500 via-blue-700 to-slate-900",
    engine: "Vital",
    extension: ".vital",
    category: "Arp",
    tags: ["pluck", "arp", "melody", "electronic", "bright"],
    duration: "0:08",
    musicalKey: "A min",
    bpm: 128,
    credits: 2,
    baseFreq: 330,
    waveformBars: "90,45,85,40,95,50,80,35,90,45,85,40,75,35,80,40,65,30,50,25,75,40,60,30",
  },
  {
    id: "a4",
    filename: "PP_Celestial_Choir_Atmos.prt_omn",
    packId: "p2",
    packTitle: "Hyper-Vital & Omnisphere Textures",
    coverGradient: "from-sky-500 via-blue-700 to-slate-900",
    engine: "Omnisphere",
    extension: ".prt_omn",
    category: "Atmosphere",
    tags: ["ambient", "texture", "vocal", "cinematic", "pad"],
    duration: "0:12",
    musicalKey: "D# min",
    bpm: null,
    credits: 2,
    baseFreq: 261.63,
    waveformBars: "20,30,45,60,75,85,95,100,95,90,85,80,75,70,60,50,40,30,25,15,35,45,30,20",
  },
  {
    id: "a5",
    filename: "PP_90_Vinyl_Soul_Drum_Loop_Emin.wav",
    packId: "p3",
    packTitle: "Velvet Soul & Boom Bap Drums",
    coverGradient: "from-amber-500 via-orange-600 to-rose-600",
    engine: "WAV",
    extension: ".wav",
    category: "Drums",
    tags: ["drums", "hip hop", "soul", "grooves", "vinyl"],
    duration: "0:08",
    musicalKey: "E min",
    bpm: 90,
    credits: 2,
    baseFreq: 164.81,
    waveformBars: "95,40,75,30,90,45,85,35,95,40,80,30,90,45,75,35,85,40,60,25,80,35,65,30",
  },
  {
    id: "a6",
    filename: "PP_87_Dusty_Rhodes_Chords_Am.wav",
    packId: "p3",
    packTitle: "Velvet Soul & Boom Bap Drums",
    coverGradient: "from-amber-500 via-orange-600 to-rose-600",
    engine: "WAV",
    extension: ".wav",
    category: "Keys",
    tags: ["keys", "chords", "lo-fi hip hop", "rnb", "warm"],
    duration: "0:11",
    musicalKey: "A min",
    bpm: 87,
    credits: 2,
    baseFreq: 220,
    waveformBars: "75,85,70,60,80,90,75,65,85,80,70,60,75,85,70,55,45,35,25,20,60,70,50,35",
  },
];

const QUICK_TAGS = [
  "edm",
  "blissful",
  "bass",
  "pad",
  "chords",
  "pluck",
  "lead",
  "drums",
  "keys",
  "trap",
  "rnb",
  "ambient",
];

const PIANO_NOTES = [
  { note: "C3", keyBind: "a", freq: 130.81, isBlack: false, midiNum: 48 },
  { note: "C#3", keyBind: "w", freq: 138.59, isBlack: true, midiNum: 49 },
  { note: "D3", keyBind: "s", freq: 146.83, isBlack: false, midiNum: 50 },
  { note: "D#3", keyBind: "e", freq: 155.56, isBlack: true, midiNum: 51 },
  { note: "E3", keyBind: "d", freq: 164.81, isBlack: false, midiNum: 52 },
  { note: "F3", keyBind: "f", freq: 174.61, isBlack: false, midiNum: 53 },
  { note: "F#3", keyBind: "t", freq: 185.0, isBlack: true, midiNum: 54 },
  { note: "G3", keyBind: "g", freq: 196.0, isBlack: false, midiNum: 55 },
  { note: "G#3", keyBind: "y", freq: 207.65, isBlack: true, midiNum: 56 },
  { note: "A3", keyBind: "h", freq: 220.0, isBlack: false, midiNum: 57 },
  { note: "A#3", keyBind: "u", freq: 233.08, isBlack: true, midiNum: 58 },
  { note: "B3", keyBind: "j", freq: 246.94, isBlack: false, midiNum: 59 },
  { note: "C4", keyBind: "k", freq: 261.63, isBlack: false, midiNum: 60 },
  { note: "C#4", keyBind: "o", freq: 277.18, isBlack: true, midiNum: 61 },
  { note: "D4", keyBind: "l", freq: 293.66, isBlack: false, midiNum: 62 },
  { note: "D#4", keyBind: "p", freq: 311.13, isBlack: true, midiNum: 63 },
  { note: "E4", keyBind: ";", freq: 329.63, isBlack: false, midiNum: 64 },
];

function LogicPianoRoll({
  darkMode,
  rollNotes,
  setRollNotes,
  rollBpm,
  setRollBpm,
  isRollPlaying,
  onTogglePlay,
  currentStep,
  onSeekStep,
  activeNotes,
  onTriggerNote,
  importedMidiName,
  onImportMidiBuffer,
  onClickImportButton,
  activeMidiCategory,
  activeVariationIdx,
  isCustomUserMidi,
  onSelectVariation,
  onResetToPresetMidi,
  onUserEditedNotes,
  onClearNotes,
  onClose,
}: {
  darkMode: boolean;
  rollNotes: MidiRollNote[];
  setRollNotes: React.Dispatch<React.SetStateAction<MidiRollNote[]>>;
  rollBpm: number;
  setRollBpm: (bpm: number) => void;
  isRollPlaying: boolean;
  onTogglePlay: () => void;
  currentStep: number | null;
  onSeekStep: (step: number) => void;
  activeNotes: string[];
  onTriggerNote: (noteName: string, durationSec: number) => void;
  importedMidiName: string | null;
  onImportMidiBuffer: (buffer: ArrayBuffer, filename: string) => void;
  onClickImportButton: () => void;
  activeMidiCategory: PresetMidiCategory;
  activeVariationIdx: number;
  isCustomUserMidi: boolean;
  onSelectVariation: (idx: number) => void;
  onResetToPresetMidi: () => void;
  onUserEditedNotes: () => void;
  onClearNotes: () => void;
  onClose: () => void;
}) {
  const [panelHeight, setPanelHeight] = useState<number>(320);
  const [stepWidth, setStepWidth] = useState<number>(20);
  const [rowHeight, setRowHeight] = useState<number>(18);
  const [drawLengthSteps, setDrawLengthSteps] = useState<number>(4);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [isDragOverMidi, setIsDragOverMidi] = useState(false);
  const [autoScroll, setAutoScroll] = useState<boolean>(
