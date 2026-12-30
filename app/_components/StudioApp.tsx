"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Tone from "tone";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase";
import OnboardingTour, { type OnboardingTourStep } from "./OnboardingTour";
import {
  ensureUniquePackSlugs,
  getPackPath,
  slugifyPackTitle,
} from "@/lib/packSlug";
import {
  CHECKOUT_PLAN_META,
  formatSubscriptionPlanBadge,
  formatSubscriptionPlanLabel,
  isProfileSubscriptionPlan,
  normalizeCheckoutPlan,
  type BillingInterval,
  type CheckoutPlan,
  type ProfileSubscriptionPlan,
} from "@/lib/plans";
import {
  detectDesktopOS,
  ensureSynthFolderPermission,
  getDefaultSynthPresetPath,
  isFileSystemAccessSupported,
  listSynthFolders,
  pickAndSaveSynthFolder,
  removeSynthFolderHandle,
  savePresetToSynthFolder,
  type DesktopOS,
  type StoredSynthFolder,
} from "@/lib/synthFolders";

declare global {
  interface Window {
    fbq?: (
      command: "track" | "trackCustom" | "init",
      eventName: string,
      params?: Record<string, unknown>,
      options?: { eventID?: string }
    ) => void;
  }
}

function trackPixelEvent(
  eventName: string,
  params?: Record<string, unknown>,
  eventId?: string
) {
  if (typeof window !== "undefined" && typeof window.fbq === "function") {
    window.fbq("track", eventName, params, eventId ? { eventID: eventId } : undefined);
  }
}

type TabType = "Home" | "Presets" | "Packs" | "My Library";
type SynthEngine = "All" | "Analog Lab" | "Serum" | "Vital";
type PresetSortMode = "newest" | "for_you" | "popular";
type PianoRollToolMode = "pointer" | "pencil";
type LegalDocType = "terms" | "privacy" | "license" | "refund" | null;
type PendingPostAuthAction =
  | { kind: "subscription"; plan: CheckoutPlan }
  | { kind: "topup" }
  | { kind: "payment_modal"; plan: CheckoutPlan };

const PENDING_POST_AUTH_KEY = "vp_pending_post_auth_action";

// Paste your hosted 30-45s studio demo .mp4 URL here when ready (e.g. from Supabase Storage)
const DEMO_VIDEO_URL: string | null = null;

interface ProducerImageItem {
  id: string;
  alt: string;
  image?: string | null;
  gradient: string;
  name?: string;
  verified?: boolean;
  credits?: string[];
}

const PRODUCER_STREAM_IMAGES: ProducerImageItem[] = [
  {
    id: "prod-kxvi",
    alt: "KXVI — Sound designer",
    image: "/producers/kxvi.jpg",
    gradient: "from-blue-600 via-indigo-600 to-cyan-500",
    name: "KXVI",
    verified: true,
    credits: [
      "3x Grammy Nominee",
      "1.2 Billion Streams",
      "Credits: Future, 21 Savage, SZA & more",
    ],
  },
  {
    id: "prod-daniel-saint",
    alt: "Daniel Saint — Sound designer",
    image: "/producers/daniel-saint.jpg",
    gradient: "from-sky-500 via-blue-600 to-violet-600",
    name: "Daniel Saint",
    verified: true,
    credits: [
      "Credits: Ali Gatie, Powfu, Phora & more",
      "85 Million Streams",
      "1 Million Followers Across All Platforms",
    ],
  },
  {
    id: "prod-iiinfinite",
    alt: "Prod. by IIInfinite — Sound designer",
    image: "/producers/iiinfinite.jpg",
    gradient: "from-indigo-600 via-blue-500 to-cyan-400",
    name: "Prod. by IIInfinite",
    verified: true,
    credits: [
      "Platinum / Billboard Charting Producer",
      "250 Million Streams",
      "Credits: BigXthaPlug, E-40 & more",
    ],
  },
  {
    id: "prod-jordan-fox",
    alt: "Jordan Fox — Sound designer",
    image: "/producers/jordan-fox.jpg",
    gradient: "from-cyan-500 via-blue-600 to-indigo-700",
    name: "Jordan Fox",
    verified: true,
    credits: [
      "Platinum / Billboard Charting Producer",
      "Credits: Drake, Migos, NAV & more",
      "500 Million+ Streams",
    ],
  },
  {
    id: "prod-beautiful-beats",
    alt: "Beautiful Beats — Sound designer",
    image: "/producers/beautiful-beats.jpg",
    gradient: "from-blue-500 via-cyan-500 to-indigo-600",
    name: "Beautiful Beats",
    verified: true,
    credits: [
      "100 Million Streams",
      "Credits: K-Camp, Maverick City Music & more",
      "300k Followers Across All Platforms",
    ],
  },
];

function UiIcon({
  name,
  className = "w-3.5 h-3.5 shrink-0",
}: {
  name:
    | "home"
    | "sliders"
    | "layers"
    | "download"
    | "search"
    | "play"
    | "stop"
    | "close"
    | "check"
    | "lock"
    | "pencil"
    | "reset"
    | "follow"
    | "expand"
    | "shrink"
    | "upload"
    | "piano"
    | "midi"
    | "audio"
    | "folder"
    | "copy"
    | "monitor"
    | "arrow-right"
    | "chevron-down"
    | "crown";
  className?: string;
}) {
  switch (name) {
    case "home":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1v-9.5z" />
        </svg>
      );
    case "sliders":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          <circle cx="9" cy="6" r="2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="12" r="2" fill="currentColor" stroke="none" />
          <circle cx="11" cy="18" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case "layers":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3L2 8l10 5 10-5-10-5z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M2 12l10 5 10-5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M2 16l10 5 10-5" />
        </svg>
      );
    case "download":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16" />
        </svg>
      );
    case "search":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 20l-3.5-3.5" />
        </svg>
      );
    case "play":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M7 5.5v13l11-6.5-11-6.5z" />
        </svg>
      );
    case "stop":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <rect x="6" y="6" width="12" height="12" rx="1.5" />
        </svg>
      );
    case "close":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case "check":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      );
    case "lock":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 11V7a4 4 0 018 0v4" />
        </svg>
      );
    case "pencil":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
        </svg>
      );
    case "reset":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v5h5" />
        </svg>
      );
    case "follow":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h14m0 0l-4-4m4 4l-4 4" />
        </svg>
      );
    case "expand":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      );
    case "shrink":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 9H4V4M15 15h5v5M4 9l6-6M20 15l-6 6" />
        </svg>
      );
    case "upload":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M4 19h16" />
        </svg>
      );
    case "piano":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path strokeLinecap="round" d="M8 5v6.5M12 5v6.5M16 5v6.5M8 19v-7.5M16 19v-7.5" />
        </svg>
      );
    case "midi":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="8.5" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="12" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="10.5" r="1.2" fill="currentColor" stroke="none" />
          <path strokeLinecap="round" d="M8.5 15h7" />
        </svg>
      );
    case "audio":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
        </svg>
      );
    case "folder":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4.2a2 2 0 011.5.68L12.2 7.3A2 2 0 0013.7 8H19a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
      );
    case "copy":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
        </svg>
      );
    case "monitor":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 20h8M12 16v4" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m0 0l-5-5m5 5l-5 5" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      );
    case "crown":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} className={className} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 21h15" />
        </svg>
      );
  }
}

interface DropdownOption {
  value: string;
  label: string;
}

function ThemeDropdown({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (nextValue: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={`px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-all whitespace-nowrap ${
          open
            ? "bg-blue-600/15 border-blue-500 text-white shadow-sm shadow-blue-600/20"
            : "bg-[#0d0f15] border-white/[0.09] text-zinc-200 hover:border-cyan-400/45 hover:bg-white/[0.04]"
        }`}
      >
        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
          {label}:
        </span>
        <span className="font-semibold text-white">{selectedOption?.label}</span>
        <UiIcon
          name="chevron-down"
          className={`w-3.5 h-3.5 text-cyan-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 mt-1.5 min-w-[185px] z-30 rounded-xl border border-white/[0.1] bg-[#11131a] p-1 shadow-2xl backdrop-blur-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? "bg-blue-600/20 text-cyan-300 font-semibold"
                    : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <span>{opt.label}</span>
                {isSelected && <UiIcon name="check" className="w-3.5 h-3.5 text-cyan-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface AudioAsset {
  id: string;
  filename: string;
  storagePath?: string;
  previewPath?: string | null;
  spritePath?: string | null;
  midiPath?: string | null;
  spriteBars: number;
  packId: string;
  packTitle: string;
  coverGradient: string;
  coverImage?: string | null;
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
  createdAt?: string | null;
  unlockCount?: number;
}

interface Pack {
  id: string;
  slug: string;
  title: string;
  creator: string;
  coverGradient: string;
  coverImage?: string | null;
  description: string;
  genre: string;
}

interface MidiRollNote {
  id: string;
  note: string;
  step: number;
  durationSteps: number;
  velocity?: number;
}

interface RollKeyInfo {
  note: string;
  midiNum: number;
  freq: number;
  isBlack: boolean;
  isC: boolean;
}

interface SpriteVoice {
  source: Tone.ToneBufferSource;
  gain: Tone.Gain;
}

type VoiceMap = Map<string, SpriteVoice[]>;

interface ActivePreviewVoice {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
}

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
const STEPS_PER_BAR = 32;
const TOTAL_STEPS = TOTAL_BARS * STEPS_PER_BAR;
const SPRITE_LOW_MIDI = 36;
const SPRITE_HIGH_MIDI = 84;
const SPRITE_NOTE_COUNT = 49;
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FAST_CUT_SEC = 0.015;
const LIVE_RELEASE_SEC = 0.06;
const TIMED_NOTE_ANTI_CLICK_SEC = 0.03;
const PREVIEW_FADE_OUT_TC = 0.03;
const PREVIEW_FADE_IN_TC = 0.025;

const PREFIX_EXPANSIONS: Record<string, string[]> = {
  ky: ["key", "keys", "piano", "synth keys"],
  ld: ["lead", "leads", "synth lead"],
  bs: ["bass", "basses", "sub", "808"],
  ba: ["bass", "basses", "sub", "808"],
  pd: ["pad", "pads", "atmosphere", "ambient"],
  pl: ["pluck", "plucks"],
  bl: ["bell", "bells", "pluck", "plucks", "mallet"],
  br: ["brass", "horn", "synth brass", "chord"],
  ch: ["chord", "chords", "stab"],
  sq: ["seq", "sequence", "sequencer", "arp"],
  arp: ["arp", "arpeggio", "sequence"],
  st: ["string", "strings"],
  fx: ["fx", "effect", "riser", "impact"],
  vo: ["vocal", "vox", "choir"],
  dr: ["drum", "drums", "perc", "percussion"],
};

const SYNONYM_MAP: Record<string, string[]> = {
  key: ["keys", "piano", "ep", "rhodes", "wurli", "organ", "clav"],
  keys: ["key", "piano", "ep", "rhodes", "wurli", "organ", "clav"],
  piano: ["key", "keys", "ep", "grand", "upright"],
  pad: ["pads", "ambient", "atmosphere", "swell", "wash", "drone", "strings"],
  pads: ["pad", "ambient", "atmosphere", "swell", "wash", "drone", "strings"],
  lead: ["leads", "solo", "melody", "saw", "sync"],
  leads: ["lead", "solo", "melody", "saw", "sync"],
  bass: ["basses", "sub", "808", "reese", "low", "punchy", "phat"],
  basses: ["bass", "sub", "808", "reese", "low", "punchy", "phat"],
  pluck: ["plucks", "mallet", "bell", "poly"],
  plucks: ["pluck", "mallet", "bell", "poly"],
  bell: ["bells", "pluck", "plucks", "airy", "bright", "glassy"],
  brass: ["horn", "warm", "vintage", "80s", "analog", "wide"],
  arp: ["arpeggio", "sequence", "seq", "melody", "pluck"],
  chord: ["chords", "stab", "stabs", "keys", "brass"],
  chords: ["chord", "stab", "stabs", "keys", "brass"],
  soft: ["gentle", "mellow", "warm", "smooth", "lush", "delicate", "chill", "calm", "ambient"],
  warm: ["soft", "analog", "vintage", "lush", "rich", "tape", "nostalgic", "soulful"],
  hard: ["aggressive", "heavy", "dirty", "distorted", "gritty", "harsh", "screech", "punchy"],
  aggressive: ["hard", "heavy", "dirty", "distorted", "gritty"],
  dark: ["moody", "deep", "eerie", "ominous", "noir"],
  bright: ["airy", "crisp", "shiny", "sparkle", "clean", "glassy"],
  dreamy: ["ethereal", "lush", "ambient", "floating", "nostalgic", "soft", "dreamscape"],
  analog: ["vintage", "retro", "warm", "tape", "classic", "nostalgic", "vhs"],
  vintage: ["analog", "retro", "warm", "tape", "nostalgic", "vhs", "80s"],
  serum: ["xfer", "serumpreset"],
  vital: ["vital"],
  analoglab: ["analog", "lab", "arturia", "labx"],
};

const SYNTH_NOISE_WORDS = new Set([
  "serum",
  "serumpreset",
  "xfer",
  "vital",
  "analoglab",
  "lab",
  "labx",
  "arturia",
  "fxp",
  "preset",
  "presets",
]);

const RELATED_CATEGORY_MAP: Record<string, string[]> = {
  keys: ["pads", "plucks", "brass", "lead", "arp", "texture"],
  key: ["pads", "plucks", "brass", "lead", "arp", "texture"],
  pads: ["keys", "texture", "vocal", "brass", "plucks", "arp"],
  pad: ["keys", "texture", "vocal", "brass", "plucks", "arp"],
  plucks: ["keys", "arp", "lead", "pads", "brass"],
  pluck: ["keys", "arp", "lead", "pads", "brass"],
  lead: ["arp", "brass", "plucks", "keys", "bass"],
  leads: ["arp", "brass", "plucks", "keys", "bass"],
  arp: ["lead", "plucks", "keys", "pads", "bass"],
  brass: ["keys", "lead", "pads", "bass"],
  bass: ["lead", "brass", "drums", "keys", "arp"],
  texture: ["pads", "vocal", "keys", "arp"],
  vocal: ["pads", "texture", "keys", "lead"],
  drums: ["bass", "plucks", "arp", "texture"],
};

function normalizeSearchWord(w: string): string {
  const cleaned = w.replace(/[^a-z0-9#]/g, "");
  if (cleaned.length <= 3) return cleaned;
  return cleaned.replace(/(s|es)$/, "");
}

function scoreAssetSearchMatch(item: AudioAsset, rawQuery: string, queryTokens: string[]): number {
  if (queryTokens.length === 0) return 1;

  const cleanName = item.filename
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

  const prefixMatch = item.filename.match(/^([A-Za-z]{2,3})[_-]/);
  const prefixTerms = prefixMatch
    ? PREFIX_EXPANSIONS[prefixMatch[1].toLowerCase()] ?? []
    : [];

  const rawWords = [
    ...cleanName.split(/\s+/),
    ...item.category.toLowerCase().split(/\s+/),
    ...item.engine.toLowerCase().split(/\s+/),
    ...item.packTitle.toLowerCase().split(/\s+/),
    ...item.tags.flatMap((t) => t.toLowerCase().split(/\s+/)),
    ...(item.musicalKey ? item.musicalKey.toLowerCase().split(/\s+/) : []),
    ...prefixTerms,
  ].filter(Boolean);

  const normalizedSet = new Set<string>();
  for (const w of rawWords) {
    normalizedSet.add(w);
    normalizedSet.add(normalizeSearchWord(w));
  }

  const fullBlob = `${cleanName} ${item.category} ${item.engine} ${item.packTitle} ${item.tags.join(" ")} ${item.musicalKey} ${prefixTerms.join(" ")}`.toLowerCase();

  let score = 0;

  if (cleanName.includes(rawQuery)) {
    score += 40;
  } else if (fullBlob.includes(rawQuery)) {
    score += 20;
  }

  for (const token of queryTokens) {
    const normToken = normalizeSearchWord(token);
    const variants = new Set<string>([
      token,
      normToken,
      ...(SYNONYM_MAP[token] ?? []),
      ...(SYNONYM_MAP[normToken] ?? []),
    ]);

    let tokenMatched = false;

    for (const variant of variants) {
      if (normalizedSet.has(variant)) {
        score += variant === token || variant === normToken ? 12 : 7;
        tokenMatched = true;
        break;
      }
      if (
        variant.length >= 3 &&
        rawWords.some((w) => w.startsWith(variant) || (w.length >= 4 && w.includes(variant)))
      ) {
        score += 8;
        tokenMatched = true;
        break;
      }
    }

    if (!tokenMatched) {
      return 0;
    }
  }

  return score;
}

function extractSoundDescriptors(item: AudioAsset): Set<string> {
  const cleanName = item.filename
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

  const prefixMatch = item.filename.match(/^([A-Za-z]{2,3})[_-]/);
  const prefixTerms = prefixMatch
    ? PREFIX_EXPANSIONS[prefixMatch[1].toLowerCase()] ?? []
    : [];

  const packWords = new Set(
    item.packTitle
      .toLowerCase()
      .split(/[\s,._-]+/)
      .map(normalizeSearchWord)
      .filter(Boolean)
  );

  const rawWords = [
    ...cleanName.split(/\s+/),
    ...item.category.toLowerCase().split(/\s+/),
    ...item.tags.flatMap((t) => t.toLowerCase().split(/\s+/)),
    ...prefixTerms,
  ].filter(Boolean);

  const descriptors = new Set<string>();
  for (const w of rawWords) {
    const norm = normalizeSearchWord(w);
    if (norm.length < 2) continue;
    if (SYNTH_NOISE_WORDS.has(w) || SYNTH_NOISE_WORDS.has(norm)) continue;
    if (packWords.has(norm)) continue;
    descriptors.add(norm);
  }
  return descriptors;
}

function computeSimilarityScore(
  candidate: AudioAsset,
  seeds: AudioAsset[],
  queryTokens: string[] = []
): number {
  const candCat = (candidate.category || "").toLowerCase();
  const candDescriptors = extractSoundDescriptors(candidate);
  const candExpanded = new Set<string>(candDescriptors);
  for (const d of candDescriptors) {
    for (const syn of SYNONYM_MAP[d] ?? []) {
      candExpanded.add(normalizeSearchWord(syn));
    }
  }

  let sim = 0;

  if (seeds.length > 0) {
    let seedSum = 0;
    for (const seed of seeds) {
      let pairScore = 0;
      const seedCat = (seed.category || "").toLowerCase();
      if (candCat && seedCat) {
        if (candCat === seedCat) {
          pairScore += 18;
        } else {
          const related = RELATED_CATEGORY_MAP[seedCat] ?? [];
          const relIdx = related.indexOf(candCat);
          if (relIdx !== -1) {
            pairScore += relIdx < 2 ? 7 : 4;
          }
        }
      }

      const seedDescriptors = extractSoundDescriptors(seed);
      let descMatches = 0;
      let synMatches = 0;
      for (const sd of seedDescriptors) {
        if (candDescriptors.has(sd)) {
          descMatches += 1;
        } else if (candExpanded.has(sd)) {
          synMatches += 1;
        }
      }
      pairScore += Math.min(24, descMatches * 8 + synMatches * 4);

      if (
        candidate.musicalKey &&
        seed.musicalKey &&
        candidate.musicalKey.toLowerCase() === seed.musicalKey.toLowerCase()
      ) {
        pairScore += 3;
      }

      if (
        typeof candidate.bpm === "number" &&
        typeof seed.bpm === "number" &&
        Math.abs(candidate.bpm - seed.bpm) <= 15
      ) {
        pairScore += 2;
      }

      seedSum += pairScore;
    }
    sim += seedSum / seeds.length;
  }

  for (const rawToken of queryTokens) {
    const token = rawToken.toLowerCase();
    const norm = normalizeSearchWord(token);
    if (norm.length < 2 || SYNTH_NOISE_WORDS.has(token) || SYNTH_NOISE_WORDS.has(norm)) {
      continue;
    }
    if (candDescriptors.has(norm)) {
      sim += 7;
    } else if (candExpanded.has(norm)) {
      sim += 4;
    }
  }

  if (sim > 0) {
    sim += Math.min(2, (candidate.unlockCount ?? 0) * 0.15);
  }

  return sim;
}

function rankSimilarAssets(
  candidates: AudioAsset[],
  seeds: AudioAsset[],
  queryTokens: string[] = []
): AudioAsset[] {
  const scored = candidates
    .map((item) => ({ item, sim: computeSimilarityScore(item, seeds, queryTokens) }))
    .filter((entry) => entry.sim > 0)
    .sort((a, b) => {
      if (b.sim !== a.sim) return b.sim - a.sim;
      return (b.item.unlockCount ?? 0) - (a.item.unlockCount ?? 0);
    });

  if (scored.length <= 1) {
    return scored.map((s) => s.item);
  }

  const tiers = new Map<number, typeof scored>();
  for (const entry of scored) {
    const tierKey = Math.floor(entry.sim / 6);
    const list = tiers.get(tierKey);
    if (list) list.push(entry);
    else tiers.set(tierKey, [entry]);
  }

  const orderedTierKeys = Array.from(tiers.keys()).sort((a, b) => b - a);
  const primarySeedEngine = seeds[0]?.engine ?? null;
  const result: AudioAsset[] = [];

  for (const tierKey of orderedTierKeys) {
    const tierItems = tiers.get(tierKey)!;
    const byEngine = new Map<string, AudioAsset[]>();
    for (const { item } of tierItems) {
      const list = byEngine.get(item.engine);
      if (list) list.push(item);
      else byEngine.set(item.engine, [item]);
    }

    const engines = Array.from(byEngine.keys()).sort((a, b) => {
      if (primarySeedEngine) {
        if (a === primarySeedEngine && b !== primarySeedEngine) return 1;
        if (b === primarySeedEngine && a !== primarySeedEngine) return -1;
      }
      return a.localeCompare(b);
    });

    let remaining = true;
    while (remaining) {
      remaining = false;
      for (const eng of engines) {
        const list = byEngine.get(eng);
        if (list && list.length > 0) {
          result.push(list.shift()!);
          if (list.length > 0) remaining = true;
        }
      }
    }
  }

  return result;
}

function engineToPathSegment(engine: SynthEngine): string | null {
  switch (engine) {
    case "Serum":
      return "Serum";
    case "Analog Lab":
      return "Analog%20Lab";
    case "Vital":
      return "Vital";
    case "All":
    default:
      return null;
  }
}

function parseEngineFromSegment(segment: string): SynthEngine | null {
  const decoded = decodeURIComponent(segment).trim().toLowerCase();
  if (decoded === "serum") return "Serum";
  if (decoded === "analog lab" || decoded === "analog-lab" || decoded === "analoglab") {
    return "Analog Lab";
  }
  if (decoded === "vital") return "Vital";
  if (decoded === "all") return "All";
  return null;
}

function getPathForState(
  tab: TabType,
  pack: Pack | null,
  engine: SynthEngine,
  isAuthenticated: boolean
): string {
  if (pack) {
    return getPackPath(pack);
  }
  switch (tab) {
    case "Presets": {
      const seg = engineToPathSegment(engine);
      return seg ? `/presets/${seg}` : "/presets";
    }
    case "Packs":
      return "/packs";
    case "My Library":
      return "/library";
    case "Home":
    default:
      return isAuthenticated ? "/home" : "/";
  }
}

function foldMidiToSpriteRange(midiNum: number): number {
  let m = Math.round(midiNum);
  while (m < SPRITE_LOW_MIDI) m += 12;
  while (m > SPRITE_HIGH_MIDI) m -= 12;
  return m;
}

function midiNumberToNoteName(midiNum: number): string {
  const folded = foldMidiToSpriteRange(midiNum);
  const name = NOTE_NAMES[folded % 12];
  const octave = Math.floor(folded / 12) - 2;
  return `${name}${octave}`;
}

function midiNumberToFreq(midiNum: number): number {
  return 440 * Math.pow(2, (midiNum - 69) / 12);
}

const ROLL_KEYS_ASC: RollKeyInfo[] = Array.from({ length: SPRITE_NOTE_COUNT }, (_, i) => {
  const midiNum = SPRITE_LOW_MIDI + i;
  const name = NOTE_NAMES[midiNum % 12];
  const note = midiNumberToNoteName(midiNum);
  const isBlack = name.includes("#");
  const freq = midiNumberToFreq(midiNum);
  return { note, midiNum, freq, isBlack, isC: name === "C" };
});

const ROLL_ROWS: RollKeyInfo[] = [...ROLL_KEYS_ASC].reverse();

function getMidiNumberForNoteName(noteName: string): number {
  const found = ROLL_KEYS_ASC.find((k) => k.note === noteName);
  if (found) return found.midiNum;
  const match = noteName.match(/^([A-G]#?)(-?\d+)$/);
  if (!match) return 60;
  const idx = NOTE_NAMES.indexOf(match[1]);
  const oct = parseInt(match[2], 10);
  if (idx === -1 || Number.isNaN(oct)) return 60;
  return foldMidiToSpriteRange((oct + 2) * 12 + idx);
}

function keyStringToSemitoneOffset(musicalKey?: string | null): number | null {
  if (!musicalKey) return null;
  const trimmed = musicalKey.trim();
  const match = trimmed.match(/^([A-G])([#b]?)/i);
  if (!match) return null;
  const letter = match[1].toUpperCase();
  const accidental = match[2] || "";
  const baseMap: Record<string, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  let semi = baseMap[letter];
  if (semi === undefined) return null;
  if (accidental === "#") semi = (semi + 1) % 12;
  if (accidental === "b") semi = (semi + 11) % 12;
  return semi;
}

function transposeNotesToKey(notes: MidiRollNote[], musicalKey?: string | null): MidiRollNote[] {
  const targetOffset = keyStringToSemitoneOffset(musicalKey);
  if (targetOffset === null || targetOffset === 0 || notes.length === 0) {
    return notes;
  }

  const signedShift = targetOffset > 6 ? targetOffset - 12 : targetOffset;

  return notes.map((n) => {
    const baseMidi = getMidiNumberForNoteName(n.note);
    const shiftedNote = midiNumberToNoteName(baseMidi + signedShift);
    return {
      ...n,
      note: shiftedNote,
    };
  });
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
  const ticksPer32nd = ticksPerQuarter / 8;

  let cursor = 8 + headerLength;
  const rawEvents: {
    tick: number;
    noteNum: number;
    channel: number;
    on: boolean;
    velocity: number;
  }[] = [];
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
          rawEvents.push({ tick: absTick, noteNum, channel, on: isNoteOn, velocity });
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

  const activeStarts = new Map<string, { tick: number; velocity: number }>();
  const parsed: MidiRollNote[] = [];

  for (const ev of rawEvents) {
    const folded = foldMidiToSpriteRange(ev.noteNum);
    const matchedKey = ROLL_KEYS_ASC.find((k) => k.midiNum === folded);
    if (!matchedKey) continue;

    const mapKey = `${ev.channel}-${ev.noteNum}`;

    if (ev.on) {
      activeStarts.set(mapKey, { tick: ev.tick, velocity: ev.velocity });
    } else if (activeStarts.has(mapKey)) {
      const started = activeStarts.get(mapKey)!;
      activeStarts.delete(mapKey);

      const startStep = Math.round(started.tick / ticksPer32nd);
      if (startStep >= TOTAL_STEPS) continue;

      const rawSteps = Math.max(1, Math.round((ev.tick - started.tick) / ticksPer32nd));
      const durationSteps = Math.min(TOTAL_STEPS - startStep, Math.min(128, rawSteps));
      const normalizedVelocity = Math.max(0.15, Math.min(1, started.velocity / 127));

      parsed.push({
        id: `imp-${parsed.length}-${startStep}-${matchedKey.note}`,
        note: matchedKey.note,
        step: startStep,
        durationSteps,
        velocity: normalizedVelocity,
      });
    }
  }

  const cappedNotes = parsed.slice(0, 512);

  if (cappedNotes.length > 0) {
    const earliestStep = Math.min(...cappedNotes.map((n) => n.step));
    const barFiveStartStep = 4 * STEPS_PER_BAR;
    const barSixStartStep = 5 * STEPS_PER_BAR;

    if (earliestStep >= barFiveStartStep && earliestStep < barSixStartStep) {
      for (const n of cappedNotes) {
        n.step = Math.max(0, n.step - barFiveStartStep);
      }
    }
  }

  if (cappedNotes.length > 1) {
    const sorted = [...cappedNotes].sort((a, b) => a.step - b.step);
    for (let i = 0; i < sorted.length - 1; i++) {
      const curr = sorted[i];
      const next = sorted[i + 1];
      const currEnd = curr.step + curr.durationSteps;
      const gap = next.step - currEnd;
      if (gap > 0 && gap <= 2) {
        curr.durationSteps = Math.min(TOTAL_STEPS - curr.step, next.step - curr.step);
      }
    }
  }

  return { notes: cappedNotes, detectedBpm };
}

const BASE_PIANO_KEYS = [
  { keyBind: "a", baseMidi: 60, isBlack: false },
  { keyBind: "w", baseMidi: 61, isBlack: true },
  { keyBind: "s", baseMidi: 62, isBlack: false },
  { keyBind: "e", baseMidi: 63, isBlack: true },
  { keyBind: "d", baseMidi: 64, isBlack: false },
  { keyBind: "f", baseMidi: 65, isBlack: false },
  { keyBind: "t", baseMidi: 66, isBlack: true },
  { keyBind: "g", baseMidi: 67, isBlack: false },
  { keyBind: "y", baseMidi: 68, isBlack: true },
  { keyBind: "h", baseMidi: 69, isBlack: false },
  { keyBind: "u", baseMidi: 70, isBlack: true },
  { keyBind: "j", baseMidi: 71, isBlack: false },
  { keyBind: "k", baseMidi: 72, isBlack: false },
  { keyBind: "o", baseMidi: 73, isBlack: true },
  { keyBind: "l", baseMidi: 74, isBlack: false },
  { keyBind: "p", baseMidi: 75, isBlack: true },
  { keyBind: ";", baseMidi: 76, isBlack: false },
];

function LogicPianoRoll({
  rollNotes,
  setRollNotes,
  rollBpm,
  setRollBpm,
  isPresetMidiLocked,
  bpmDisclaimer,
  onAttemptLockedBpm,
  onUnlockBpm,
  isRollPlaying,
  onTogglePlay,
  currentStep,
  onSeekStep,
  activeNotes,
  onTriggerNote,
  importedMidiName,
  onImportMidiBuffer,
  onClickImportButton,
  onUserEditedNotes,
  onClearNotes,
  onClose,
}: {
  rollNotes: MidiRollNote[];
  setRollNotes: React.Dispatch<React.SetStateAction<MidiRollNote[]>>;
  rollBpm: number;
  setRollBpm: (bpm: number) => void;
  isPresetMidiLocked: boolean;
  bpmDisclaimer: string | null;
  onAttemptLockedBpm: () => void;
  onUnlockBpm: () => void;
  isRollPlaying: boolean;
  onTogglePlay: () => void;
  currentStep: number | null;
  onSeekStep: (step: number) => void;
  activeNotes: string[];
  onTriggerNote: (noteName: string, durationSec: number, velocity?: number) => void;
  importedMidiName: string | null;
  onImportMidiBuffer: (buffer: ArrayBuffer, filename: string) => void;
  onClickImportButton: () => void;
  onUserEditedNotes: () => void;
  onClearNotes: () => void;
  onClose: () => void;
}) {
  const [panelHeight, setPanelHeight] = useState<number>(320);
  const [stepWidth, setStepWidth] = useState<number>(16);
  const [rowHeight, setRowHeight] = useState<number>(18);
  const [drawLengthSteps, setDrawLengthSteps] = useState<number>(8);
  const [toolMode, setToolMode] = useState<PianoRollToolMode>("pointer");
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    additive: boolean;
  } | null>(null);
  const [isDragOverMidi, setIsDragOverMidi] = useState(false);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);

  const [bpmInput, setBpmInput] = useState<string>(String(rollBpm));
  useEffect(() => {
    setBpmInput(String(rollBpm));
  }, [rollBpm]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  useEffect(() => {
    if (!hasAutoScrolledRef.current && scrollContainerRef.current) {
      hasAutoScrolledRef.current = true;
      scrollContainerRef.current.scrollTop = Math.max(0, 10 * rowHeight);
    }
  }, [rowHeight]);

  useEffect(() => {
    if (!isRollPlaying || !autoScroll || currentStep === null) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const keyboardColWidth = 56;
    const visibleGridWidth = Math.max(120, container.clientWidth - keyboardColWidth);
    const playheadX = currentStep * stepWidth;

    if (currentStep === 0) {
      container.scrollTo({ left: 0, behavior: "auto" });
      return;
    }

    const leftBound = container.scrollLeft;
    const rightTrigger = leftBound + visibleGridWidth * 0.85;

    if (playheadX > rightTrigger || playheadX < leftBound) {
      const targetLeft = Math.max(0, playheadX - visibleGridWidth * 0.15);
      container.scrollTo({ left: targetLeft, behavior: "smooth" });
    }
  }, [currentStep, isRollPlaying, autoScroll, stepWidth]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if ((e.key === "Backspace" || e.key === "Delete") && selectedNoteIds.length > 0) {
        e.preventDefault();
        const removeSet = new Set(selectedNoteIds);
        setRollNotes((prev) => prev.filter((n) => !removeSet.has(n.id)));
        setSelectedNoteIds([]);
        onUserEditedNotes();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNoteIds, setRollNotes, onUserEditedNotes]);

  const commitBpm = () => {
    if (isPresetMidiLocked) {
      onAttemptLockedBpm();
      setBpmInput(String(rollBpm));
      return;
    }
    const parsed = parseInt(bpmInput, 10);
    if (Number.isNaN(parsed)) {
      setBpmInput(String(rollBpm));
      return;
    }
    const clamped = Math.min(240, Math.max(40, parsed));
    setRollBpm(clamped);
    setBpmInput(String(clamped));
  };

  const handleStartPanelResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = panelHeight;

    const onMove = (moveEv: MouseEvent) => {
      const deltaY = startY - moveEv.clientY;
      const maxH = Math.floor(window.innerHeight * 0.72);
      setPanelHeight(Math.min(maxH, Math.max(180, startHeight + deltaY)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const rowIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    ROLL_ROWS.forEach((r, idx) => map.set(r.note, idx));
    return map;
  }, []);

  const selectedSet = useMemo(() => new Set(selectedNoteIds), [selectedNoteIds]);

  const handleNoteDragStart = (
    e: React.MouseEvent,
    note: MidiRollNote,
    mode: "move" | "resize"
  ) => {
    e.stopPropagation();
    e.preventDefault();

    const isAlreadySelected = selectedSet.has(note.id);
    const movingIds =
      mode === "move" && isAlreadySelected && selectedNoteIds.length > 1
        ? [...selectedNoteIds]
        : [note.id];

    if (!isAlreadySelected) {
      setSelectedNoteIds(e.shiftKey ? [...selectedNoteIds, note.id] : [note.id]);
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origStep = note.step;
    const origDuration = note.durationSteps;
    const origRowIdx = ROLL_ROWS.findIndex((r) => r.note === note.note);
    const snapshotMap = new Map<string, { step: number; rowIdx: number }>();

    rollNotes.forEach((n) => {
      if (movingIds.includes(n.id)) {
        snapshotMap.set(n.id, {
          step: n.step,
          rowIdx: rowIndexMap.get(n.note) ?? origRowIdx,
        });
      }
    });

    let lastAuditionedRow = origRowIdx;
    let didModify = false;

    const onMove = (moveEv: MouseEvent) => {
      const deltaSteps = Math.round((moveEv.clientX - startX) / stepWidth);

      if (mode === "resize") {
        const nextDur = Math.max(1, Math.min(TOTAL_STEPS - origStep, origDuration + deltaSteps));
        if (nextDur !== origDuration) didModify = true;
        setRollNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, durationSteps: nextDur } : n))
        );
      } else {
        const deltaRows = Math.round((moveEv.clientY - startY) / rowHeight);
        const nextRowIdx = Math.min(ROLL_ROWS.length - 1, Math.max(0, origRowIdx + deltaRows));
        const appliedDeltaRows = nextRowIdx - origRowIdx;

        let minDeltaStep = -Infinity;
        let maxDeltaStep = Infinity;
        snapshotMap.forEach((snap) => {
          minDeltaStep = Math.max(minDeltaStep, -snap.step);
          const item = rollNotes.find((rn) => rn.id === note.id);
          const itemDur = item ? item.durationSteps : origDuration;
          maxDeltaStep = Math.min(maxDeltaStep, TOTAL_STEPS - itemDur - snap.step);
        });
        const appliedDeltaSteps = Math.min(maxDeltaStep, Math.max(minDeltaStep, deltaSteps));

        if (appliedDeltaRows !== 0 || appliedDeltaSteps !== 0) {
          didModify = true;
        }

        if (nextRowIdx !== lastAuditionedRow) {
          lastAuditionedRow = nextRowIdx;
          onTriggerNote(ROLL_ROWS[nextRowIdx].note, 0.22, note.velocity ?? 0.9);
        }

        setRollNotes((prev) =>
          prev.map((n) => {
            const snap = snapshotMap.get(n.id);
            if (!snap) return n;
            const targetRow = Math.min(
              ROLL_ROWS.length - 1,
              Math.max(0, snap.rowIdx + appliedDeltaRows)
            );
            const targetStep = Math.min(
              TOTAL_STEPS - n.durationSteps,
              Math.max(0, snap.step + appliedDeltaSteps)
            );
            return {
              ...n,
              step: targetStep,
              note: ROLL_ROWS[targetRow].note,
            };
          })
        );
      }
    };

    const onUp = () => {
      if (didModify) onUserEditedNotes();
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleGridMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const gridEl = e.currentTarget;
    const rect = gridEl.getBoundingClientRect();
    const startX = Math.max(0, Math.min(gridEl.clientWidth, e.clientX - rect.left));
    const startY = Math.max(0, Math.min(gridEl.clientHeight, e.clientY - rect.top));
    const additive = e.shiftKey;
    const baseSelection = additive ? [...selectedNoteIds] : [];

    let hasDraggedPastThreshold = false;
    let latestCurrX = startX;
    let latestCurrY = startY;

    const computeIntersectingIds = (x0: number, y0: number, x1: number, y1: number) => {
      const left = Math.min(x0, x1);
      const right = Math.max(x0, x1);
      const top = Math.min(y0, y1);
      const bottom = Math.max(y0, y1);

      const matched: string[] = [];
      for (const n of rollNotes) {
        const rIdx = rowIndexMap.get(n.note);
        if (rIdx === undefined) continue;
        const noteLeft = n.step * stepWidth + 1;
        const noteRight = noteLeft + Math.max(stepWidth - 2, n.durationSteps * stepWidth - 2);
        const noteTop = rIdx * rowHeight + 1;
        const noteBottom = noteTop + (rowHeight - 2);

        const overlaps =
          noteLeft <= right &&
          noteRight >= left &&
          noteTop <= bottom &&
          noteBottom >= top;
        if (overlaps) matched.push(n.id);
      }
      return Array.from(new Set([...baseSelection, ...matched]));
    };

    const onMove = (moveEv: MouseEvent) => {
      latestCurrX = Math.max(0, Math.min(gridEl.clientWidth, moveEv.clientX - rect.left));
      latestCurrY = Math.max(0, Math.min(gridEl.clientHeight, moveEv.clientY - rect.top));

      if (
        !hasDraggedPastThreshold &&
        Math.hypot(latestCurrX - startX, latestCurrY - startY) >= 4
      ) {
        hasDraggedPastThreshold = true;
      }

      if (hasDraggedPastThreshold && toolMode === "pointer") {
        setMarquee({
          startX,
          startY,
          currX: latestCurrX,
          currY: latestCurrY,
          additive,
        });
        setSelectedNoteIds(computeIntersectingIds(startX, startY, latestCurrX, latestCurrY));
      }
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);

      if (hasDraggedPastThreshold && toolMode === "pointer") {
        setSelectedNoteIds(computeIntersectingIds(startX, startY, latestCurrX, latestCurrY));
        setMarquee(null);
        return;
      }

      setMarquee(null);

      if (toolMode === "pointer") {
        if (!additive) {
          setSelectedNoteIds([]);
        }
        return;
      }

      const step = Math.min(TOTAL_STEPS - 1, Math.max(0, Math.floor(startX / stepWidth)));
      const rowIdx = Math.min(ROLL_ROWS.length - 1, Math.max(0, Math.floor(startY / rowHeight)));
      const row = ROLL_ROWS[rowIdx];
      if (!row) return;

      const clampedDuration = Math.min(drawLengthSteps, TOTAL_STEPS - step);
      const newNote: MidiRollNote = {
        id: `${row.note}-${step}-${Date.now()}`,
        note: row.note,
        step,
        durationSteps: clampedDuration,
        velocity: 0.9,
      };

      setRollNotes((prev) => [...prev, newNote]);
      setSelectedNoteIds([newNote.id]);
      onUserEditedNotes();
      onTriggerNote(row.note, 0.35, 0.9);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleDropMidi = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverMidi(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".mid") && !file.name.toLowerCase().endsWith(".midi")) {
      alert("Please drop a valid .mid or .midi file.");
      return;
    }
    const buffer = await file.arrayBuffer();
    onImportMidiBuffer(buffer, file.name);
  };

  const gridWidth = TOTAL_STEPS * stepWidth;
  const gridHeight = ROLL_ROWS.length * rowHeight;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOverMidi) setIsDragOverMidi(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOverMidi(false);
        }
      }}
      onDrop={handleDropMidi}
      className="relative border-b select-none bg-[#111216] border-white/[0.08]"
    >
      <button
        onClick={onClose}
        className="absolute top-2 right-3 z-30 w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-colors text-zinc-400 hover:text-white hover:bg-white/10"
        title="Close Piano Roll & Stop Audio"
      >
        <UiIcon name="close" className="w-3.5 h-3.5" />
      </button>

      <div
        onMouseDown={handleStartPanelResize}
        title="Drag up or down to resize Piano Roll"
        className="h-2.5 w-full cursor-ns-resize flex items-center justify-center group hover:bg-blue-500/15 transition-colors"
      >
        <div className="w-12 h-1 rounded-full bg-zinc-600/60 group-hover:bg-blue-400 transition-colors" />
      </div>

      {isDragOverMidi && (
        <div className="absolute inset-0 z-40 bg-blue-600/20 backdrop-blur-[2px] border-2 border-dashed border-blue-400 flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3 rounded-2xl bg-[#0d0e12]/95 border border-blue-400 text-blue-300 text-sm font-bold shadow-xl">
            Drop .MID file to load notes &amp; auto-detect BPM
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onTogglePlay}
              className={`px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                isRollPlaying
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : "bg-emerald-600 hover:bg-emerald-500 text-white"
              }`}
            >
              <UiIcon name={isRollPlaying ? "stop" : "play"} className="w-3 h-3" />
              <span>{isRollPlaying ? "Stop" : "Play 8 Bars"}</span>
            </button>

            <div className="flex items-center rounded-lg border border-white/10 overflow-hidden bg-zinc-900/90">
              <button
                onClick={() => setToolMode("pointer")}
                title="Pointer Tool: Select, drag to multi-select, move & resize notes"
                className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1 transition-colors ${
                  toolMode === "pointer"
                    ? "bg-blue-600 text-white"
                    : "text-zinc-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  className="w-3.5 h-3.5 shrink-0"
                  aria-hidden="true"
                >
                  <path d="M3.5 2l9.5 6.4-4.6 1 2.2 4.3-1.8.9-2.2-4.3-3.2 3.1V2z" />
                </svg>
                <span className="hidden sm:inline text-[11px]">Move</span>
              </button>
              <button
                onClick={() => setToolMode("pencil")}
                title="Pencil Tool: Click grid to draw notes"
                className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  toolMode === "pencil"
                    ? "bg-blue-600 text-white"
                    : "text-zinc-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <UiIcon name="pencil" className="w-3 h-3" />
                <span className="hidden sm:inline text-[11px]">Draw</span>
              </button>
            </div>

            <div
              onClick={() => {
                if (isPresetMidiLocked) onAttemptLockedBpm();
              }}
              className="flex items-center gap-1.5 text-xs"
            >
              <span className="opacity-50 font-mono text-[11px] inline-flex items-center gap-1">
                {isPresetMidiLocked && <UiIcon name="lock" className="w-3 h-3" />}
                <span>BPM</span>
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={bpmInput}
                readOnly={isPresetMidiLocked}
                onChange={(e) => {
                  if (isPresetMidiLocked) {
                    onAttemptLockedBpm();
                    return;
                  }
                  const cleaned = e.target.value.replace(/[^0-9]/g, "").slice(0, 3);
                  setBpmInput(cleaned);
                }}
                onBlur={commitBpm}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitBpm();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                title={
                  isPresetMidiLocked
                    ? "Preset Preview will sound best at this BPM. If you’d like to change it, click “Unlock BPM”"
                    : "Type BPM (40–240) and press Enter"
                }
                className={`w-14 px-2 py-1 rounded-md border text-xs font-mono text-center outline-none focus:border-blue-500 ${
                  isPresetMidiLocked
                    ? "bg-amber-500/10 border-amber-500/40 text-amber-300 cursor-pointer"
                    : "bg-zinc-900 border-white/15 text-zinc-100"
                }`}
              />
            </div>

            <div className="flex items-center gap-1 text-xs">
              <span className="opacity-50 font-mono text-[11px] hidden sm:inline">NOTE</span>
              {[
                { label: "1/32", steps: 1 },
                { label: "1/16", steps: 2 },
                { label: "1/8", steps: 4 },
                { label: "1/4", steps: 8 },
              ].map((len) => (
                <button
                  key={len.steps}
                  onClick={() => setDrawLengthSteps(len.steps)}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold border ${
                    drawLengthSteps === len.steps
                      ? "bg-blue-600 text-white border-blue-500"
                      : "bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-white"
                  }`}
                >
                  {len.label}
                </button>
              ))}
            </div>

            {selectedNoteIds.length > 1 && (
              <span className="px-2 py-1 rounded-md text-[11px] font-mono font-semibold bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
                {selectedNoteIds.length} selected
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {importedMidiName && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-blue-400 max-w-[140px] truncate mr-1">
                <UiIcon name="midi" className="w-3 h-3" />
                <span className="truncate">{importedMidiName}</span>
              </span>
            )}

            <button
              onClick={() => setAutoScroll((prev) => !prev)}
              title="Auto-scroll Piano Roll to follow the playhead"
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                autoScroll
                  ? "bg-blue-600/20 border-blue-500 text-blue-400"
                  : "bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white"
              }`}
            >
              <UiIcon name="follow" className="w-3 h-3" />
              <span>Follow</span>
            </button>

            <div className="flex items-center rounded-lg border border-white/10 overflow-hidden text-[11px] font-mono">
              <button
                onClick={() => setStepWidth((w) => Math.max(8, w - 3))}
                title="Zoom Out Horizontally"
                className="px-2 py-1 hover:bg-white/10"
              >
                −
              </button>
              <span className="px-1.5 opacity-60 text-[10px]">ZOOM</span>
              <button
                onClick={() => setStepWidth((w) => Math.min(36, w + 3))}
                title="Zoom In Horizontally"
                className="px-2 py-1 hover:bg-white/10"
              >
                +
              </button>
            </div>

            <button
              onClick={() => {
                setPanelHeight((h) => (h < 420 ? 480 : 240));
                setRowHeight((r) => (r < 22 ? 22 : 16));
              }}
              title="Toggle Enlarged / Compact Piano Roll"
              className="px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 bg-white/[0.03] border-white/10 text-zinc-300 hover:border-blue-500"
            >
              <UiIcon name={panelHeight < 420 ? "expand" : "shrink"} className="w-3 h-3" />
              <span>{panelHeight < 420 ? "Enlarge" : "Shrink"}</span>
            </button>

            <button
              onClick={onClickImportButton}
              className="px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors bg-white/[0.04] border-white/10 text-blue-400 hover:border-blue-500"
            >
              <UiIcon name="upload" className="w-3 h-3" />
              <span>Import .MID</span>
            </button>

            <button
              onClick={() => {
                onClearNotes();
                setSelectedNoteIds([]);
              }}
              className="px-2.5 py-1 rounded-lg border text-xs font-medium bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-rose-400"
            >
              Clear
            </button>
          </div>
        </div>

        {bpmDisclaimer && (
          <div className="px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>{bpmDisclaimer}</span>
            <button
              onClick={onUnlockBpm}
              className="px-2.5 py-1 rounded-md bg-amber-500/25 hover:bg-amber-500/40 text-amber-100 font-semibold text-[11px] transition-colors"
            >
              Unlock BPM
            </button>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          style={{ height: `${panelHeight}px` }}
          className="rounded-xl border overflow-auto relative border-white/[0.1] bg-[#16181d]"
        >
          <div style={{ width: `${56 + gridWidth}px` }} className="relative">
            <div className="sticky top-0 z-30 flex h-6 border-b bg-[#1c1e26] border-white/10 text-zinc-400">
              <div className="sticky left-0 z-40 w-14 shrink-0 border-r flex items-center justify-center text-[9px] font-mono uppercase opacity-60 bg-[#1c1e26] border-white/10">
                C1–C5
              </div>

              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const clickedStep = Math.min(
                    TOTAL_STEPS - 1,
                    Math.max(0, Math.floor((e.clientX - rect.left) / stepWidth))
                  );
                  onSeekStep(clickedStep);
                }}
                style={{ width: `${gridWidth}px` }}
                className="relative flex cursor-pointer"
                title="Click ruler to jump playhead"
              >
                {Array.from({ length: TOTAL_BARS }).map((_, barIdx) => (
                  <div
                    key={barIdx}
                    style={{ width: `${STEPS_PER_BAR * stepWidth}px` }}
                    className="relative border-r flex items-center pl-1.5 text-[10px] font-mono font-bold border-white/15"
                  >
                    <span>{barIdx + 1}</span>
                    {[1, 2, 3].map((beat) => (
                      <span
                        key={beat}
                        style={{ left: `${beat * 8 * stepWidth}px` }}
                        className="absolute bottom-0 h-2 border-l border-white/15 text-[8px] pl-1 opacity-40"
                      >
                        {stepWidth >= 14 ? `${barIdx + 1}.${beat + 1}` : ""}
                      </span>
                    ))}
                  </div>
                ))}

                {currentStep !== null && (
                  <div
                    style={{ left: `${currentStep * stepWidth}px` }}
                    className="absolute top-0 bottom-0 w-[2px] bg-blue-400 pointer-events-none"
                  >
                    <div className="w-2.5 h-2.5 -ml-[4px] bg-blue-400 rounded-b-sm" />
                  </div>
                )}
              </div>
            </div>

            <div className="flex relative">
              <div className="sticky left-0 z-20 w-14 shrink-0 border-r border-white/10">
                {ROLL_ROWS.map((row) => {
                  const isActive = activeNotes.includes(row.note);
                  return (
                    <button
                      key={row.note}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        onTriggerNote(row.note, 0.35, 0.9);
                      }}
                      style={{ height: `${rowHeight}px` }}
                      className={`w-full px-1.5 text-[9px] font-mono flex items-center justify-between border-b transition-colors touch-none ${
                        isActive
                          ? "bg-blue-500 text-white font-bold border-blue-400"
                          : row.isBlack
                          ? "bg-[#0e0f13] text-zinc-500 border-white/[0.04] hover:bg-zinc-800"
                          : "bg-[#e4e4e7] text-zinc-800 border-zinc-300 hover:bg-blue-100"
                      }`}
                    >
                      <span className={row.isC ? "font-extrabold text-blue-600" : ""}>
                        {row.isC || !row.isBlack ? row.note : ""}
                      </span>
                      {row.isBlack && (
                        <span className="w-2 h-1.5 rounded-xs bg-black/50" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div
                onMouseDown={handleGridMouseDown}
                style={{ width: `${gridWidth}px`, height: `${gridHeight}px` }}
                className={`relative ${toolMode === "pencil" ? "cursor-crosshair" : "cursor-default"}`}
              >
                {ROLL_ROWS.map((row, rIdx) => (
                  <div
                    key={row.note}
                    style={{ top: `${rIdx * rowHeight}px`, height: `${rowHeight}px` }}
                    className={`absolute inset-x-0 border-b pointer-events-none ${
                      row.isC
                        ? "border-white/15 bg-white/[0.03]"
                        : row.isBlack
                        ? "border-white/[0.04] bg-[#101216]"
                        : "border-white/[0.04] bg-[#191b22]"
                    }`}
                  />
                ))}

                {Array.from({ length: TOTAL_STEPS }).map((_, sIdx) => {
                  const isBar = sIdx % STEPS_PER_BAR === 0;
                  const isBeat = sIdx % 8 === 0;
                  return (
                    <div
                      key={sIdx}
                      style={{ left: `${sIdx * stepWidth}px` }}
                      className={`absolute top-0 bottom-0 border-l pointer-events-none ${
                        isBar
                          ? "border-white/20"
                          : isBeat
                          ? "border-white/10"
                          : "border-white/[0.035]"
                      }`}
                    />
                  );
                })}

                {rollNotes.map((n) => {
                  const rowIdx = rowIndexMap.get(n.note);
                  if (rowIdx === undefined) return null;
                  const isSelected = selectedSet.has(n.id);
                  const velOpacity = Math.max(0.55, Math.min(1, n.velocity ?? 0.9));

                  return (
                    <div
                      key={n.id}
                      onMouseDown={(e) => handleNoteDragStart(e, n, "move")}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setRollNotes((prev) => prev.filter((item) => item.id !== n.id));
                        setSelectedNoteIds((prev) => prev.filter((id) => id !== n.id));
                        onUserEditedNotes();
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setRollNotes((prev) => prev.filter((item) => item.id !== n.id));
                        setSelectedNoteIds((prev) => prev.filter((id) => id !== n.id));
                        onUserEditedNotes();
                      }}
                      style={{
                        left: `${n.step * stepWidth + 1}px`,
                        top: `${rowIdx * rowHeight + 1}px`,
                        width: `${Math.max(stepWidth - 2, n.durationSteps * stepWidth - 2)}px`,
                        height: `${rowHeight - 2}px`,
                        opacity: isSelected ? 1 : velOpacity,
                      }}
                      title={`${n.note} (vel ${Math.round((n.velocity ?? 0.9) * 127)}) • Drag note to move, drag right edge to resize, double-click or right-click to delete`}
                      className={`absolute z-10 rounded-[4px] flex items-center justify-between pl-1.5 pr-1 cursor-grab active:cursor-grabbing shadow-sm transition-shadow ${
                        isSelected
                          ? "bg-gradient-to-r from-cyan-400 to-blue-500 ring-1 ring-white text-slate-950 font-bold"
                          : "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-semibold"
                      }`}
                    >
                      <span className="text-[9px] font-mono truncate pointer-events-none leading-none">
                        {n.durationSteps * stepWidth >= 26 ? n.note : ""}
                      </span>

                      <div
                        onMouseDown={(e) => handleNoteDragStart(e, n, "resize")}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 rounded-r-[4px]"
                      />
                    </div>
                  );
                })}

                {marquee && (
                  <div
                    style={{
                      left: `${Math.min(marquee.startX, marquee.currX)}px`,
                      top: `${Math.min(marquee.startY, marquee.currY)}px`,
                      width: `${Math.abs(marquee.currX - marquee.startX)}px`,
                      height: `${Math.abs(marquee.currY - marquee.startY)}px`,
                    }}
                    className="absolute z-20 border border-blue-400 bg-blue-500/20 pointer-events-none rounded-[2px]"
                  />
                )}

                {currentStep !== null && (
                  <div
                    style={{ left: `${currentStep * stepWidth}px` }}
                    className="absolute top-0 bottom-0 w-[2px] bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.9)] z-20 pointer-events-none"
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono opacity-45">
          <span>
            {toolMode === "pointer"
              ? "32-step grid • Move tool: Drag empty grid to multi-select • Drag notes to move • Right-click / Delete to remove"
              : "32-step grid • Draw tool: Click grid to add notes • Drag notes to move • Right-click / Delete to remove"}
          </span>
          <span className="hidden sm:inline">Drag &amp; drop any .MID file here (auto-detects BPM)</span>
        </div>
      </div>
    </div>
  );
}

export interface StudioAppProps {
  routeMode?: "landing" | "member-home" | "app";
  initialTab?: TabType;
}

export default function ProdPresetsMarketplace({
  routeMode = "app",
  initialTab = "Home",
}: StudioAppProps = {}) {
  const router = useRouter();
  const supabase = useRef(createClient()).current;

  const isLandingRoute = routeMode === "landing";
  const isMemberHomeRoute = routeMode === "member-home";

  const [activeTab, setActiveTab] = useState<TabType>(initialTab);
  const [authResolved, setAuthResolved] = useState(false);
  const [isClaimingCheckout, setIsClaimingCheckout] = useState(() => {
    if (typeof window === "undefined") return false;
    const p = new URLSearchParams(window.location.search);
    return p.get("checkout") === "success" && Boolean(p.get("session_id"));
  });
  const [selectedPack, setSelectedPack] = useState<Pack | null>(null);
  const [presetSort, setPresetSort] = useState<PresetSortMode>("popular");
  const [legalModalDoc, setLegalModalDoc] = useState<LegalDocType>(null);
  const [demoPreviewActive, setDemoPreviewActive] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [packs, setPacks] = useState<Pack[]>([]);
  const [assets, setAssets] = useState<AudioAsset[]>([]);
  const assetsRef = useRef<AudioAsset[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const isApplyingPopStateRef = useRef(false);
  const hasHydratedUrlRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [homeSearchFocused, setHomeSearchFocused] = useState(false);
  const homeSearchBoxRef = useRef<HTMLFormElement | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [selectedEngine, setSelectedEngine] = useState<SynthEngine>("All");
  const [selectedType, setSelectedType] = useState<string>("All");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "forgot" | "reset" | "welcome_password">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [walletReadyUserId, setWalletReadyUserId] = useState<string | null>(null);

  const [credits, setCredits] = useState<number>(0);
  const [subscriptionStatus, setSubscriptionStatus] = useState<string>("inactive");
  const [subscriptionPlan, setSubscriptionPlan] = useState<ProfileSubscriptionPlan | null>(null);
  const [hasUsedTrial, setHasUsedTrial] = useState<boolean>(false);
  const [isFounder, setIsFounder] = useState<boolean>(false);
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(false);
  const [tourOpen, setTourOpen] = useState<boolean>(false);
  const hasEvaluatedAutoTourRef = useRef<boolean>(false);
  const urlTourRequestedRef = useRef<boolean>(false);
  const [founderPopoverOpen, setFounderPopoverOpen] = useState<boolean>(false);
  const founderPopoverRef = useRef<HTMLDivElement | null>(null);
  const [currentPeriodEnd, setCurrentPeriodEnd] = useState<string | null>(null);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const ownedIdsRef = useRef<string[]>([]);
  const [extrasOwnedIds, setExtrasOwnedIds] = useState<string[]>([]);
  const [extrasUpsellAsset, setExtrasUpsellAsset] = useState<AudioAsset | null>(null);
  const [unlockingExtrasId, setUnlockingExtrasId] = useState<string | null>(null);
  const [extrasError, setExtrasError] = useState<string | null>(null);

  const [fsSupported, setFsSupported] = useState<boolean>(false);
  const [desktopOs, setDesktopOs] = useState<DesktopOS>("mac");
  const [synthFoldersLoaded, setSynthFoldersLoaded] = useState<boolean>(false);
  const [linkedSynthFolders, setLinkedSynthFolders] = useState<
    Record<string, StoredSynthFolder>
  >({});
  const [synthBannerDismissed, setSynthBannerDismissed] = useState<boolean>(false);
  const [synthFoldersModalOpen, setSynthFoldersModalOpen] = useState<boolean>(false);
  const [linkingSynth, setLinkingSynth] = useState<string | null>(null);
  const [copiedPathSynth, setCopiedPathSynth] = useState<string | null>(null);
  const copiedPathTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [synthFolderError, setSynthFolderError] = useState<string | null>(null);
  const [downloadToast, setDownloadToast] = useState<{
    id: number;
    kind: "saved" | "reminder" | "permission";
    message: string;
    synth?: string;
  } | null>(null);
  const downloadToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downloadToastStartedAtRef = useRef<number>(0);
  const downloadToastRemainingRef = useRef<number>(5500);
  const downloadToastHoveredRef = useRef<boolean>(false);
  const downloadToastAutoDismissRef = useRef<boolean>(true);

  const [auditionedIds, setAuditionedIds] = useState<string[]>([]);
  const auditionedIdsRef = useRef<string[]>([]);
  const [recommendedSeedOwnedIds, setRecommendedSeedOwnedIds] = useState<string[]>([]);
  const [recommendedSeedAuditionedIds, setRecommendedSeedAuditionedIds] = useState<string[]>([]);
  const [accountOpen, setAccountOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalNotice, setPaymentModalNotice] = useState<string | null>(null);
  const [trialUnlockAsset, setTrialUnlockAsset] = useState<AudioAsset | null>(null);
  const [trialCardHighlighted, setTrialCardHighlighted] = useState(false);
  const trialHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("monthly");
  const [selectedPlan, setSelectedPlan] = useState<CheckoutPlan>("pro_monthly");
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [topupLoading, setTopupLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    type: "success" | "canceled";
    isTopup?: boolean;
  } | null>(null);
  const [lowBalanceDismissed, setLowBalanceDismissed] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const [activeAsset, setActiveAsset] = useState<AudioAsset | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [isSampleReady, setIsSampleReady] = useState(false);
  const [isSpriteReady, setIsSpriteReady] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [activeNotes, setActiveNotes] = useState<string[]>([]);
  const [octaveShift, setOctaveShift] = useState<number>(0);
  const [dockMinimized, setDockMinimized] = useState(false);
  const [homeDeckVisible, setHomeDeckVisible] = useState(false);

  const mobileAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAssetRef = useRef<AudioAsset | null>(null);
  const isPlayingPreviewRef = useRef<boolean>(false);
  const hasActivatedMediaSessionRef = useRef<boolean>(false);
  const isSwitchingMobileAudioRef = useRef<boolean>(false);

  const [midiSupported, setMidiSupported] = useState(false);
  const [midiAuthorized, setMidiAuthorized] = useState(false);
  const [midiDevices, setMidiDevices] = useState<string[]>([]);
  const [midiUnsupportedModalOpen, setMidiUnsupportedModalOpen] = useState(false);
  const midiAccessRef = useRef<MidiAccessLike | null>(null);
  const sustainPedalDownRef = useRef<boolean>(false);
  const heldMidiNotesRef = useRef<Set<string>>(new Set());
  const sustainedNotesRef = useRef<Set<string>>(new Set());

  const [pianoRollOpen, setPianoRollOpen] = useState(false);
  const [isPresetMidiLocked, setIsPresetMidiLocked] = useState<boolean>(true);
  const [bpmDisclaimer, setBpmDisclaimer] = useState<string | null>(null);
  const [rollNotes, setRollNotes] = useState<MidiRollNote[]>([]);
  const [rollBpm, setRollBpm] = useState<number>(128);
  const [isRollPlaying, setIsRollPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState<number | null>(null);
  const playheadStepRef = useRef<number>(0);
  const [importedMidiName, setImportedMidiName] = useState<string | null>(null);
  const midiFileInputRef = useRef<HTMLInputElement | null>(null);

  const previewBufferRef = useRef<Tone.ToneAudioBuffer | null>(null);
  const activePreviewVoiceRef = useRef<ActivePreviewVoice | null>(null);
  const previewSwitchTokenRef = useRef<number>(0);
  const spriteBufferRef = useRef<Tone.ToneAudioBuffer | null>(null);
  const activeSpriteVoicesRef = useRef<VoiceMap>(new Map());
  const loadedAssetIdRef = useRef<string | null>(null);
  const samplerGainRef = useRef<Tone.Gain | null>(null);
  const previewGainRef = useRef<Tone.Gain | null>(null);
  const filterRef = useRef<Tone.Filter | null>(null);
  const previewTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPlayAfterLoadRef = useRef<boolean>(false);

  const isHomeTopNav = activeTab === "Home";
  const isSubscriberHome = activeTab === "Home" && !!user;

  useEffect(() => {
    if (!homeSearchFocused) return;
    const handleOutside = (e: MouseEvent) => {
      if (homeSearchBoxRef.current && !homeSearchBoxRef.current.contains(e.target as Node)) {
        setHomeSearchFocused(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHomeSearchFocused(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [homeSearchFocused]);

  const pianoKeys = useMemo(() => {
    return BASE_PIANO_KEYS.map((k) => {
      const shiftedMidi = foldMidiToSpriteRange(k.baseMidi + octaveShift * 12);
      return {
        ...k,
        midiNum: shiftedMidi,
        note: midiNumberToNoteName(shiftedMidi),
        freq: midiNumberToFreq(shiftedMidi),
      };
    });
  }, [octaveShift]);

  const octaveLabel = useMemo(() => {
    const lowNote = midiNumberToNoteName(60 + octaveShift * 12);
    const highNote = midiNumberToNoteName(76 + octaveShift * 12);
    return `${lowNote}–${highNote}`;
  }, [octaveShift]);

  const applyPathToState = useCallback((pathname: string, availablePacks: Pack[]) => {
    const cleanPath = pathname.replace(/\/+$/, "") || "/";

    if (cleanPath.startsWith("/packs/")) {
      const rawSegment = decodeURIComponent(cleanPath.slice("/packs/".length)).trim();
      const lowerSegment = rawSegment.toLowerCase();
      const normalizedSegment = slugifyPackTitle(rawSegment);

      const matched =
        availablePacks.find((p) => p.slug.toLowerCase() === lowerSegment) ??
        availablePacks.find(
          (p) =>
            p.slug === normalizedSegment ||
            slugifyPackTitle(p.title) === normalizedSegment ||
            p.id === rawSegment
        );

      if (matched) {
        const canonicalPath = getPackPath(matched);
        if (
          typeof window !== "undefined" &&
          cleanPath !== canonicalPath &&
          !window.location.search.includes("checkout=")
        ) {
          window.history.replaceState({}, "", canonicalPath);
        }
        setActiveTab("Presets");
        setSelectedEngine("All");
        setSelectedPack(matched);
      } else {
        setActiveTab("Packs");
        setSelectedEngine("All");
        setSelectedPack(null);
      }
      return;
    }

    setSelectedPack(null);
    if (cleanPath.startsWith("/presets/")) {
      const engineSeg = cleanPath.slice("/presets/".length);
      const parsedEngine = parseEngineFromSegment(engineSeg);
      setActiveTab("Presets");
      setSelectedEngine(parsedEngine ?? "All");
      return;
    }

    if (cleanPath === "/presets") {
      setActiveTab("Presets");
      setSelectedEngine("All");
    } else if (cleanPath === "/packs") {
      setActiveTab("Packs");
    } else if (cleanPath === "/library") {
      setActiveTab("My Library");
    } else if (cleanPath === "/home" || cleanPath === "/") {
      setActiveTab("Home");
    } else {
      setActiveTab("Home");
    }
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [activeTab, selectedPack?.id, selectedEngine]);

  const isMobileViewport = useCallback(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < 768;
  }, []);

  const isPianoRollVisible = pianoRollOpen && activeTab !== "Home" && !!activeAsset;
  const showSynthDeck = !!activeAsset && (activeTab !== "Home" || homeDeckVisible);
  const isSubscribed = subscriptionStatus === "active" || subscriptionStatus === "trialing";
  const canUseSynthFolders = !!user && (isSubscribed || credits > 0);
  const isLowCredits = isSubscribed && credits <= 6;

  const getPublicStorageUrl = useCallback((path?: string | null) => {
    const trimmed = path?.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      try {
        const parsed = new URL(trimmed);
        parsed.pathname = parsed.pathname.replace(/\/{2,}/g, "/");
        return parsed.toString();
      } catch {
        return encodeURI(trimmed);
      }
    }
    if (trimmed.startsWith("/")) {
      return trimmed;
    }
    const rawBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    if (!rawBaseUrl) return null;
    const baseUrl = rawBaseUrl.replace(/\/+$/, "");
    const encodedPath = trimmed
      .replace(/^\/+/, "")
      .split("/")
      .filter(Boolean)
      .map((segment) => {
        try {
          return encodeURIComponent(decodeURIComponent(segment));
        } catch {
          return encodeURIComponent(segment);
        }
      })
      .join("/");
    return `${baseUrl}/storage/v1/object/public/Previews/${encodedPath}`;
  }, []);

  const resolveMediaSessionArtwork = useCallback(
    (coverImage?: string | null): { src: string; type: string } => {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "https://www.virtualpresets.com";
      const fallbackSrc = new URL("/logo-square.png", origin).href;
      const rawCoverUrl = getPublicStorageUrl(coverImage);
      if (!rawCoverUrl) {
        return { src: fallbackSrc, type: "image/png" };
      }

      try {
        const parsed = new URL(rawCoverUrl, origin);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          return { src: fallbackSrc, type: "image/png" };
        }
        const pathname = parsed.pathname.toLowerCase();
        // iOS Safari Lock Screen cannot render SVGs in MediaMetadata artwork.
        if (pathname.endsWith(".svg")) {
          return { src: fallbackSrc, type: "image/png" };
        }
        const type =
          pathname.endsWith(".jpg") || pathname.endsWith(".jpeg")
            ? "image/jpeg"
            : pathname.endsWith(".webp")
            ? "image/webp"
            : "image/png";
        return { src: parsed.href, type };
      } catch {
        return { src: fallbackSrc, type: "image/png" };
      }
    },
    [getPublicStorageUrl]
  );

  const updateMediaSessionMetadata = useCallback(
    (asset: AudioAsset) => {
      if (
        typeof navigator === "undefined" ||
        !("mediaSession" in navigator) ||
        typeof MediaMetadata === "undefined"
      ) {
        return;
      }

      const { src: artworkSrc, type: artworkType } = resolveMediaSessionArtwork(asset.coverImage);
      const packName = asset.packTitle || "Virtual Presets";
      const artist = asset.engine ? `${packName} • ${asset.engine}` : packName;

      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: asset.filename,
          artist,
          album: "Virtual Presets",
          artwork: [{ src: artworkSrc, sizes: "512x512", type: artworkType }],
        });
        hasActivatedMediaSessionRef.current = true;
      } catch {}
    },
    [resolveMediaSessionArtwork]
  );

  const setMediaSessionPlaybackState = useCallback((state: MediaSessionPlaybackState) => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (state === "playing") {
      hasActivatedMediaSessionRef.current = true;
    } else if (!hasActivatedMediaSessionRef.current) {
      return;
    }
    try {
      navigator.mediaSession.playbackState = state;
    } catch {}
  }, []);

  const stopMobileHtmlAudio = useCallback(() => {
    const el = mobileAudioRef.current;
    if (!el) return;
    try {
      el.pause();
      el.currentTime = 0;
    } catch {}
  }, []);

  const ensureAudioBuses = useCallback(() => {
    if (!filterRef.current) {
      filterRef.current = new Tone.Filter({
        type: "lowpass",
        frequency: 18000,
        Q: 1,
      }).toDestination();
    }
    if (!samplerGainRef.current) {
      samplerGainRef.current = new Tone.Gain(1).connect(filterRef.current);
    }
    if (!previewGainRef.current) {
      previewGainRef.current = new Tone.Gain(1).connect(filterRef.current);
    }
  }, []);

  const rampGain = useCallback((gainNode: Tone.Gain | null, target: number, rampSec: number) => {
    if (!gainNode) return;
    const now = Tone.now();
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now);
    gainNode.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + rampSec);
  }, []);

  const releasePreviewVoice = useCallback((voice: ActivePreviewVoice | null) => {
    if (!voice) return;
    const rawCtx = Tone.getContext().rawContext;
    const now = rawCtx.currentTime;
    try {
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setTargetAtTime(0, now, PREVIEW_FADE_OUT_TC);
    } catch {}

    setTimeout(() => {
      try {
        voice.source.stop();
        voice.source.disconnect();
        voice.gainNode.disconnect();
      } catch {}
    }, Math.ceil(PREVIEW_FADE_OUT_TC * 5 * 1000) + 20);
  }, []);

  const stopPreviewAudio = useCallback(() => {
    previewSwitchTokenRef.current += 1;
    autoPlayAfterLoadRef.current = false;
    stopMobileHtmlAudio();

    if (previewTimeoutRef.current) {
      clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }

    const currentVoice = activePreviewVoiceRef.current;
    activePreviewVoiceRef.current = null;
    releasePreviewVoice(currentVoice);

    setIsPlayingPreview(false);
  }, [releasePreviewVoice, stopMobileHtmlAudio]);

  const stopSamplerAudio = useCallback(() => {
    if (samplerGainRef.current) {
      rampGain(samplerGainRef.current, 0.0001, FAST_CUT_SEC);
    }

    if (activeSpriteVoicesRef.current.size > 0) {
      const now = Tone.now();
      activeSpriteVoicesRef.current.forEach((voices) => {
        voices.forEach(({ source, gain }) => {
          try {
            gain.gain.cancelScheduledValues(now);
            gain.gain.linearRampToValueAtTime(0, now + FAST_CUT_SEC);
            source.stop(now + FAST_CUT_SEC);
          } catch {}
        });
      });
      activeSpriteVoicesRef.current.clear();
    }

    sustainPedalDownRef.current = false;
    heldMidiNotesRef.current.clear();
    sustainedNotesRef.current.clear();
    setActiveNotes([]);
  }, [rampGain]);

  const stopAllAudio = useCallback(() => {
    stopPreviewAudio();
    stopSamplerAudio();
    setIsRollPlaying(false);
    setCurrentStep(null);
  }, [stopPreviewAudio, stopSamplerAudio]);

  const togglePianoRollPlayback = useCallback(async () => {
    await Tone.start();
    if (isRollPlaying) {
      stopAllAudio();
    } else {
      stopPreviewAudio();
      rampGain(samplerGainRef.current, 1, 0.005);
      playheadStepRef.current = currentStep ?? 0;
      setIsRollPlaying(true);
    }
  }, [currentStep, isRollPlaying, rampGain, stopAllAudio, stopPreviewAudio]);

  useEffect(() => {
    if (activeTab === "Home" && pianoRollOpen) {
      setPianoRollOpen(false);
      setIsRollPlaying(false);
      setCurrentStep(null);
      stopSamplerAudio();
    }
  }, [activeTab, pianoRollOpen, stopSamplerAudio]);

  useEffect(() => {
    async function loadCatalog() {
      setLoadingCatalog(true);
      const [{ data: dbPacks }, { data: dbAssets }, popularityResult] = await Promise.all([
        supabase.from("packs").select("*").order("created_at", { ascending: false }),
        supabase.from("assets").select("*").order("created_at", { ascending: false }),
        supabase.rpc("get_preset_popularity"),
      ]);

      const popularityMap = new Map<string, number>();
      if (Array.isArray(popularityResult.data)) {
        for (const entry of popularityResult.data as { asset_id?: string; unlock_count?: number }[]) {
          if (entry.asset_id && typeof entry.unlock_count === "number") {
            popularityMap.set(entry.asset_id, entry.unlock_count);
          }
        }
      }

      const mappedPacks: Pack[] = ensureUniquePackSlugs(
        (dbPacks ?? []).map((p) => ({
          id: p.id,
          slug: typeof p.slug === "string" ? p.slug : "",
          title: p.title,
          creator: p.creator || "Virtual Presets",
          coverGradient: p.cover_gradient || "from-indigo-600 via-blue-600 to-cyan-500",
          coverImage: p.cover_image ?? null,
          description: p.description || "",
          genre: p.genre || "Electronic",
        }))
      );
      setPacks(mappedPacks);

      if (typeof window !== "undefined") {
        isApplyingPopStateRef.current = true;
        applyPathToState(window.location.pathname, mappedPacks);
        hasHydratedUrlRef.current = true;
      }

      const packMap = new Map(mappedPacks.map((p) => [p.id, p]));

      const mappedDbAssets: AudioAsset[] = (dbAssets ?? []).map((row) => {
        const parentPack = packMap.get(row.pack_id);
        const columnCount = typeof row.unlock_count === "number" ? row.unlock_count : 0;
        const rpcCount = popularityMap.get(row.id) ?? 0;
        return {
          id: row.id,
          filename: row.filename,
          storagePath: row.storage_path,
          previewPath: row.preview_path ?? null,
          spritePath: row.sprite_path ?? null,
          midiPath: row.midi_path ?? null,
          spriteBars: row.sprite_bars ?? 4,
          packId: row.pack_id ?? "",
          packTitle: parentPack?.title ?? "Nostalgic Sounds",
          coverGradient: parentPack?.coverGradient ?? "from-indigo-600 via-blue-600 to-cyan-500",
          coverImage: parentPack?.coverImage ?? null,
          engine: (row.engine as Exclude<SynthEngine, "All">) || "Analog Lab",
          extension: row.extension || ".labx",
          category: row.category || "Keys",
          tags: Array.isArray(row.tags) ? row.tags : ["nostalgic"],
          duration: row.duration || "0:08",
          musicalKey: row.musical_key || "",
          bpm: row.bpm ?? null,
          credits: row.credits ?? 2,
          baseFreq: Number(row.base_freq) || 220,
          waveformBars:
            row.waveform_bars ||
            "35,60,85,95,70,50,90,100,80,65,45,75,90,60,40,70,85,55,35,25,65,80,55,40",
          createdAt: row.created_at ?? null,
          unlockCount: Math.max(columnCount, rpcCount),
        };
      });

      setAssets(mappedDbAssets);
      if (mappedDbAssets.length > 0) {
        setActiveAsset(mappedDbAssets[0]);
      }
      setLoadingCatalog(false);
    }

    loadCatalog();
  }, [supabase, applyPathToState]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handlePopState = () => {
      isApplyingPopStateRef.current = true;
      applyPathToState(window.location.pathname, packs);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [packs, applyPathToState]);

  useEffect(() => {
    if (typeof window === "undefined" || !hasHydratedUrlRef.current) return;

    if (isApplyingPopStateRef.current) {
      isApplyingPopStateRef.current = false;
      return;
    }

    if (activeTab === "Home" && (!authResolved || isClaimingCheckout)) {
      return;
    }

    const nextPath = getPathForState(activeTab, selectedPack, selectedEngine, Boolean(user));
    const currentPath = window.location.pathname.replace(/\/+$/, "") || "/";

    if (currentPath !== nextPath && !window.location.search.includes("checkout=")) {
      window.history.pushState({}, "", nextPath);
    }
  }, [activeTab, selectedPack, selectedEngine, user, authResolved, isClaimingCheckout]);

  useEffect(() => {
    if (!authResolved || isClaimingCheckout) return;

    if (isLandingRoute && user && activeTab === "Home") {
      router.replace("/home");
    } else if (isMemberHomeRoute && !user && activeTab === "Home") {
      router.replace("/");
    }
  }, [authResolved, isClaimingCheckout, isLandingRoute, isMemberHomeRoute, user, activeTab, router]);

  const initializeBlankPianoRoll = useCallback((asset: AudioAsset) => {
    setBpmDisclaimer(null);
    setImportedMidiName(null);
    playheadStepRef.current = 0;
    setRollNotes([]);
    const presetBpm = asset.bpm && asset.bpm >= 40 && asset.bpm <= 240 ? asset.bpm : 128;
    setRollBpm(presetBpm);
    setIsPresetMidiLocked(true);
  }, []);

  useEffect(() => {
    if (!activeAsset) return;
    initializeBlankPianoRoll(activeAsset);
  }, [activeAsset?.id, initializeBlankPianoRoll]);

  useEffect(() => {
    const el = mobileAudioRef.current;
    if (!el || !activeAsset) return;
    if (isSwitchingMobileAudioRef.current || !el.paused) return;
    const previewUrl = getPublicStorageUrl(activeAsset.previewPath);
    if (!previewUrl) {
      el.removeAttribute("src");
      return;
    }
    let normalizedUrl = previewUrl;
    if (typeof window !== "undefined") {
      try {
        normalizedUrl = new URL(previewUrl, window.location.origin).href;
      } catch {}
    }
    if (el.src !== normalizedUrl && el.currentSrc !== normalizedUrl) {
      el.src = normalizedUrl;
      el.load();
    }
  }, [activeAsset, getPublicStorageUrl]);

  const startDesktopPreviewWithFades = useCallback(
    (buf: Tone.ToneAudioBuffer) => {
      const audioBuffer = buf.get();
      if (!audioBuffer) return;

      const token = ++previewSwitchTokenRef.current;
      ensureAudioBuses();

      if (previewTimeoutRef.current) {
        clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }

      const outgoingVoice = activePreviewVoiceRef.current;
      activePreviewVoiceRef.current = null;
      releasePreviewVoice(outgoingVoice);

      const rawCtx = Tone.getContext().rawContext;
      const gainNode = rawCtx.createGain();
      const source = rawCtx.createBufferSource();
      source.buffer = audioBuffer;

      const now = rawCtx.currentTime;
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.setTargetAtTime(1, now, PREVIEW_FADE_IN_TC);

      source.connect(gainNode);
      gainNode.connect(rawCtx.destination);

      const voice: ActivePreviewVoice = { source, gainNode };
      activePreviewVoiceRef.current = voice;

      const playDur = audioBuffer.duration || 8;
      const endFadeStart = now + Math.max(0.05, playDur - PREVIEW_FADE_OUT_TC * 4);
      gainNode.gain.setTargetAtTime(0, endFadeStart, PREVIEW_FADE_OUT_TC);

      source.start(now, 0, playDur);
      setIsPlayingPreview(true);

      source.onended = () => {
        try {
          source.disconnect();
          gainNode.disconnect();
        } catch {}
        if (activePreviewVoiceRef.current === voice) {
          activePreviewVoiceRef.current = null;
        }
        if (token === previewSwitchTokenRef.current) {
          setIsPlayingPreview(false);
        }
      };

      previewTimeoutRef.current = setTimeout(() => {
        if (token === previewSwitchTokenRef.current) {
          setIsPlayingPreview(false);
        }
      }, playDur * 1000);
    },
    [ensureAudioBuses, releasePreviewVoice]
  );

  useEffect(() => {
    if (!activeAsset || isMobileViewport()) return;
    let cancelled = false;
    const targetAssetId = activeAsset.id;

    loadedAssetIdRef.current = null;
    sustainPedalDownRef.current = false;
    heldMidiNotesRef.current.clear();
    sustainedNotesRef.current.clear();
    setActiveNotes([]);
    setIsSampleReady(false);
    setIsSpriteReady(false);
    setSampleError(null);

    if (previewBufferRef.current) {
      try {
        previewBufferRef.current.dispose();
      } catch {}
      previewBufferRef.current = null;
    }

    if (spriteBufferRef.current) {
      try {
        spriteBufferRef.current.dispose();
      } catch {}
      spriteBufferRef.current = null;
    }

    ensureAudioBuses();

    const previewUrl = getPublicStorageUrl(activeAsset.previewPath);
    const spriteUrl = getPublicStorageUrl(activeAsset.spritePath);

    let previewBuf: Tone.ToneAudioBuffer | null = null;
    let spriteBuf: Tone.ToneAudioBuffer | null = null;

    if (previewUrl) {
      previewBuf = new Tone.ToneAudioBuffer(
        previewUrl,
        () => {
          if (cancelled || !previewBuf) {
            previewBuf?.dispose();
            return;
          }
          previewBufferRef.current = previewBuf;
          loadedAssetIdRef.current = targetAssetId;
          setIsSampleReady(true);

          if (autoPlayAfterLoadRef.current) {
            autoPlayAfterLoadRef.current = false;
            rampGain(samplerGainRef.current, 0.0001, FAST_CUT_SEC);
            startDesktopPreviewWithFades(previewBuf);
          }
        },
        (err) => {
          if (cancelled) return;
          console.error("Failed to load preview:", previewUrl, err);
          setSampleError("Preview not found");
        }
      );
    }

    if (spriteUrl) {
      spriteBuf = new Tone.ToneAudioBuffer(
        spriteUrl,
        () => {
          if (cancelled || !spriteBuf) {
            spriteBuf?.dispose();
            return;
          }
          spriteBufferRef.current = spriteBuf;
          loadedAssetIdRef.current = targetAssetId;
          setIsSpriteReady(true);
        },
        (err) => {
          if (cancelled) return;
          console.error("Failed to load sprite:", spriteUrl, err);
        }
      );
    }

    return () => {
      cancelled = true;
      loadedAssetIdRef.current = null;
      try {
        previewBufferRef.current?.dispose();
      } catch {}
      previewBufferRef.current = null;
      try {
        spriteBufferRef.current?.dispose();
      } catch {}
      spriteBufferRef.current = null;
      previewBuf?.dispose();
      spriteBuf?.dispose();
    };
  }, [
    activeAsset?.id,
    activeAsset?.previewPath,
    activeAsset?.spritePath,
    getPublicStorageUrl,
    ensureAudioBuses,
    isMobileViewport,
    rampGain,
    startDesktopPreviewWithFades,
  ]);

  const loadUserWallet = useCallback(
    async (userId: string) => {
      const [{ data: profile }, { data: unlockRows }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).single(),
        supabase
          .from("unlocks")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
      ]);

      if (profile) {
        const typedProfile = profile as {
          credits?: number | null;
          subscription_status?: string | null;
          subscription_plan?: string | null;
          current_period_end?: string | null;
          has_used_trial?: boolean | null;
          is_founder?: boolean | null;
          onboarding_completed?: boolean | null;
        };
        const nextCredits = typedProfile.credits ?? 0;
        setCredits(nextCredits);
        if (nextCredits > 6) {
          setLowBalanceDismissed(false);
        }
        setSubscriptionStatus(typedProfile.subscription_status || "inactive");
        setSubscriptionPlan(
          isProfileSubscriptionPlan(typedProfile.subscription_plan)
            ? typedProfile.subscription_plan
            : null
        );
        setHasUsedTrial(Boolean(typedProfile.has_used_trial));
        setIsFounder(Boolean(typedProfile.is_founder));
        if (typedProfile.onboarding_completed) {
          setOnboardingCompleted(true);
        }
        setCurrentPeriodEnd(typedProfile.current_period_end ?? null);
      } else {
        setCredits(0);
        setSubscriptionStatus("inactive");
        setSubscriptionPlan(null);
        setHasUsedTrial(false);
        setIsFounder(false);
        setCurrentPeriodEnd(null);
      }
      if (unlockRows) {
        const typedUnlocks = unlockRows as Array<{
          asset_id: string;
          created_at?: string | null;
          extras_unlocked?: boolean | null;
          has_extras?: boolean | null;
          unlocked_extras?: boolean | null;
        }>;
        setOwnedIds(typedUnlocks.map((row) => row.asset_id));
        setExtrasOwnedIds(
          typedUnlocks
            .filter((row) =>
              Boolean(row.extras_unlocked ?? row.has_extras ?? row.unlocked_extras)
            )
            .map((row) => row.asset_id)
        );
      }
      setWalletReadyUserId(userId);
    },
    [supabase]
  );

  const setPendingPostAuthAction = useCallback((action: PendingPostAuthAction | null) => {
    try {
      if (action) {
        window.sessionStorage.setItem(PENDING_POST_AUTH_KEY, JSON.stringify(action));
      } else {
        window.sessionStorage.removeItem(PENDING_POST_AUTH_KEY);
      }
    } catch {}
  }, []);

  const consumePendingPostAuthAction = useCallback((): PendingPostAuthAction | null => {
    try {
      const raw = window.sessionStorage.getItem(PENDING_POST_AUTH_KEY);
      if (!raw) return null;
      window.sessionStorage.removeItem(PENDING_POST_AUTH_KEY);
      const parsed = JSON.parse(raw) as { kind?: unknown; plan?: unknown };
      if (parsed.kind === "topup") return { kind: "topup" };
      if (parsed.kind === "subscription" || parsed.kind === "payment_modal") {
        const normalizedPlan = normalizeCheckoutPlan(
          typeof parsed.plan === "string" ? parsed.plan : null
        );
        if (normalizedPlan) {
          return { kind: parsed.kind, plan: normalizedPlan };
        }
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setAuthResolved(true);
      if (data.user) loadUserWallet(data.user.id);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      setAuthResolved(true);

      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("reset");
        setAuthError(null);
        setAuthNotice(null);
        setAuthModalOpen(true);
      }

      if (nextUser) {
        const metaDone = Boolean(
          (nextUser.user_metadata as { onboarding_completed?: unknown } | undefined)
            ?.onboarding_completed
        );
        if (metaDone) {
          setOnboardingCompleted(true);
        }
        loadUserWallet(nextUser.id);
      } else {
        setCredits(0);
        setSubscriptionStatus("inactive");
        setSubscriptionPlan(null);
        setHasUsedTrial(false);
        setIsFounder(false);
        setOnboardingCompleted(false);
        setTourOpen(false);
        hasEvaluatedAutoTourRef.current = false;
        setFounderPopoverOpen(false);
        setCurrentPeriodEnd(null);
        setOwnedIds([]);
        setExtrasOwnedIds([]);
        setExtrasUpsellAsset(null);
        setExtrasError(null);
        setFailedAvatarUrl(null);
        setWalletReadyUserId(null);
        setPaymentModalNotice(null);
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get("tour") === "true") {
      urlTourRequestedRef.current = true;
      params.delete("tour");
      const cleanTourSearch = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${cleanTourSearch ? `?${cleanTourSearch}` : ""}`
      );
    }

    const authErrorParam = params.get("auth_error");
    if (authErrorParam === "oauth_failed") {
      setAuthMode("signin");
      setAuthError("Google sign-in could not be completed. Please try again.");
      setAuthNotice(null);
      setAuthModalOpen(true);
      params.delete("auth_error");
      const cleanSearch = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}`
      );
    }

    const status = params.get("checkout");
    const isTopupParam = params.get("topup") === "1";
    const sessionId = params.get("session_id");

    if (status === "canceled") {
      setCheckoutBanner({ type: "canceled", isTopup: isTopupParam });
      window.history.replaceState({}, "", isMemberHomeRoute ? "/home" : "/");
    } else if (status === "success") {
      setCheckoutBanner({ type: "success", isTopup: isTopupParam });
      setLowBalanceDismissed(false);
      window.history.replaceState({}, "", "/home");

      if (sessionId) {
        setIsClaimingCheckout(true);
        (async () => {
          try {
            const res = await fetch("/api/checkout/claim", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sessionId }),
            });
            const data = await res.json();
            if (!res.ok) return;

            if (data.kind === "credit_topup" || isTopupParam) {
              trackPixelEvent(
                "Purchase",
                {
                  currency: "USD",
                  value: 7.99,
                  content_name: "Virtual Presets 50 Credits Member Top-Up",
                },
                sessionId
              );
              const { data: userRes } = await supabase.auth.getUser();
              if (userRes.user) {
                await loadUserWallet(userRes.user.id);
                setTimeout(() => {
                  void loadUserWallet(userRes.user!.id);
                }, 1500);
              }
              return;
            }

            if (!data.tokenHash) return;

            const claimedPlan =
              normalizeCheckoutPlan(data.plan) ?? "beginner_monthly";
            const claimedMeta = CHECKOUT_PLAN_META[claimedPlan];
            const claimedValue =
              typeof data.amountTotal === "number"
                ? data.amountTotal
                : claimedMeta.priceUsd;

            trackPixelEvent(
              "Purchase",
              {
                currency: "USD",
                value: claimedValue,
                content_name: claimedMeta.contentName,
              },
              sessionId
            );

            const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
              token_hash: data.tokenHash,
              type: "magiclink",
            });

            if (!otpError && otpData.user) {
              setUser(otpData.user);
              await loadUserWallet(otpData.user.id);
              setTimeout(() => {
                void loadUserWallet(otpData.user!.id);
              }, 2000);

              setAuthMode("welcome_password");
              setAuthError(null);
              setAuthNotice(null);
              setAuthModalOpen(true);
            }
          } catch (err) {
            console.error("Post-checkout auto-login failed:", err);
          } finally {
            setIsClaimingCheckout(false);
          }
        })();
      }
    }

    return () => subscription.unsubscribe();
  }, [loadUserWallet, supabase, isMemberHomeRoute]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);

    if (authMode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(authEmail, {
        redirectTo: `${window.location.origin}/auth/callback?next=/home`,
      });
      setAuthLoading(false);
      if (error) {
        setAuthError(error.message);
        return;
      }
      setAuthNotice("Password reset link sent! Check your email inbox.");
      return;
    }

    if (authMode === "reset" || authMode === "welcome_password") {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      setAuthLoading(false);
      if (error) {
        setAuthError(error.message);
        return;
      }
      setNewPassword("");
      setAuthModalOpen(false);
      setAuthMode("signin");
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: authPassword,
    });
    setAuthLoading(false);
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthModalOpen(false);
    setAuthEmail("");
    setAuthPassword("");
    if (isLandingRoute || window.location.pathname === "/") {
      router.replace("/home");
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);

    try {
      const currentPathname = window.location.pathname.replace(/\/+$/, "") || "/";
      const targetPathname = currentPathname === "/" ? "/home" : currentPathname;
      const nextPath = `${targetPathname}${window.location.search}`;
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        nextPath
      )}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });
      if (error) {
        setAuthError(error.message);
        setGoogleAuthLoading(false);
      }
    } catch {
      setAuthError("Unable to start Google sign-in. Please try again.");
      setGoogleAuthLoading(false);
    }
  };

  const handleFinishTour = useCallback(() => {
    setTourOpen(false);
    setOnboardingCompleted(true);
    try {
      window.localStorage.setItem("vp_onboarding_completed", "true");
    } catch {}
    if (user) {
      void supabase.auth
        .updateUser({ data: { onboarding_completed: true } })
        .catch(() => {});
    }
  }, [supabase, user]);

  const handleReplayTour = useCallback(() => {
    setAccountOpen(false);
    setFounderPopoverOpen(false);
    setTourOpen(true);
  }, []);

  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  const onboardingSteps = useMemo<OnboardingTourStep[]>(
    () => [
      {
        id: "audition",
        title: "Preview Instantly",
        description:
          "Click any preset to play its audio preview—or play it directly with your computer keyboard or MIDI controller.",
        targetSelector: '[data-tour="first-preset-row"]',
        padding: 6,
        prepare: () => {
          setSelectedPack(null);
          setSearchQuery("");
          setSelectedEngine("All");
          setSelectedType("All");
          setSelectedTag(null);
          setPresetSort("popular");
          setActiveTab("Presets");
        },
      },
      {
        id: "piano-roll",
        title: "Play With the Piano Roll",
        description:
          "Open the interactive Piano Roll to test chords, melodies, or drop in your own MIDI before downloading.",
        targetSelector: '[data-tour="piano-roll-controls"]',
        desktopOnly: true,
        padding: 8,
        prepare: () => {
          setActiveTab("Presets");
          if (!activeAssetRef.current && assetsRef.current.length > 0) {
            setActiveAsset(assetsRef.current[0]);
          }
        },
      },
      {
        id: "link-folders",
        title: "Auto-Save to Your Synth",
        description:
          "Link your Serum 2, Vital, or Analog Lab user folder once, and every preset you download saves straight into your synth.",
        targetSelector: '[data-tour="link-folders"]',
        desktopOnly: true,
        padding: 8,
      },
      {
        id: "credits",
        title: "Grab Your First Sounds",
        description:
          "You're all set. Use your credits to download only the sounds you'll actually use.",
        targetSelector: '[data-tour="credits-balance"]',
        fallbackSelector: '[data-tour="first-preset-download"]',
        ctaLabel: "Start Exploring",
        padding: 8,
      },
    ],
    []
  );

  // Trigger tour via ?tour=true immediately once catalog loads, or auto-launch once on first /home desktop visit
  useEffect(() => {
    if (loadingCatalog || assets.length === 0 || tourOpen) return;

    if (urlTourRequestedRef.current) {
      urlTourRequestedRef.current = false;
      const timer = setTimeout(() => {
        setTourOpen(true);
      }, 250);
      return () => clearTimeout(timer);
    }

    if (hasEvaluatedAutoTourRef.current) return;
    if (!user || walletReadyUserId !== user.id) return;
    if (!(isSubscribed || credits > 0)) return;
    if (activeTab !== "Home") return;
    if (
      authModalOpen ||
      paymentModalOpen ||
      synthFoldersModalOpen ||
      extrasUpsellAsset ||
      accountOpen
    ) {
      return;
    }

    hasEvaluatedAutoTourRef.current = true;

    if (typeof window === "undefined" || window.innerWidth < 768) {
      return;
    }

    let localDone = false;
    try {
      localDone = window.localStorage.getItem("vp_onboarding_completed") === "true";
    } catch {}

    const metaDone = Boolean(
      (user.user_metadata as { onboarding_completed?: unknown } | undefined)
        ?.onboarding_completed
    );

    if (onboardingCompleted || metaDone || localDone) {
      return;
    }

    const timer = setTimeout(() => {
      setTourOpen(true);
    }, 450);

    return () => clearTimeout(timer);
  }, [
    loadingCatalog,
    assets.length,
    tourOpen,
    user,
    walletReadyUserId,
    isSubscribed,
    credits,
    activeTab,
    authModalOpen,
    paymentModalOpen,
    synthFoldersModalOpen,
    extrasUpsellAsset,
    accountOpen,
    onboardingCompleted,
  ]);

  const handleSignOut = async () => {
    setPendingPostAuthAction(null);
    await supabase.auth.signOut();
    setFounderPopoverOpen(false);
    setAccountOpen(false);
    if (isMemberHomeRoute || activeTab === "Home" || activeTab === "My Library") {
      router.replace("/");
    }
  };

  useEffect(() => {
    if (!founderPopoverOpen) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (
        founderPopoverRef.current &&
        !founderPopoverRef.current.contains(e.target as Node)
      ) {
        setFounderPopoverOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFounderPopoverOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [founderPopoverOpen]);

  const playMobilePreview = useCallback(
    async (asset: AudioAsset) => {
      const previewUrl = getPublicStorageUrl(asset.previewPath);
      if (!previewUrl) {
        isSwitchingMobileAudioRef.current = false;
        return;
      }
      const el = mobileAudioRef.current;
      if (!el) {
        isSwitchingMobileAudioRef.current = false;
        return;
      }

      activeAssetRef.current = asset;
      isSwitchingMobileAudioRef.current = true;

      try {
        if (!el.paused) {
          el.pause();
        }
        el.src = previewUrl;
        el.currentTime = 0;
        setIsPlayingPreview(true);
        await el.play();
        isSwitchingMobileAudioRef.current = false;
        updateMediaSessionMetadata(asset);
        setMediaSessionPlaybackState("playing");
      } catch (err) {
        console.error("Mobile audio play failed:", err);
        isSwitchingMobileAudioRef.current = false;
        setIsPlayingPreview(false);
        setMediaSessionPlaybackState("paused");
      }
    },
    [getPublicStorageUrl, updateMediaSessionMetadata, setMediaSessionPlaybackState]
  );

  const triggerSpriteSlice = useCallback(
    (noteName: string, velocity = 0.9, durationSec?: number) => {
      const buffer = spriteBufferRef.current;
      if (!buffer || !buffer.loaded || !samplerGainRef.current) return;

      const midiNum = getMidiNumberForNoteName(noteName);
      const sliceDuration = buffer.duration / SPRITE_NOTE_COUNT;
      const noteIndex = Math.min(SPRITE_NOTE_COUNT - 1, Math.max(0, midiNum - SPRITE_LOW_MIDI));
      const offset = noteIndex * sliceDuration;
      const maxPlayable = Math.max(0.08, sliceDuration - 0.02);

      const now = Tone.now();
      const peakGain = Math.max(0.05, Math.min(1, velocity));

      const priorVoices = activeSpriteVoicesRef.current.get(noteName) ?? [];
      if (priorVoices.length > 0) {
        priorVoices.forEach(({ source: oldSrc, gain: oldGain }) => {
          try {
            oldGain.gain.cancelScheduledValues(now);
            oldGain.gain.setValueAtTime(oldGain.gain.value, now);
            oldGain.gain.linearRampToValueAtTime(0.0001, now + FAST_CUT_SEC);
            oldSrc.stop(now + FAST_CUT_SEC + 0.01);
          } catch {}
        });
        activeSpriteVoicesRef.current.delete(noteName);
      }

      const gain = new Tone.Gain(peakGain).connect(samplerGainRef.current);
      const source = new Tone.ToneBufferSource({
        url: buffer,
        fadeOut: durationSec !== undefined ? TIMED_NOTE_ANTI_CLICK_SEC : 0,
      }).connect(gain);

      if (durationSec !== undefined) {
        const antiClickTail = TIMED_NOTE_ANTI_CLICK_SEC;
        const holdEnd = Math.min(maxPlayable - antiClickTail, Math.max(0.025, durationSec));
        const totalDur = Math.min(maxPlayable, holdEnd + antiClickTail);

        gain.gain.setValueAtTime(peakGain, now);
        gain.gain.setValueAtTime(peakGain, now + holdEnd);
        gain.gain.linearRampToValueAtTime(0.0001, now + totalDur);

        source.onended = () => {
          try {
            source.dispose();
            gain.dispose();
          } catch {}
        };
        source.start(now, offset, totalDur);
      } else {
        const voice: SpriteVoice = { source, gain };
        activeSpriteVoicesRef.current.set(noteName, [voice]);

        source.onended = () => {
          const list = activeSpriteVoicesRef.current.get(noteName);
          if (list) {
            const next = list.filter((v) => v !== voice);
            if (next.length > 0) activeSpriteVoicesRef.current.set(noteName, next);
            else activeSpriteVoicesRef.current.delete(noteName);
          }
          try {
            source.dispose();
            gain.dispose();
          } catch {}
        };
        source.start(now, offset, maxPlayable);
      }
    },
    []
  );

  const triggerTimedNote = useCallback(
    async (noteName: string, durationSec: number, velocity = 0.9) => {
      if (!activeAsset || loadedAssetIdRef.current !== activeAsset.id) return;
      await Tone.start();
      if (spriteBufferRef.current && isSpriteReady) {
        rampGain(samplerGainRef.current, 1, 0.005);
        triggerSpriteSlice(noteName, velocity, durationSec);
      }
    },
    [activeAsset, isSpriteReady, rampGain, triggerSpriteSlice]
  );

  useEffect(() => {
    if (!isRollPlaying) {
      Tone.Transport.stop();
      Tone.Transport.cancel();
      setCurrentStep(null);
      return;
    }

    rampGain(samplerGainRef.current, 1, 0.005);
    Tone.Transport.stop();
    Tone.Transport.cancel();
    Tone.Transport.bpm.value = rollBpm;

    const stepMs = (60 / rollBpm / 8) * 1000;
    const eventId = Tone.Transport.scheduleRepeat((time) => {
      const activeStep = playheadStepRef.current % TOTAL_STEPS;
      Tone.Draw.schedule(() => {
        setCurrentStep(activeStep);
      }, time);

      const notesAtStep = rollNotes.filter((n) => n.step === activeStep);
      const activeNames: string[] = [];

      for (const item of notesAtStep) {
        const durSec = Math.max(0.06, (item.durationSteps * stepMs) / 1000);
        void triggerTimedNote(item.note, durSec, item.velocity ?? 0.9);
        activeNames.push(item.note);
      }

      Tone.Draw.schedule(() => {
        setActiveNotes(activeNames);
      }, time);

      playheadStepRef.current = (activeStep + 1) % TOTAL_STEPS;
    }, "32n");

    Tone.Transport.start();

    return () => {
      Tone.Transport.clear(eventId);
      Tone.Transport.stop();
      Tone.Transport.cancel();
      stopSamplerAudio();
      setCurrentStep(null);
    };
  }, [
    isRollPlaying,
    rollBpm,
    rollNotes,
    triggerTimedNote,
    rampGain,
    stopSamplerAudio,
  ]);

  const handleImportMidiBuffer = async (buffer: ArrayBuffer, filename: string) => {
    const { notes, detectedBpm } = parseMidiFile(buffer);
    if (notes.length === 0) {
      alert("No playable notes found in that MIDI file.");
      return;
    }
    stopPreviewAudio();
    const keyMatchedNotes = transposeNotesToKey(notes, activeAsset?.musicalKey);
    setRollNotes(keyMatchedNotes);
    setIsPresetMidiLocked(false);
    setBpmDisclaimer(null);
    if (detectedBpm) {
      setRollBpm(detectedBpm);
    }
    setImportedMidiName(filename);
    if (activeTab === "Home") {
      setActiveTab("Presets");
    }
    setPianoRollOpen(true);
    playheadStepRef.current = 0;
    await Tone.start();
    rampGain(samplerGainRef.current, 1, 0.005);
    setIsRollPlaying(true);
  };

  const handleImportMidiFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      await handleImportMidiBuffer(buffer, file.name);
    } catch {
      alert("Unable to read that .mid file. Please try another standard MIDI file.");
    } finally {
      e.target.value = "";
    }
  };

  const handlePressNote = useCallback(
    async (noteName: string, _freq: number, velocity = 0.9) => {
      if (isMobileViewport()) return;
      stopPreviewAudio();
      setIsRollPlaying(false);
      setCurrentStep(null);
      setHomeDeckVisible(true);
      setActiveNotes((prev) => (prev.includes(noteName) ? prev : [...prev, noteName]));

      if (!activeAsset || loadedAssetIdRef.current !== activeAsset.id) return;

      ensureAudioBuses();
      await Tone.start();
      if (spriteBufferRef.current && isSpriteReady) {
        rampGain(samplerGainRef.current, 1, 0.005);
        triggerSpriteSlice(noteName, velocity);
      }
    },
    [
      activeAsset,
      ensureAudioBuses,
      isMobileViewport,
      isSpriteReady,
      rampGain,
      stopPreviewAudio,
      triggerSpriteSlice,
    ]
  );

  const handleReleaseNote = useCallback((noteName: string) => {
    setActiveNotes((prev) => prev.filter((n) => n !== noteName));
    const voices = activeSpriteVoicesRef.current.get(noteName);
    if (!voices || voices.length === 0) return;

    const now = Tone.now();
    voices.forEach(({ source, gain }) => {
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(0.0001, now + LIVE_RELEASE_SEC);
        source.stop(now + LIVE_RELEASE_SEC + 0.02);
      } catch {}
    });
    activeSpriteVoicesRef.current.delete(noteName);
  }, []);

  const pressNoteRef = useRef(handlePressNote);
  const releaseNoteRef = useRef(handleReleaseNote);
  const stopSamplerRef = useRef(stopSamplerAudio);

  useEffect(() => {
    pressNoteRef.current = handlePressNote;
    releaseNoteRef.current = handleReleaseNote;
    stopSamplerRef.current = stopSamplerAudio;
  }, [handlePressNote, handleReleaseNote, stopSamplerAudio]);

  const handleHardwareMidiMessage = useCallback((event: MidiMessageEventLike) => {
    if (typeof document !== "undefined" && !document.hasFocus()) return;
    const data = event.data;
    if (!data || data.length < 2) return;

    const status = data[0] & 0xf0;
    const data1 = data[1];
    const data2 = data.length > 2 ? data[2] : 0;

    if (status === 0x90 && data2 > 0) {
      const noteName = midiNumberToNoteName(data1);
      const freq = midiNumberToFreq(data1);
      const velocity = Math.max(0.15, Math.min(1, data2 / 127));
      heldMidiNotesRef.current.add(noteName);
      sustainedNotesRef.current.delete(noteName);
      pressNoteRef.current(noteName, freq, velocity);
      return;
    }

    if (status === 0x80 || (status === 0x90 && data2 === 0)) {
      const noteName = midiNumberToNoteName(data1);
      heldMidiNotesRef.current.delete(noteName);
      if (sustainPedalDownRef.current) {
        sustainedNotesRef.current.add(noteName);
      } else {
        releaseNoteRef.current(noteName);
      }
      return;
    }

    if (status === 0xb0) {
      if (data1 === 64) {
        const isDown = data2 >= 64;
        sustainPedalDownRef.current = isDown;
        if (!isDown) {
          sustainedNotesRef.current.forEach((noteName) => {
            if (!heldMidiNotesRef.current.has(noteName)) {
              releaseNoteRef.current(noteName);
            }
          });
          sustainedNotesRef.current.clear();
        }
      }
      if (data1 === 123 || data1 === 120) {
        stopSamplerRef.current();
      }
    }
  }, []);

  const connectHardwareMidi = useCallback(async () => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<unknown>;
    };
    const hasWebMidi =
      "requestMIDIAccess" in navigator && typeof nav.requestMIDIAccess === "function";
    if (!hasWebMidi) {
      setMidiSupported(false);
      setMidiUnsupportedModalOpen(true);
      return;
    }

    setMidiSupported(true);

    try {
      const access = (await nav.requestMIDIAccess!({ sysex: false })) as unknown as MidiAccessLike;
      midiAccessRef.current = access;
      setMidiAuthorized(true);

      const syncInputs = () => {
        const connectedNames: string[] = [];
        access.inputs.forEach((input) => {
          input.onmidimessage = handleHardwareMidiMessage;
          if (!input.state || input.state === "connected") {
            connectedNames.push(input.name || "USB MIDI Keyboard");
          }
        });
        setMidiDevices(connectedNames);
      };

      syncInputs();
      access.onstatechange = syncInputs;
    } catch {
      setMidiAuthorized(false);
      setMidiDevices([]);
    }
  }, [handleHardwareMidiMessage]);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<unknown>;
    };

    const hasWebMidi =
      "requestMIDIAccess" in navigator && typeof nav.requestMIDIAccess === "function";
    if (!hasWebMidi) {
      setMidiSupported(false);
      return;
    }

    setMidiSupported(true);

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "midi" as PermissionName })
        .then((status) => {
          if (status.state === "granted") {
            connectHardwareMidi();
          }
        })
        .catch(() => {});
    }

    return () => {
      const access = midiAccessRef.current;
      if (access) {
        access.onstatechange = null;
        access.inputs.forEach((input) => {
          input.onmidimessage = null;
        });
      }
    };
  }, [connectHardwareMidi]);

  useEffect(() => {
    if (!midiUnsupportedModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMidiUnsupportedModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [midiUnsupportedModalOpen]);

  useEffect(() => {
    if (!trialUnlockAsset) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !checkoutLoading) {
        setTrialUnlockAsset(null);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [trialUnlockAsset, checkoutLoading]);

  const navigateToPricingSection = useCallback((highlightTrial = true) => {
    const pricingEl = document.getElementById("pricing");
    if (pricingEl) {
      pricingEl.scrollIntoView({ behavior: "smooth", block: "start" });
      if (highlightTrial) {
        if (trialHighlightTimerRef.current) {
          clearTimeout(trialHighlightTimerRef.current);
        }
        setTrialCardHighlighted(true);
        trialHighlightTimerRef.current = setTimeout(() => {
          setTrialCardHighlighted(false);
          trialHighlightTimerRef.current = null;
        }, 2600);
      }
      return;
    }
    setPaymentModalNotice(null);
    setPaymentModalOpen(true);
  }, []);

  const handleTogglePlay = async (asset: AudioAsset) => {
    const wasPlayingSameAsset = activeAsset?.id === asset.id && isPlayingPreview;
    if (!wasPlayingSameAsset && isMobileViewport()) {
      isSwitchingMobileAudioRef.current = true;
    } else {
      isSwitchingMobileAudioRef.current = false;
    }
    stopAllAudio();
    setHomeDeckVisible(true);
    activeAssetRef.current = asset;
    setActiveAsset(asset);
    setAuditionedIds((prev) =>
      prev.includes(asset.id) ? prev : [asset.id, ...prev].slice(0, 25)
    );

    if (wasPlayingSameAsset) {
      return;
    }

    if (isMobileViewport()) {
      await playMobilePreview(asset);
      return;
    }

    if (asset.previewPath) {
      await Tone.start();
      if (
        activeAsset?.id === asset.id &&
        previewBufferRef.current &&
        previewBufferRef.current.loaded &&
        isSampleReady
      ) {
        rampGain(samplerGainRef.current, 0.0001, FAST_CUT_SEC);
        startDesktopPreviewWithFades(previewBufferRef.current);
      } else {
        autoPlayAfterLoadRef.current = true;
        setIsPlayingPreview(true);
      }
    }
  };

  const handleTogglePlayRef = useRef(handleTogglePlay);

  useEffect(() => {
    handleTogglePlayRef.current = handleTogglePlay;
  });

  useEffect(() => {
    activeAssetRef.current = activeAsset;
    isPlayingPreviewRef.current = isPlayingPreview;

    if (isPlayingPreview && activeAsset) {
      updateMediaSessionMetadata(activeAsset);
      setMediaSessionPlaybackState("playing");
    } else if (!isPlayingPreview) {
      setMediaSessionPlaybackState("paused");
    }
  }, [
    activeAsset,
    isPlayingPreview,
    updateMediaSessionMetadata,
    setMediaSessionPlaybackState,
  ]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    const handleMediaPlay = () => {
      const currentAsset = activeAssetRef.current;
      if (!currentAsset) return;

      if (isMobileViewport()) {
        const el = mobileAudioRef.current;
        if (el && el.src) {
          if (el.ended) {
            el.currentTime = 0;
          }
          updateMediaSessionMetadata(currentAsset);
          setIsPlayingPreview(true);
          el.play()
            .then(() => {
              setMediaSessionPlaybackState("playing");
            })
            .catch(() => {
              setIsPlayingPreview(false);
              setMediaSessionPlaybackState("paused");
            });
          return;
        }
        void playMobilePreview(currentAsset);
        return;
      }

      if (!isPlayingPreviewRef.current) {
        void handleTogglePlayRef.current(currentAsset);
      }
    };

    const handleMediaPause = () => {
      if (isMobileViewport()) {
        const el = mobileAudioRef.current;
        if (el) {
          try {
            el.pause();
          } catch {}
        }
        setIsPlayingPreview(false);
        setMediaSessionPlaybackState("paused");
        return;
      }

      stopPreviewAudio();
      setMediaSessionPlaybackState("paused");
    };

    try {
      navigator.mediaSession.setActionHandler("play", handleMediaPlay);
      navigator.mediaSession.setActionHandler("pause", handleMediaPause);
    } catch {}

    return () => {
      try {
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
      } catch {}
    };
  }, [
    isMobileViewport,
    playMobilePreview,
    stopPreviewAudio,
    updateMediaSessionMetadata,
    setMediaSessionPlaybackState,
  ]);

  const closeExtrasUpsellModal = useCallback(() => {
    setExtrasUpsellAsset(null);
    setExtrasError(null);
    setDownloadToast((prev) => (prev?.kind === "reminder" ? null : prev));
  }, []);

  useEffect(() => {
    if (!extrasUpsellAsset) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !unlockingExtrasId && !synthFoldersModalOpen) {
        closeExtrasUpsellModal();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [extrasUpsellAsset, unlockingExtrasId, synthFoldersModalOpen, closeExtrasUpsellModal]);

  const openExtrasUpsell = useCallback((asset: AudioAsset) => {
    setExtrasError(null);
    setExtrasUpsellAsset(asset);
  }, []);

  const triggerExtraDownload = useCallback(
    async (asset: AudioAsset, kind: "midi" | "audio") => {
      const path = kind === "midi" ? asset.midiPath : asset.previewPath;
      const publicUrl = getPublicStorageUrl(path);
      if (!publicUrl) {
        alert(
          kind === "midi"
            ? `No MIDI file attached for ${asset.filename}`
            : `No audio preview file attached for ${asset.filename}`
        );
        return;
      }

      const baseName = asset.filename.replace(/\.[^/.]+$/, "");
      const extMatch = (path || "").match(/(\.[a-zA-Z0-9]+)(?:\?.*)?$/);
      const ext = extMatch ? extMatch[1] : kind === "midi" ? ".mid" : ".wav";
      const downloadFilename =
        kind === "midi" ? `${baseName}${ext}` : `${baseName}_Preview${ext}`;

      try {
        const res = await fetch(publicUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = downloadFilename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      } catch {
        const separator = publicUrl.includes("?") ? "&" : "?";
        const downloadUrl = `${publicUrl}${separator}download=${encodeURIComponent(downloadFilename)}`;
        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = downloadFilename;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    },
    [getPublicStorageUrl]
  );

  const handleUnlockExtras = async (asset: AudioAsset) => {
    if (!user) {
      setExtrasUpsellAsset(null);
      setPaymentModalOpen(true);
      return;
    }
    if (extrasOwnedIds.includes(asset.id)) {
      return;
    }
    if (credits < 1) {
      setExtrasUpsellAsset(null);
      setPaymentModalOpen(true);
      return;
    }

    setUnlockingExtrasId(asset.id);
    setExtrasError(null);

    try {
      const { data: newBalance, error } = await supabase.rpc("unlock_asset_extras", {
        p_asset_id: asset.id,
      });

      if (error) {
        setExtrasError(error.message || "Unable to unlock MIDI + Audio Preview bundle.");
        return;
      }

      if (typeof newBalance === "number") {
        setCredits(newBalance);
      } else if (
        newBalance &&
        typeof newBalance === "object" &&
        "credits" in newBalance &&
        typeof (newBalance as { credits?: unknown }).credits === "number"
      ) {
        setCredits((newBalance as { credits: number }).credits);
      } else {
        setCredits((prev) => Math.max(0, prev - 1));
      }

      setExtrasOwnedIds((prev) => (prev.includes(asset.id) ? prev : [...prev, asset.id]));
    } catch {
      setExtrasError("Network error unlocking extras. Please try again.");
    } finally {
      setUnlockingExtrasId(null);
    }
  };

  const dismissDownloadToast = useCallback(() => {
    if (downloadToastTimerRef.current) {
      clearTimeout(downloadToastTimerRef.current);
      downloadToastTimerRef.current = null;
    }
    downloadToastHoveredRef.current = false;
    setDownloadToast(null);
  }, []);

  const startDownloadToastTimer = useCallback((durationMs: number) => {
    if (downloadToastTimerRef.current) {
      clearTimeout(downloadToastTimerRef.current);
      downloadToastTimerRef.current = null;
    }
    downloadToastRemainingRef.current = durationMs;
    downloadToastStartedAtRef.current = Date.now();
    downloadToastTimerRef.current = setTimeout(() => {
      setDownloadToast(null);
      downloadToastTimerRef.current = null;
    }, durationMs);
  }, []);

  const pauseDownloadToastTimer = useCallback(() => {
    if (!downloadToastAutoDismissRef.current) return;
    downloadToastHoveredRef.current = true;
    if (downloadToastTimerRef.current) {
      clearTimeout(downloadToastTimerRef.current);
      downloadToastTimerRef.current = null;
      const elapsed = Date.now() - downloadToastStartedAtRef.current;
      downloadToastRemainingRef.current = Math.max(
        1800,
        downloadToastRemainingRef.current - elapsed
      );
    }
  }, []);

  const resumeDownloadToastTimer = useCallback(() => {
    if (!downloadToastAutoDismissRef.current || !downloadToastHoveredRef.current) return;
    downloadToastHoveredRef.current = false;
    startDownloadToastTimer(Math.max(1800, downloadToastRemainingRef.current));
  }, [startDownloadToastTimer]);

  const showDownloadToast = useCallback(
    (toast: { kind: "saved" | "reminder" | "permission"; message: string; synth?: string }) => {
      if (downloadToastTimerRef.current) {
        clearTimeout(downloadToastTimerRef.current);
        downloadToastTimerRef.current = null;
      }
      downloadToastHoveredRef.current = false;
      setDownloadToast({ ...toast, id: Date.now() });
      if (toast.kind === "reminder") {
        // Keep unlinked-folder prompt visible until the user dismisses it, closes the modal, or links a folder
        downloadToastAutoDismissRef.current = false;
      } else {
        downloadToastAutoDismissRef.current = true;
        startDownloadToastTimer(5500);
      }
    },
    [startDownloadToastTimer]
  );

  useEffect(() => {
    const supported = isFileSystemAccessSupported();
    setFsSupported(supported);
    setDesktopOs(detectDesktopOS());

    try {
      if (window.localStorage.getItem("vp_synth_folders_banner_dismissed") === "1") {
        setSynthBannerDismissed(true);
      }
    } catch {}

    let cancelled = false;
    if (supported) {
      listSynthFolders()
        .then((folders) => {
          if (!cancelled) {
            setLinkedSynthFolders(folders);
            setSynthFoldersLoaded(true);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSynthFoldersLoaded(true);
          }
        });
    } else {
      setSynthFoldersLoaded(true);
    }

    return () => {
      cancelled = true;
      if (downloadToastTimerRef.current) {
        clearTimeout(downloadToastTimerRef.current);
      }
      if (copiedPathTimerRef.current) {
        clearTimeout(copiedPathTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!synthFoldersModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !linkingSynth) {
        setSynthFoldersModalOpen(false);
        setSynthFolderError(null);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [synthFoldersModalOpen, linkingSynth]);

  const catalogSynths = useMemo(() => {
    const set = new Set<string>(["Analog Lab", "Serum", "Vital"]);
    for (const item of assets) {
      if (item.engine && item.engine.trim()) {
        set.add(item.engine.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [assets]);

  const linkedSynthCount = Object.keys(linkedSynthFolders).length;
  const showSynthPromoBanner =
    canUseSynthFolders &&
    fsSupported &&
    synthFoldersLoaded &&
    linkedSynthCount === 0 &&
    !synthBannerDismissed;

  const handleDismissSynthBanner = () => {
    setSynthBannerDismissed(true);
    try {
      window.localStorage.setItem("vp_synth_folders_banner_dismissed", "1");
    } catch {}
  };

  const handleCopySynthPath = async (synth: string, path: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(path);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = path;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
      }
      if (copiedPathTimerRef.current) {
        clearTimeout(copiedPathTimerRef.current);
      }
      setCopiedPathSynth(synth);
      copiedPathTimerRef.current = setTimeout(() => {
        setCopiedPathSynth(null);
        copiedPathTimerRef.current = null;
      }, 2000);
    } catch {
      setSynthFolderError("Could not copy path to clipboard.");
    }
  };

  const handleLinkSynthFolder = async (synth: string) => {
    setLinkingSynth(synth);
    setSynthFolderError(null);
    try {
      const saved = await pickAndSaveSynthFolder(synth);
      if (saved) {
        setLinkedSynthFolders((prev) => ({
          ...prev,
          [saved.synth]: saved,
        }));
        setDownloadToast((prev) =>
          prev?.kind === "reminder" && prev.synth === saved.synth ? null : prev
        );
      }
    } catch (err) {
      setSynthFolderError(
        err instanceof Error ? err.message : `Unable to link folder for ${synth}.`
      );
    } finally {
      setLinkingSynth(null);
    }
  };

  const handleUnlinkSynthFolder = async (synth: string) => {
    setSynthFolderError(null);
    try {
      await removeSynthFolderHandle(synth);
      setLinkedSynthFolders((prev) => {
        const next = { ...prev };
        delete next[synth];
        return next;
      });
    } catch {
      setSynthFolderError(`Unable to unlink folder for ${synth}.`);
    }
  };

  const triggerFileDownload = async (asset: AudioAsset, userId: string): Promise<boolean> => {
    if (!asset.storagePath) {
      alert(`No storage file attached for ${asset.filename}`);
      return false;
    }

    let promptedForPermission = false;
    const notifyBrowserPermissionPrompt = () => {
      promptedForPermission = true;
      showDownloadToast({
        kind: "permission",
        message: "Click 'Allow' in your browser to drop this preset into your folder.",
      });
    };

    if (fsSupported && linkedSynthFolders[asset.engine]) {
      await ensureSynthFolderPermission(asset.engine, notifyBrowserPermissionPrompt);
    }

    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assetId: asset.id,
        userId,
        storagePath: asset.storagePath,
        filename: asset.filename,
      }),
    });
    const data = await res.json();
    if (!data.url) {
      if (promptedForPermission) setDownloadToast(null);
      alert(data.error || "Unable to download file");
      return false;
    }

    const folderResult = await savePresetToSynthFolder({
      synth: asset.engine,
      packName: asset.packTitle,
      fileName: asset.filename,
      fileUrl: data.url,
      onRequestingPermission: notifyBrowserPermissionPrompt,
    });

    if (folderResult.saved) {
      showDownloadToast({
        kind: "saved",
        message: `Saved to ${folderResult.path}`,
      });
      return true;
    }

    if (promptedForPermission) {
      setDownloadToast(null);
    }

    window.location.href = data.url;

    if (canUseSynthFolders && fsSupported && !linkedSynthFolders[asset.engine]) {
      showDownloadToast({
        kind: "reminder",
        message: `Downloaded ${asset.filename}`,
        synth: asset.engine,
      });
    }

    return true;
  };

  const handleUnlockAsset = async (asset: AudioAsset) => {
    if (!user) {
      setTrialUnlockAsset(asset);
      return;
    }
    if (ownedIds.includes(asset.id)) {
      await triggerFileDownload(asset, user.id);
      return;
    }
    if (credits < asset.credits) {
      setPaymentModalOpen(true);
      return;
    }

    const { data: newBalance, error } = await supabase.rpc("unlock_asset", {
      p_asset_id: asset.id,
    });

    if (error) {
      alert(error.message);
      return;
    }

    if (typeof newBalance === "number") {
      setCredits(newBalance);
    }

    setOwnedIds((prev) => (prev.includes(asset.id) ? prev : [...prev, asset.id]));

    await triggerFileDownload(asset, user.id);

    if (!extrasOwnedIds.includes(asset.id)) {
      openExtrasUpsell(asset);
    }
  };

  const handleStartSubscription = async (planOverride?: CheckoutPlan) => {
    const planToStart = planOverride ?? selectedPlan;
    if (planOverride) setSelectedPlan(planOverride);

    if (planToStart === "trial" && user && hasUsedTrial) {
      const msg =
        "You have already used the $1 7-day trial. Please select a Beginner or Pro plan to continue.";
      setPaymentModalNotice(msg);
      alert(msg);
      return;
    }

    const planMeta = CHECKOUT_PLAN_META[planToStart];

    trackPixelEvent("InitiateCheckout", {
      currency: "USD",
      value: planMeta.priceUsd,
      content_name: planMeta.contentName,
    });

    setCheckoutLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "subscription", plan: planToStart }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errMsg = data.error || "Unable to start subscription checkout";
        setPaymentModalNotice(errMsg);
        alert(errMsg);
        setCheckoutLoading(false);
        return;
      }
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      alert("Network error connecting to Stripe Checkout");
      setCheckoutLoading(false);
    }
  };

  const handleTopupCredits = async () => {
    if (!user) {
      setPendingPostAuthAction({ kind: "topup" });
      setPaymentModalOpen(false);
      setAuthMode("signin");
      setAuthError(null);
      setAuthNotice("Sign in to your member account to top up credits.");
      setAuthModalOpen(true);
      return;
    }

    trackPixelEvent("InitiateCheckout", {
      currency: "USD",
      value: 7.99,
      content_name: "Virtual Presets 50 Credits Member Top-Up",
    });

    setTopupLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "topup" }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Unable to start credit top-up");
        setTopupLoading(false);
        return;
      }
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      alert("Network error connecting to Stripe Checkout");
      setTopupLoading(false);
    }
  };

  const handleStartSubscriptionRef = useRef(handleStartSubscription);
  const handleTopupCreditsRef = useRef(handleTopupCredits);
  useEffect(() => {
    handleStartSubscriptionRef.current = handleStartSubscription;
    handleTopupCreditsRef.current = handleTopupCredits;
  });

  const handleClosePaymentModal = useCallback(async () => {
    if (checkoutLoading) return;
    setPaymentModalOpen(false);
    setPaymentModalNotice(null);
    if (
      user &&
      walletReadyUserId === user.id &&
      !isSubscribed &&
      credits <= 0 &&
      checkoutBanner?.type !== "success"
    ) {
      setPendingPostAuthAction(null);
      await supabase.auth.signOut();
      if (isMemberHomeRoute || activeTab === "Home" || activeTab === "My Library") {
        router.replace("/");
      }
    }
  }, [
    checkoutLoading,
    user,
    walletReadyUserId,
    isSubscribed,
    credits,
    checkoutBanner?.type,
    setPendingPostAuthAction,
    supabase,
    isMemberHomeRoute,
    activeTab,
    router,
  ]);

  useEffect(() => {
    if (!paymentModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        void handleClosePaymentModal();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [paymentModalOpen, handleClosePaymentModal]);

  useEffect(() => {
    if (!user || walletReadyUserId !== user.id) return;

    const pending = consumePendingPostAuthAction();
    if (pending) {
      if (pending.kind === "topup") {
        if (isSubscribed) {
          void handleTopupCreditsRef.current();
          return;
        }
        if (credits <= 0) {
          setPaymentModalNotice(
            "No active membership found for this account. Choose a plan to get started."
          );
        }
        setPaymentModalOpen(true);
        return;
      }

      if (pending.kind === "subscription") {
        const normalizedPlan = normalizeCheckoutPlan(pending.plan) ?? "pro_monthly";
        if (normalizedPlan === "beginner_yearly" || normalizedPlan === "pro_yearly") {
          setBillingInterval("yearly");
        } else if (normalizedPlan === "beginner_monthly" || normalizedPlan === "pro_monthly") {
          setBillingInterval("monthly");
        }
        setSelectedPlan(normalizedPlan);
        if (!isSubscribed) {
          void handleStartSubscriptionRef.current(normalizedPlan);
        }
        return;
      }

      if (pending.kind === "payment_modal") {
        const normalizedPlan = normalizeCheckoutPlan(pending.plan) ?? "pro_monthly";
        if (normalizedPlan === "beginner_yearly" || normalizedPlan === "pro_yearly") {
          setBillingInterval("yearly");
        } else if (normalizedPlan === "beginner_monthly" || normalizedPlan === "pro_monthly") {
          setBillingInterval("monthly");
        }
        setSelectedPlan(normalizedPlan);
        if (!isSubscribed) {
          if (credits <= 0) {
            setPaymentModalNotice(
              "No active membership found for this account. Choose a plan to get started."
            );
          }
          setPaymentModalOpen(true);
        }
        return;
      }
    }

    if (
      !isSubscribed &&
      credits <= 0 &&
      !checkoutLoading &&
      checkoutBanner?.type !== "success" &&
      !(authModalOpen && (authMode === "welcome_password" || authMode === "reset"))
    ) {
      setAuthModalOpen(false);
      setPaymentModalNotice(
        "No active membership found for this account. Choose a plan to get started."
      );
      setPaymentModalOpen(true);
    }
  }, [
    user,
    walletReadyUserId,
    isSubscribed,
    credits,
    checkoutLoading,
    checkoutBanner?.type,
    authModalOpen,
    authMode,
    consumePendingPostAuthAction,
  ]);

  const handleOpenPortal = async () => {
    setPortalLoading(true);
    try {
      const res = await fetch("/api/portal", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Unable to open billing portal");
        setPortalLoading(false);
        return;
      }
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      alert("Network error connecting to Stripe Billing Portal");
      setPortalLoading(false);
    }
  };

  const typeOptions = useMemo<DropdownOption[]>(() => {
    const defaults = ["Lead", "Keys", "Pads", "Bass", "Plucks", "Drums", "Vocal", "Texture"];
    const found = new Set<string>(defaults);
    for (const item of assets) {
      if (item.category) found.add(item.category);
    }
    return [
      { value: "All", label: "All Types" },
      ...Array.from(found).map((cat) => ({ value: cat, label: cat })),
    ];
  }, [assets]);

  const homeDiscoveryPills = useMemo(() => {
    const enginePills: {
      id: string;
      label: string;
      action: "engine" | "type";
      value: string;
    }[] = [
      { id: "pill-analog-lab", label: "analog lab", action: "engine", value: "Analog Lab" },
      { id: "pill-serum", label: "serum", action: "engine", value: "Serum" },
      { id: "pill-vital", label: "vital", action: "engine", value: "Vital" },
    ];

    const categoryCounts = new Map<string, number>();
    for (const item of assets) {
      if (item.category) {
        categoryCounts.set(item.category, (categoryCounts.get(item.category) ?? 0) + 1);
      }
    }
    const topCategories = Array.from(categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat]) => ({
        id: `pill-cat-${cat}`,
        label: cat.toLowerCase(),
        action: "type" as const,
        value: cat,
      }));

    return [...enginePills, ...topCategories];
  }, [assets]);

  const homeLiveSearch = useMemo(() => {
    const rawQuery = searchQuery.trim().toLowerCase();
    const queryTokens = rawQuery
      .split(/[\s,._-]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (queryTokens.length === 0) {
      return {
        matchingPacks: [] as Pack[],
        matchingAssets: [] as AudioAsset[],
        similarAssets: [] as AudioAsset[],
        totalMatches: 0,
      };
    }

    const matchingPacks = packs.filter((p) => {
      const hay = `${p.title} ${p.genre} ${p.description} ${p.creator}`.toLowerCase();
      return queryTokens.every((t) => hay.includes(t) || hay.includes(normalizeSearchWord(t)));
    });

    const scoredAssets = assets
      .map((item) => ({ item, score: scoreAssetSearchMatch(item, rawQuery, queryTokens) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.item.unlockCount ?? 0) - (a.item.unlockCount ?? 0);
      });

    const directMatches = scoredAssets.map((s) => s.item);
    const directIds = new Set(directMatches.map((m) => m.id));
    const seedPool = directMatches.slice(0, 3);

    const similarAssets = rankSimilarAssets(
      assets.filter((item) => !directIds.has(item.id)),
      seedPool,
      queryTokens
    ).slice(0, 4);

    return {
      matchingPacks: matchingPacks.slice(0, 3),
      matchingAssets: directMatches.slice(0, 5),
      similarAssets,
      totalMatches: directMatches.length,
    };
  }, [assets, packs, searchQuery]);

  const searchResultPartition = useMemo(() => {
    const rawQuery = searchQuery.trim().toLowerCase();
    const queryTokens = rawQuery
      .split(/[\s,._-]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const filterEligible = assets.filter((item) => {
      if (activeTab === "My Library" && !ownedIds.includes(item.id)) return false;
      if (selectedPack && item.packId !== selectedPack.id) return false;
      if (selectedEngine !== "All" && item.engine !== selectedEngine) return false;
      if (
        selectedType !== "All" &&
        item.category.toLowerCase() !== selectedType.toLowerCase()
      ) {
        return false;
      }
      if (selectedTag && !item.tags.includes(selectedTag)) return false;
      return true;
    });

    if (queryTokens.length === 0) {
      return {
        directAssets: filterEligible,
        similarAssets: [] as AudioAsset[],
        hasActiveSearch: false,
      };
    }

    const scoredDirect = filterEligible
      .map((item) => ({ item, score: scoreAssetSearchMatch(item, rawQuery, queryTokens) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.item.unlockCount ?? 0) - (a.item.unlockCount ?? 0);
      });

    const directAssets = scoredDirect.map((s) => s.item);
    const directIds = new Set(directAssets.map((a) => a.id));
    const seedPool = directAssets.slice(0, 3);

    // Recommend similar presets across ALL synths in the catalog (no synth lock-in)
    const similarPool = assets.filter((item) => {
      if (directIds.has(item.id)) return false;
      if (activeTab === "My Library" && !ownedIds.includes(item.id)) return false;
      return true;
    });

    const similarAssets = rankSimilarAssets(similarPool, seedPool, queryTokens).slice(0, 60);

    return {
      directAssets,
      similarAssets,
      hasActiveSearch: true,
    };
  }, [assets, activeTab, ownedIds, selectedPack, selectedEngine, selectedType, selectedTag, searchQuery]);

  const sortAssetsByPopularity = useCallback((list: AudioAsset[]) => {
    const stableHash = (str: string) => {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) % 1000;
    };

    return [...list].sort((a, b) => {
      const diff = (b.unlockCount ?? 0) - (a.unlockCount ?? 0);
      if (diff !== 0) return diff;
      const aPopTie = (a.previewPath ? 50 : 0) + stableHash(`pop:${a.id}`);
      const bPopTie = (b.previewPath ? 50 : 0) + stableHash(`pop:${b.id}`);
      return bPopTie - aPopTie;
    });
  }, []);

  const popularHomeAssets = useMemo(
    () => sortAssetsByPopularity(assets).slice(0, 6),
    [assets, sortAssetsByPopularity]
  );

  useEffect(() => {
    ownedIdsRef.current = ownedIds;
  }, [ownedIds]);

  useEffect(() => {
    auditionedIdsRef.current = auditionedIds;
  }, [auditionedIds]);

  useEffect(() => {
    setRecommendedSeedOwnedIds(ownedIdsRef.current);
    setRecommendedSeedAuditionedIds(auditionedIdsRef.current);
  }, [activeTab, presetSort, walletReadyUserId]);

  const filteredAssets = useMemo(() => {
    const { directAssets, similarAssets, hasActiveSearch } = searchResultPartition;

    if (hasActiveSearch) {
      return [...directAssets, ...similarAssets];
    }

    const base = directAssets;

    if (activeTab !== "Presets") {
      return base;
    }

    const stableHash = (str: string) => {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) % 1000;
    };

    if (presetSort === "newest") {
      return [...base].sort((a, b) => {
        const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
        const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
        if (bTime !== aTime) return bTime - aTime;
        return a.filename.localeCompare(b.filename);
      });
    }

    if (presetSort === "popular") {
      return sortAssetsByPopularity(base);
    }

    const ownedSet = new Set(recommendedSeedOwnedIds);
    const auditionedSet = new Set(recommendedSeedAuditionedIds);
    const seedAssets = assets.filter((a) => ownedSet.has(a.id) || auditionedSet.has(a.id));

    const tagWeights = new Map<string, number>();
    const categoryWeights = new Map<string, number>();
    const engineWeights = new Map<string, number>();
    const packWeights = new Map<string, number>();

    for (const seed of seedAssets) {
      const mult = ownedSet.has(seed.id) ? 2 : 1;
      categoryWeights.set(seed.category, (categoryWeights.get(seed.category) ?? 0) + 3 * mult);
      engineWeights.set(seed.engine, (engineWeights.get(seed.engine) ?? 0) + 2 * mult);
      if (seed.packId) {
        packWeights.set(seed.packId, (packWeights.get(seed.packId) ?? 0) + 1.5 * mult);
      }
      for (const tag of seed.tags) {
        const normalized = tag.toLowerCase();
        tagWeights.set(normalized, (tagWeights.get(normalized) ?? 0) + 2 * mult);
      }
    }

    const scoreAsset = (item: AudioAsset) => {
      let score = 0;
      score += categoryWeights.get(item.category) ?? 0;
      score += engineWeights.get(item.engine) ?? 0;
      score += packWeights.get(item.packId) ?? 0;
      for (const tag of item.tags) {
        score += tagWeights.get(tag.toLowerCase()) ?? 0;
      }
      score += Math.min(3, (item.unlockCount ?? 0) * 0.25);
      score += stableHash(`fy:${item.id}`) / 1000;
      if (ownedSet.has(item.id)) {
        score -= 100;
      }
      return score;
    };

    return [...base].sort((a, b) => scoreAsset(b) - scoreAsset(a));
  }, [
    searchResultPartition,
    activeTab,
    presetSort,
    recommendedSeedOwnedIds,
    recommendedSeedAuditionedIds,
    assets,
    sortAssetsByPopularity,
  ]);

  const handleSelectAdjacentPreset = useCallback(
    (direction: 1 | -1) => {
      const list = activeTab === "Home" ? (!user ? popularHomeAssets : assets) : filteredAssets;
      if (list.length === 0) return;
      const currIdx = activeAsset ? list.findIndex((a) => a.id === activeAsset.id) : -1;
      const nextIdx =
        currIdx === -1
          ? direction === 1
            ? 0
            : list.length - 1
          : (currIdx + direction + list.length) % list.length;
      const nextAsset = list[nextIdx];
      if (!nextAsset) return;
      void handleTogglePlay(nextAsset);
    },
    [activeAsset, activeTab, assets, filteredAssets, handleTogglePlay, popularHomeAssets, user]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === "Space" || e.key === " ") {
        if (e.repeat) return;
        e.preventDefault();
        if (isPianoRollVisible) {
          void togglePianoRollPlayback();
        } else if (activeAsset) {
          void handleTogglePlay(activeAsset);
        }
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        handleSelectAdjacentPreset(1);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        handleSelectAdjacentPreset(-1);
        return;
      }
      if (!showSynthDeck) return;
      const found = pianoKeys.find((k) => k.keyBind === e.key.toLowerCase());
      if (found && !e.repeat) {
        handlePressNote(found.note, found.freq);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!showSynthDeck) return;
      const found = pianoKeys.find((k) => k.keyBind === e.key.toLowerCase());
      if (found) {
        handleReleaseNote(found.note);
      }
    };

    const handleWindowBlur = () => {
      stopSamplerAudio();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    activeAsset,
    showSynthDeck,
    isPianoRollVisible,
    togglePianoRollPlayback,
    handleTogglePlay,
    pianoKeys,
    handlePressNote,
    handleReleaseNote,
    handleSelectAdjacentPreset,
    stopSamplerAudio,
  ]);

  const allNavItems: { label: TabType; icon: "home" | "sliders" | "layers" | "download" }[] = [
    { label: "Home", icon: "home" },
    { label: "Presets", icon: "sliders" },
    { label: "Packs", icon: "layers" },
    { label: "My Library", icon: "download" },
  ];
  const isMemberNav = Boolean(user) || (isMemberHomeRoute && !authResolved);
  const navItems = isMemberNav
    ? allNavItems
    : allNavItems.filter((item) => item.label === "Home" || item.label === "Presets");

  const userAvatarUrl = useMemo(() => {
    const meta = user?.user_metadata as
      | { avatar_url?: unknown; picture?: unknown }
      | undefined;
    const candidate =
      typeof meta?.avatar_url === "string" && meta.avatar_url.trim()
        ? meta.avatar_url.trim()
        : typeof meta?.picture === "string" && meta.picture.trim()
        ? meta.picture.trim()
        : null;
    if (!candidate) return null;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
    } catch {}
    return null;
  }, [user]);

  const userInitials = useMemo(() => {
    const meta = user?.user_metadata as
      | { full_name?: unknown; name?: unknown }
      | undefined;
    const fullName =
      typeof meta?.full_name === "string" && meta.full_name.trim()
        ? meta.full_name.trim()
        : typeof meta?.name === "string" && meta.name.trim()
        ? meta.name.trim()
        : "";
    if (fullName) {
      const parts = fullName.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
      }
      if (parts[0]?.[0]) {
        return parts[0][0].toUpperCase();
      }
    }
    return (user?.email?.[0] ?? "P").toUpperCase();
  }, [user]);

  const renderUserAvatar = (size: "sm" | "md") => {
    const showImage = Boolean(userAvatarUrl && failedAvatarUrl !== userAvatarUrl);
    const isOptimizedHost = (() => {
      if (!userAvatarUrl) return false;
      try {
        const host = new URL(userAvatarUrl).hostname.toLowerCase();
        return host.endsWith("googleusercontent.com") || host.endsWith(".supabase.co");
      } catch {
        return false;
      }
    })();

    const sizeClass =
      size === "sm"
        ? "w-6 h-6 text-[10px]"
        : "w-10 h-10 text-sm";

    return (
      <div
        className={`relative ${sizeClass} rounded-full overflow-hidden bg-gradient-to-br from-blue-600 to-cyan-500 text-white flex items-center justify-center font-bold uppercase shrink-0 ring-1 ring-white/15`}
      >
        {showImage && userAvatarUrl ? (
          <Image
            src={userAvatarUrl}
            alt={user?.email || "Account avatar"}
            fill
            sizes={size === "sm" ? "24px" : "40px"}
            quality={80}
            unoptimized={!isOptimizedHost}
            referrerPolicy="no-referrer"
            onError={() => setFailedAvatarUrl(userAvatarUrl)}
            className="object-cover"
          />
        ) : (
          <span>{userInitials}</span>
        )}
      </div>
    );
  };

  const renderOctaveControls = () => (
    <div className="flex flex-col items-center justify-center gap-1 shrink-0 select-none">
      <button
        type="button"
        onClick={() => setOctaveShift((prev) => Math.min(2, prev + 1))}
        disabled={octaveShift >= 2}
        title="Octave Up (+1 Oct)"
        aria-label="Octave Up"
        className="w-7 h-6 rounded-md border border-white/15 bg-white/[0.06] hover:bg-blue-600/25 hover:border-blue-400 disabled:opacity-30 disabled:pointer-events-none text-xs font-mono font-bold text-cyan-300 flex items-center justify-center transition-colors"
      >
        +
      </button>
      <span className="text-[9px] font-mono text-zinc-400 leading-none px-1">
        {octaveLabel}
      </span>
      <button
        type="button"
        onClick={() => setOctaveShift((prev) => Math.max(-2, prev - 1))}
        disabled={octaveShift <= -2}
        title="Octave Down (-1 Oct)"
        aria-label="Octave Down"
        className="w-7 h-6 rounded-md border border-white/15 bg-white/[0.06] hover:bg-blue-600/25 hover:border-blue-400 disabled:opacity-30 disabled:pointer-events-none text-xs font-mono font-bold text-cyan-300 flex items-center justify-center transition-colors"
      >
        −
      </button>
    </div>
  );

  const renderPianoStrip = (
    showKeyBindLabel: boolean,
    minWidthClass: string,
    interactive = true,
    shadowed = false
  ) => (
    <div className={`relative h-14 ${minWidthClass} flex-1 flex select-none`}>
      {pianoKeys
        .filter((n) => !n.isBlack)
        .map((k) => {
          const isPressed = interactive && activeNotes.includes(k.note);
          return (
            <button
              key={k.keyBind}
              type="button"
              disabled={!interactive}
              onPointerDown={
                interactive
                  ? (e) => {
                      e.preventDefault();
                      void handlePressNote(k.note, k.freq);
                    }
                  : undefined
              }
              onPointerUp={interactive ? () => handleReleaseNote(k.note) : undefined}
              onPointerLeave={interactive ? () => handleReleaseNote(k.note) : undefined}
              onPointerCancel={interactive ? () => handleReleaseNote(k.note) : undefined}
              className={`flex-1 h-full border rounded-b-md flex flex-col justify-end items-center pb-1 transition-all ${
                interactive ? "touch-none" : "pointer-events-none"
              } ${
                shadowed
                  ? "bg-zinc-700/80 text-zinc-400 border-zinc-500/70"
                  : isPressed
                  ? "bg-blue-600 text-white border-blue-500 shadow-[0_0_12px_rgba(37,99,235,0.75)] translate-y-0.5"
                  : "bg-zinc-100 text-zinc-800 border-zinc-400 hover:bg-blue-50"
              }`}
            >
              {showKeyBindLabel && (
                <span className="text-[9px] font-mono uppercase opacity-75">{k.keyBind}</span>
              )}
            </button>
          );
        })}

      <div className="pointer-events-none absolute inset-0 flex">
        {pianoKeys.map((k, idx) => {
          if (!k.isBlack) return null;
          const whiteKeysBefore = pianoKeys.slice(0, idx).filter((n) => !n.isBlack).length;
          const leftPercent = (whiteKeysBefore / 10) * 100 - 3;
          const isPressed = interactive && activeNotes.includes(k.note);
          return (
            <button
              key={k.keyBind}
              type="button"
              disabled={!interactive}
              style={{ left: `${leftPercent}%` }}
              onPointerDown={
                interactive
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void handlePressNote(k.note, k.freq);
                    }
                  : undefined
              }
              onPointerUp={interactive ? () => handleReleaseNote(k.note) : undefined}
              onPointerLeave={interactive ? () => handleReleaseNote(k.note) : undefined}
              onPointerCancel={interactive ? () => handleReleaseNote(k.note) : undefined}
              className={`pointer-events-none absolute top-0 w-[6%] h-[58%] rounded-b z-10 flex flex-col justify-end items-center pb-0.5 text-[8px] font-mono uppercase transition-all ${
                interactive ? "sm:pointer-events-auto touch-none" : ""
              } ${
                shadowed
                  ? "bg-zinc-950 text-zinc-500 border border-white/10"
                  : isPressed
                  ? "bg-blue-500 text-white shadow-[0_0_12px_rgba(59,130,246,0.9)] translate-y-0.5"
                  : "bg-slate-900 text-slate-400 hover:bg-slate-800 shadow"
              }`}
            >
              {showKeyBindLabel ? k.keyBind : ""}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderPackCard = (pack: Pack, gridClassName: string) => {
    const coverUrl = getPublicStorageUrl(pack.coverImage);
    const packHref = getPackPath(pack);
    return (
      <a
        key={pack.id}
        href={packHref}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          setSelectedPack(pack);
          setActiveTab("Presets");
        }}
        className={`group block relative rounded-xl overflow-hidden cursor-pointer border transition-all hover:-translate-y-0.5 border-white/[0.07] bg-zinc-900/60 hover:border-blue-500/60 ${gridClassName}`}
      >
        <div
          className={`aspect-square w-full bg-gradient-to-br ${pack.coverGradient} flex items-center justify-center relative overflow-hidden`}
        >
          {coverUrl ? (
            <Image
              src={coverUrl}
              alt={pack.title}
              fill
              sizes="(max-width: 768px) 50vw, 280px"
              quality={80}
              className="object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <span className="text-lg font-extrabold tracking-tight text-white/90">
              VP
            </span>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 pt-6 pb-2.5 px-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-start">
            <span className="text-xs font-bold text-white leading-tight drop-shadow truncate">
              {pack.title}
            </span>
          </div>
        </div>
      </a>
    );
  };

  const renderProducerCarousel = (borderless = false) => (
    <section
      id="producers"
      aria-label="Sound Designers"
      className={
        borderless
          ? "py-4 sm:py-6 space-y-5 overflow-hidden"
          : "rounded-3xl border py-6 sm:py-8 space-y-5 overflow-hidden bg-white/[0.02] border-white/[0.08]"
      }
    >
      <style>{`
        @keyframes vpMarqueeStream {
          0% {
            transform: translate3d(0, 0, 0);
          }
          100% {
            transform: translate3d(-50%, 0, 0);
          }
        }
        .vp-stream-row {
          display: flex;
          flex-direction: row;
          flex-wrap: nowrap;
          width: max-content;
          animation: vpMarqueeStream 36s linear infinite;
          will-change: transform;
        }
      `}</style>

      <div className={borderless ? "space-y-1.5" : "px-6 sm:px-8 space-y-1.5"}>
        <h2 className="text-xl md:text-2xl font-extrabold tracking-tight text-white">
          NOT JUST RANDOM SOUNDS…
        </h2>
        <p className="text-sm text-zinc-400">
          Each preset is hand crafted by experienced sound designers in the industry...
        </p>
      </div>

      {/* Mobile: smooth horizontal snap-scroll carousel */}
      <div className="flex md:hidden overflow-x-auto snap-x snap-mandatory gap-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {PRODUCER_STREAM_IMAGES.map((item) => (
          <div
            key={`mobile-${item.id}`}
            className={`relative w-[78vw] max-w-[280px] aspect-square shrink-0 snap-start rounded-2xl overflow-hidden border border-white/[0.08] bg-gradient-to-br ${item.gradient} flex items-center justify-center shadow-lg`}
          >
            {item.image ? (
              <img
                src={item.image}
                alt={item.alt}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <span className="text-2xl font-extrabold tracking-tight text-white/90">
                VP
              </span>
            )}
            {item.name && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-black/95 via-black/65 to-transparent flex flex-col justify-end p-4 md:p-5 text-left">
                <div className="flex items-center gap-1.5">
                  <span className="text-lg md:text-xl font-bold text-white tracking-tight leading-tight drop-shadow-sm">
                    {item.name}
                  </span>
                  {item.verified && (
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="w-4 h-4 md:w-5 md:h-5 text-sky-400 shrink-0 drop-shadow-sm"
                      aria-label="Verified producer"
                    >
                      <path
                        fillRule="evenodd"
                        clipRule="evenodd"
                        d="M8.603 3.799A4.49 4.49 0 0112 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 013.498 1.307 4.491 4.491 0 011.307 3.497A4.49 4.49 0 0121.75 12a4.49 4.49 0 01-1.549 3.397 4.491 4.491 0 01-1.307 3.497 4.491 4.491 0 01-3.497 1.307A4.49 4.49 0 0112 21.75a4.49 4.49 0 01-3.397-1.549 4.49 4.49 0 01-3.498-1.306 4.491 4.491 0 01-1.307-3.498A4.49 4.49 0 012.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 011.307-3.497 4.49 4.49 0 013.497-1.307zm7.007 6.387a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
                      />
                    </svg>
                  )}
                </div>
                {item.credits && item.credits.length > 0 && (
                  <ul className="mt-1.5 min-h-[3.75rem] space-y-0.5 text-xs text-zinc-200 leading-snug">
                    {item.credits.map((credit) => (
                      <li key={credit} className="flex items-start gap-1.5">
                        <span className="text-sky-400/80 leading-snug" aria-hidden="true">
                          •
                        </span>
                        <span>{credit}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop: continuous horizontal marquee (duplicated seamlessly for infinite loop) */}
      <div className="hidden md:block relative w-full overflow-hidden">
        {!borderless && (
          <>
            <div className="pointer-events-none absolute inset-y-0 left-0 w-8 sm:w-14 bg-gradient-to-r from-[#0c0e13] to-transparent z-10" />
            <div className="pointer-events-none absolute inset-y-0 right-0 w-8 sm:w-14 bg-gradient-to-l from-[#0c0e13] to-transparent z-10" />
          </>
        )}

        <div className="vp-stream-row flex flex-row flex-nowrap items-stretch gap-5 pr-5">
          {[...PRODUCER_STREAM_IMAGES, ...PRODUCER_STREAM_IMAGES].map((item, index) => (
            <div
              key={`${item.id}-${index}`}
              className={`relative w-64 h-64 sm:w-80 sm:h-80 lg:w-[355px] lg:h-[355px] shrink-0 rounded-2xl overflow-hidden border border-white/[0.08] bg-gradient-to-br ${item.gradient} flex items-center justify-center shadow-lg`}
            >
              {item.image ? (
                <img
                  src={item.image}
                  alt={item.alt}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <span className="text-2xl font-extrabold tracking-tight text-white/90">
                  VP
                </span>
              )}
              {item.name && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-t from-black/95 via-black/65 to-transparent flex flex-col justify-end p-4 md:p-5 text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg md:text-xl font-bold text-white tracking-tight leading-tight drop-shadow-sm">
                      {item.name}
                    </span>
                    {item.verified && (
                      <svg
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        className="w-4 h-4 md:w-5 md:h-5 text-sky-400 shrink-0 drop-shadow-sm"
                        aria-label="Verified producer"
                      >
                        <path
                          fillRule="evenodd"
                          clipRule="evenodd"
                          d="M8.603 3.799A4.49 4.49 0 0112 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 013.498 1.307 4.491 4.491 0 011.307 3.497A4.49 4.49 0 0121.75 12a4.49 4.49 0 01-1.549 3.397 4.491 4.491 0 01-1.307 3.497 4.491 4.491 0 01-3.497 1.307A4.49 4.49 0 0112 21.75a4.49 4.49 0 01-3.397-1.549 4.49 4.49 0 01-3.498-1.306 4.491 4.491 0 01-1.307-3.498A4.49 4.49 0 012.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 011.307-3.497 4.49 4.49 0 013.497-1.307zm7.007 6.387a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
                        />
                      </svg>
                    )}
                  </div>
                  {item.credits && item.credits.length > 0 && (
                    <ul className="mt-1.5 min-h-[4.25rem] space-y-0.5 text-xs md:text-sm text-zinc-200 leading-snug">
                      {item.credits.map((credit) => (
                        <li key={credit} className="flex items-start gap-1.5">
                          <span className="text-sky-400/80 leading-snug" aria-hidden="true">
                            •
                          </span>
                          <span>{credit}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  const renderAssetRow = (
    item: AudioAsset,
    options?: { priority?: boolean; tourFirstRow?: boolean }
  ) => {
    const isCurrent = activeAsset?.id === item.id;
    const isRowPlaying = isCurrent && isPlayingPreview;
    const isOwned = ownedIds.includes(item.id);
    const bars = item.waveformBars.split(",").map(Number);
    const coverUrl = getPublicStorageUrl(item.coverImage);

    return (
      <div
        key={item.id}
        data-tour={options?.tourFirstRow ? "first-preset-row" : undefined}
        onClick={() => {
          void handleTogglePlay(item);
        }}
        className={`group flex items-center justify-between gap-2.5 md:gap-4 px-2.5 md:px-3 py-2.5 rounded-xl transition-all cursor-pointer ${
          isCurrent && showSynthDeck
            ? "bg-white/[0.06] ring-1 ring-blue-500/40"
            : "hover:bg-white/[0.035]"
        }`}
      >
        <div className="flex items-center gap-3 md:gap-3.5 min-w-0 flex-1">
          <div
            className={`relative w-10 h-10 rounded-lg bg-gradient-to-br ${item.coverGradient} flex items-center justify-center text-white shrink-0 shadow-sm overflow-hidden`}
          >
            {coverUrl ? (
              <Image
                src={coverUrl}
                alt={item.packTitle}
                fill
                sizes="48px"
                quality={75}
                preload={options?.priority}
                className="object-cover"
              />
            ) : (
              <span
                className={`text-[10px] font-extrabold transition-opacity ${
                  isRowPlaying ? "opacity-0" : "group-hover:opacity-0"
                }`}
              >
                VP
              </span>
            )}
            <span
              className={`absolute inset-0 bg-black/50 backdrop-blur-[1px] flex items-center justify-center transition-opacity ${
                isRowPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              <UiIcon name={isRowPlaying ? "stop" : "play"} className="w-3.5 h-3.5 text-white" />
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`font-semibold text-[13px] truncate min-w-0 transition-colors ${
                  isCurrent && showSynthDeck ? "text-blue-400" : "group-hover:text-blue-400"
                }`}
              >
                {item.filename}
              </span>
              {item.previewPath && (
                <span
                  title="Audio preview available"
                  className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                />
              )}
            </div>
            <div className="text-[10px] font-mono uppercase tracking-wider opacity-45 mt-0.5 truncate min-w-0">
              {item.packTitle} • {item.engine}
            </div>
          </div>
        </div>

        <div className="hidden md:flex items-center justify-between gap-[2px] h-7 flex-1 max-w-[185px] min-w-[72px] px-1">
          {bars.map((height, idx) => (
            <div
              key={idx}
              style={{ height: `${Math.max(16, height)}%` }}
              className={`flex-1 max-w-[2.5px] rounded-full transition-colors ${
                isRowPlaying
                  ? "bg-blue-400 animate-pulse"
                  : isCurrent && showSynthDeck
                  ? "bg-blue-500/85"
                  : "bg-zinc-700/90 group-hover:bg-zinc-500"
              }`}
            />
          ))}
        </div>

        <div className="hidden sm:flex items-center gap-4 text-[11px] font-mono uppercase tracking-wider opacity-55 shrink-0">
          <span className="w-10 text-right">{item.duration}</span>
          <span className="w-16 text-right">{item.category}</span>
        </div>

        <div className="hidden xl:flex items-center gap-1.5 w-32 justify-end shrink-0">
          {item.tags.slice(0, 2).map((t) => (
            <span
              key={t}
              className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider truncate bg-white/[0.04] text-zinc-400"
            >
              {t}
            </span>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0 md:w-36">
          {activeTab === "My Library" && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLegalModalDoc("license");
              }}
              title="View Commercial License"
              className="px-2 py-1.5 rounded-lg border text-[10px] font-mono uppercase shrink-0 border-white/10 text-zinc-400 hover:text-white transition-colors"
            >
              LIC
            </button>
          )}

          <button
            type="button"
            data-tour={options?.tourFirstRow ? "first-preset-download" : undefined}
            onClick={(e) => {
              e.stopPropagation();
              void handleUnlockAsset(item);
            }}
            className={`px-2.5 py-1.5 text-[11px] shrink-0 md:flex-1 md:min-w-0 md:py-1.5 md:px-2.5 md:text-[11px] rounded-lg font-bold tracking-wide uppercase inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
              isOwned
                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                : "bg-blue-600 hover:bg-blue-500 text-white shadow-xs"
            }`}
          >
            <UiIcon name="download" className="w-3 h-3" />
            <span>
              {isOwned
                ? "DOWNLOAD"
                : `${item.credits} ${item.credits === 1 ? "CREDIT" : "CREDITS"}`}
            </span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`min-h-screen flex overflow-x-hidden transition-colors duration-200 ${
        !showSynthDeck ? "pb-12" : isPianoRollVisible ? "pb-[430px]" : "pb-44 md:pb-48"
      } ${
        isSubscriberHome
          ? "bg-gradient-to-b from-[#09090b] via-[#0d1220] to-[#09090b]"
          : "bg-[#09090b]"
      } text-zinc-100`}
    >
      <audio
        ref={mobileAudioRef}
        playsInline
        preload="metadata"
        aria-hidden="true"
        onPlay={() => {
          if (activeAssetRef.current) {
            updateMediaSessionMetadata(activeAssetRef.current);
          }
          setMediaSessionPlaybackState("playing");
        }}
        onPlaying={() => {
          isSwitchingMobileAudioRef.current = false;
          setIsPlayingPreview(true);
          if (activeAssetRef.current) {
            updateMediaSessionMetadata(activeAssetRef.current);
          }
          setMediaSessionPlaybackState("playing");
        }}
        onEnded={() => {
          isSwitchingMobileAudioRef.current = false;
          setIsPlayingPreview(false);
          setMediaSessionPlaybackState("paused");
        }}
        onPause={() => {
          if (isSwitchingMobileAudioRef.current) return;
          setIsPlayingPreview(false);
          setMediaSessionPlaybackState("paused");
        }}
      />

      <input
        ref={midiFileInputRef}
        type="file"
        accept=".mid,.midi,audio/midi,audio/x-midi"
        onChange={handleImportMidiFile}
        className="hidden"
      />

      {!isHomeTopNav && (
        <aside className="hidden md:flex flex-col justify-between w-56 shrink-0 sticky top-0 h-screen border-r px-3.5 py-5 select-none bg-[#09090b] border-white/[0.06]">
          <div className="space-y-6">
            <div
              onClick={() => {
                setSelectedPack(null);
                setHomeDeckVisible(false);
                setPianoRollOpen(false);
                setActiveTab("Home");
              }}
              className="px-1.5 cursor-pointer group"
            >
              <img
                src="/logo-wide.png"
                alt="Virtual Presets"
                className="w-full max-w-[175px] h-auto rounded-lg object-contain transition-opacity group-hover:opacity-90"
              />
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.label;
                return (
                  <button
                    key={item.label}
                    onClick={() => {
                      setSelectedPack(null);
                      if (item.label === "Home") {
                        setHomeDeckVisible(false);
                        setPianoRollOpen(false);
                      }
                      if (item.label === "Presets") {
                        setPresetSort("popular");
                      }
                      setActiveTab(item.label);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                      active
                        ? "bg-white/[0.08] text-white font-semibold shadow-xs"
                        : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <UiIcon name={item.icon} className="w-3.5 h-3.5 opacity-75" />
                      <span>{item.label}</span>
                    </span>
                    {item.label === "My Library" && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                          active ? "bg-blue-600 text-white" : "bg-white/[0.06] text-zinc-400"
                        }`}
                      >
                        {ownedIds.length}
                      </span>
                    )}
                  </button>
                );
              })}
              {!user && (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentModalNotice(null);
                    setPaymentModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                >
                  <span className="flex items-center gap-2.5">
                    <UiIcon name="check" className="w-3.5 h-3.5 opacity-75" />
                    <span>Pricing</span>
                  </span>
                </button>
              )}
            </nav>

            <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
              <div className="px-3 text-[10px] font-semibold uppercase tracking-widest opacity-40">
                Synth Engines
              </div>
              {(["All", "Analog Lab", "Serum", "Vital"] as SynthEngine[]).map((eng) => {
                const isSelected = selectedEngine === eng && activeTab === "Presets";
                return (
                  <button
                    key={eng}
                    onClick={() => {
                      setSelectedPack(null);
                      setActiveTab("Presets");
                      setSelectedEngine(eng);
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between ${
                      isSelected
                        ? "text-blue-400 font-semibold bg-blue-500/10"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    <span>{eng === "All" ? "All Engines" : eng}</span>
                    {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      )}

      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs md:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Mobile Navigation Sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col justify-between w-60 max-w-[82vw] border-r px-3.5 py-5 select-none shadow-2xl transition-transform duration-200 ease-out md:hidden ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } bg-[#09090b] border-white/[0.08]`}
      >
        <div className="space-y-6 overflow-y-auto pr-0.5">
          <div className="flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedPack(null);
                setHomeDeckVisible(false);
                setPianoRollOpen(false);
                setActiveTab("Home");
                setMobileMenuOpen(false);
              }}
              className="text-left group min-w-0"
            >
              <img
                src="/logo-wide.png"
                alt="Virtual Presets"
                className="w-full max-w-[155px] h-auto rounded-lg object-contain transition-opacity group-hover:opacity-90"
              />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-xs text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <UiIcon name="close" className="w-3.5 h-3.5" />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.label;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setSelectedPack(null);
                    if (item.label === "Home") {
                      setHomeDeckVisible(false);
                      setPianoRollOpen(false);
                    }
                    if (item.label === "Presets") {
                      setPresetSort("popular");
                    }
                    setActiveTab(item.label);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                    active
                      ? "bg-white/[0.08] text-white font-semibold shadow-xs"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <UiIcon name={item.icon} className="w-3.5 h-3.5 opacity-75" />
                    <span>{item.label}</span>
                  </span>
                  {item.label === "My Library" && (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                        active ? "bg-blue-600 text-white" : "bg-white/[0.06] text-zinc-400"
                      }`}
                    >
                      {ownedIds.length}
                    </span>
                  )}
                </button>
              );
            })}
            {!isMemberNav && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  const pricingEl = document.getElementById("pricing");
                  if (activeTab === "Home" && pricingEl) {
                    pricingEl.scrollIntoView({ behavior: "smooth", block: "start" });
                  } else {
                    setPaymentModalNotice(null);
                    setPaymentModalOpen(true);
                  }
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2.5">
                  <UiIcon name="check" className="w-3.5 h-3.5 opacity-75" />
                  <span>Pricing</span>
                </span>
              </button>
            )}
          </nav>

          <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
            <div className="px-3 text-[10px] font-semibold uppercase tracking-widest opacity-40">
              Synth Engines
            </div>
            {(["All", "Analog Lab", "Serum", "Vital"] as SynthEngine[]).map((eng) => {
              const isSelected = selectedEngine === eng && activeTab === "Presets";
              return (
                <button
                  key={eng}
                  type="button"
                  onClick={() => {
                    setSelectedPack(null);
                    setActiveTab("Presets");
                    setSelectedEngine(eng);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between ${
                    isSelected
                      ? "text-blue-400 font-semibold bg-blue-500/10"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  <span>{eng === "All" ? "All Engines" : eng}</span>
                  {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className={`sticky top-0 z-20 ${
            isHomeTopNav
              ? "bg-gradient-to-b from-[#09090b] via-[#09090b]/90 to-transparent backdrop-blur-md"
              : "backdrop-blur-xl border-b bg-[#09090b]/90 border-white/[0.06]"
          }`}
        >
          <div
            className={`${
              isHomeTopNav ? "max-w-[1520px] px-5 sm:px-9 h-20" : "max-w-7xl px-3 sm:px-7 h-16"
            } mx-auto flex items-center justify-between gap-2 sm:gap-4`}
          >
            <div className="flex md:hidden items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label="Open navigation sidebar"
                aria-expanded={mobileMenuOpen}
                className="flex items-center gap-1.5 rounded-lg p-1 -ml-1 hover:bg-white/[0.06] active:scale-[0.98] transition-all shrink-0"
              >
                <img
                  src="/logo-square.png"
                  alt="Virtual Presets"
                  className="w-8 h-8 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
                />
                <span className="hidden md:inline-flex text-xs font-semibold text-zinc-200 pr-1">
                  {activeTab}
                </span>
              </button>

              {activeTab !== "Home" && (
                <button
                  onClick={() => setMobileSearchOpen((prev) => !prev)}
                  aria-label="Toggle Search"
                  className={`w-8 h-8 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                    mobileSearchOpen || searchQuery
                      ? "bg-blue-600/20 border-blue-500 text-blue-300"
                      : "bg-white/[0.05] border-white/10 text-zinc-300"
                  }`}
                >
                  <UiIcon name="search" className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isHomeTopNav && (
              <div className="hidden md:flex items-center gap-7 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPack(null);
                    setHomeDeckVisible(false);
                    setPianoRollOpen(false);
                    setActiveTab("Home");
                  }}
                  className="shrink-0 group inline-flex items-center pr-1"
                >
                  <img
                    src="/logo-wide.png"
                    alt="Virtual Presets"
                    className="h-14 sm:h-16 w-auto shrink-0 object-contain transition-opacity group-hover:opacity-90"
                  />
                </button>

                <nav className="flex items-center gap-2">
                  {navItems.map((item) => {
                    const active = activeTab === item.label;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setSelectedPack(null);
                          if (item.label === "Home") {
                            setHomeDeckVisible(false);
                            setPianoRollOpen(false);
                          }
                          if (item.label === "Presets") {
                            setPresetSort("popular");
                          }
                          setActiveTab(item.label);
                        }}
                        className={`px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                          active
                            ? "text-white font-semibold bg-white/[0.08]"
                            : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                        }`}
                      >
                        <span>{item.label}</span>
                        {item.label === "My Library" && (
                          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded-md bg-white/[0.07] text-zinc-300">
                            {ownedIds.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {!isMemberNav && (
                    <a
                      href="#pricing"
                      onClick={(e) => {
                        e.preventDefault();
                        const pricingEl = document.getElementById("pricing");
                        if (pricingEl) {
                          pricingEl.scrollIntoView({ behavior: "smooth", block: "start" });
                        } else {
                          setPaymentModalNotice(null);
                          setPaymentModalOpen(true);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                    >
                      <span>Pricing</span>
                    </a>
                  )}
                </nav>
              </div>
            )}

            {activeTab !== "Home" && (
              <div className="relative hidden md:block flex-1 max-w-md">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45">
                  <UiIcon name="search" className="w-3.5 h-3.5" />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Virtual Presets..."
                  className="w-full pl-9 pr-4 py-2 rounded-full text-xs outline-none transition-all border bg-white/[0.04] border-white/[0.06] text-zinc-100 placeholder:text-zinc-500 focus:bg-white/[0.07] focus:border-blue-500/60"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100"
                  >
                    <UiIcon name="close" className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 ml-auto">
              {canUseSynthFolders && (
                <button
                  type="button"
                  data-tour="link-folders"
                  onClick={() => {
                    setFsSupported(isFileSystemAccessSupported());
                    setSynthFolderError(null);
                    setSynthFoldersModalOpen(true);
                  }}
                  title={
                    fsSupported
                      ? "Link local synth folders for automatic preset saving"
                      : "Direct synth folder syncing browser compatibility info"
                  }
                  className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-medium inline-flex items-center gap-1.5 border whitespace-nowrap transition-all ${
                    !fsSupported
                      ? "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200 hover:border-white/20"
                      : linkedSynthCount > 0
                      ? "bg-blue-600/10 border-blue-500/35 text-cyan-300 hover:border-cyan-400/60 hover:bg-blue-600/15"
                      : "bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:text-white hover:border-blue-500/60"
                  }`}
                >
                  <UiIcon
                    name="folder"
                    className={`w-3.5 h-3.5 ${fsSupported ? "text-cyan-400" : "text-zinc-400"}`}
                  />
                  <span className="hidden sm:inline">Link Folders</span>
                  {fsSupported && linkedSynthCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-mono font-bold leading-none">
                      {linkedSynthCount}
                    </span>
                  )}
                  {!fsSupported && (
                    <span
                      aria-hidden="true"
                      className="w-3.5 h-3.5 rounded-full border border-zinc-500/70 text-[9px] font-mono font-bold inline-flex items-center justify-center leading-none text-zinc-400"
                    >
                      i
                    </span>
                  )}
                </button>
              )}

              {user ? (
                <>
                  <button
                    data-tour="credits-balance"
                    onClick={() => {
                      setPaymentModalNotice(null);
                      setPaymentModalOpen(true);
                    }}
                    title={isSubscribed ? "Membership & Credit Top-Up" : "Join Virtual Presets Membership"}
                    className="px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 border bg-white/[0.04] border-white/[0.08] text-zinc-200 hover:border-blue-500/60 whitespace-nowrap transition-all"
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isLowCredits
                          ? "bg-amber-400 animate-pulse"
                          : isSubscribed
                          ? "bg-emerald-400"
                          : "bg-blue-500 animate-pulse"
                      }`}
                    />
                    <span className="font-mono tracking-tight">{credits} CR</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                      {isSubscribed ? "PRO" : "+"}
                    </span>
                  </button>

                  <button
                    onClick={() => setAccountOpen(true)}
                    className="flex items-center gap-2 p-1 pr-2.5 rounded-full border text-xs font-medium bg-white/[0.04] border-white/[0.08] hover:border-blue-500/60 whitespace-nowrap transition-colors"
                  >
                    {renderUserAvatar("sm")}
                    <span className="hidden sm:inline max-w-[110px] truncate opacity-85">
                      {user.email}
                    </span>
                  </button>
                </>
              ) : isMemberNav ? (
                <div className="h-8 w-24 rounded-full bg-white/[0.05] animate-pulse" />
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("signin");
                      setAuthError(null);
                      setAuthNotice(null);
                      setAuthModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/20 text-zinc-200 hover:text-white text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 transition-all"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToPricingSection(true)}
                    className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold tracking-wide whitespace-nowrap shrink-0 transition-colors shadow-sm shadow-blue-600/25"
                  >
                    Get started
                  </button>
                </>
              )}
            </div>
          </div>

          {activeTab !== "Home" && mobileSearchOpen && (
            <div className="md:hidden px-3 pb-2.5">
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-45">
                  <UiIcon name="search" className="w-3.5 h-3.5" />
                </span>
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search presets or packs..."
                  className="w-full pl-9 pr-8 py-2 rounded-full text-xs outline-none border bg-white/[0.06] border-white/10 text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500"
                />
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setMobileSearchOpen(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <UiIcon name="close" className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </header>

        {showSynthPromoBanner && (
          <div className="relative z-10 border-b border-white/[0.07] bg-gradient-to-r from-[#09090b] via-blue-950/25 to-[#09090b]">
            <div
              className={`${
                isHomeTopNav ? "max-w-[1520px] px-5 sm:px-9" : "max-w-7xl px-4 sm:px-7"
              } mx-auto py-2 flex items-center justify-between gap-3`}
            >
              <div className="flex items-center gap-2.5 min-w-0 text-xs">
                <span className="w-6 h-6 rounded-lg bg-blue-600/15 border border-cyan-500/30 text-cyan-300 flex items-center justify-center shrink-0">
                  <UiIcon name="folder" className="w-3.5 h-3.5" />
                </span>
                <span className="text-zinc-200 truncate">
                  Download presets straight into your synth folder
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSynthFolderError(null);
                    setSynthFoldersModalOpen(true);
                  }}
                  className="px-3 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/45 text-cyan-300 hover:text-white text-[11px] font-semibold whitespace-nowrap transition-colors"
                >
                  Link Synth Folders
                </button>
                <button
                  type="button"
                  onClick={handleDismissSynthBanner}
                  aria-label="Dismiss Synth Folders banner"
                  className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06] transition-colors"
                >
                  <UiIcon name="close" className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        <main
          className={`${
            isHomeTopNav ? "max-w-[1520px] px-5 sm:px-9" : "max-w-7xl px-4 sm:px-7"
          } w-full mx-auto py-6 space-y-10`}
        >
          {checkoutBanner && (
            <div
              className={`rounded-xl border px-4 py-3 flex items-center justify-between text-xs font-medium ${
                checkoutBanner.type === "success"
                  ? "bg-emerald-950/40 border-emerald-500/30 text-emerald-300"
                  : "bg-zinc-900 border-white/10 text-zinc-300"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {checkoutBanner.type === "success" && (
                  <UiIcon name="check" className="w-3.5 h-3.5" />
                )}
                <span>
                  {checkoutBanner.type === "success"
                    ? checkoutBanner.isTopup
                      ? "50 top-up credits added to your wallet!"
                      : "Membership active! Your credits have been added to your wallet."
                    : "Checkout canceled — no charges were made."}
                </span>
              </span>
              <button onClick={() => setCheckoutBanner(null)} className="opacity-70 hover:opacity-100">
                <UiIcon name="close" className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isLowCredits && !lowBalanceDismissed && (
            <div className="rounded-2xl border border-cyan-500/35 bg-gradient-to-r from-blue-950/45 via-[#0d1220] to-[#0d111b] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                <span className="text-zinc-200">
                  Running low on credits (<strong className="text-white">{credits} CR</strong> left).
                  Top up anytime at your member rate:
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleTopupCredits()}
                  disabled={topupLoading}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold transition-colors shadow-xs"
                >
                  {topupLoading ? "Redirecting..." : "+50 Credits • $7.99"}
                </button>
                <button
                  type="button"
                  onClick={() => setLowBalanceDismissed(true)}
                  aria-label="Dismiss low credit notice"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <UiIcon name="close" className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {activeTab === "Home" && isMemberHomeRoute && !user && (
            <div className="min-h-[60vh] flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-2 border-blue-500/30 border-t-blue-500 animate-spin" />
            </div>
          )}

          {activeTab === "Home" && user && !isLandingRoute && (
            <div className="relative space-y-12">
              <div className="pointer-events-none fixed inset-x-0 top-0 h-[620px] bg-gradient-to-b from-[#09090b] via-blue-600/18 to-transparent blur-2xl -z-0" />

              {/* Borderless Centered Subscriber Search Hero */}
              <section className="relative z-20 px-4 py-14 sm:px-10 sm:py-20 lg:py-24 min-h-[380px] sm:min-h-[430px] flex items-center justify-center">
                <div className="relative z-10 w-full max-w-5xl mx-auto text-center space-y-7">
                  <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-white leading-[1.06] sm:whitespace-nowrap">
                    Find your sound.{" "}
                    <span className="bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
                      Start creating.
                    </span>
                  </h1>

                  {/* Large Pill Search Bar with Live Autocomplete + Similar Sounds */}
                  <form
                    ref={homeSearchBoxRef}
                    onSubmit={(e) => {
                      e.preventDefault();
                      setHomeSearchFocused(false);
                      setSelectedPack(null);
                      setActiveTab("Presets");
                    }}
                    className="relative max-w-2xl mx-auto text-left"
                  >
                    <span className="absolute left-6 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none z-10">
                      <UiIcon name="search" className="w-4 h-4 sm:w-5 sm:h-5" />
                    </span>
                    <input
                      type="text"
                      value={searchQuery}
                      onFocus={() => setHomeSearchFocused(true)}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        if (!homeSearchFocused) setHomeSearchFocused(true);
                      }}
                      placeholder='Search "soft keys", "Serum bass", or any pack...'
                      className={`w-full pl-14 ${
                        searchQuery ? "pr-40" : "pr-32"
                      } py-4 sm:py-5 rounded-full text-sm sm:text-base outline-none border bg-[#12151e]/95 border-white/[0.12] text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 shadow-2xl transition-all`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Clear search"
                        className="absolute right-28 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <UiIcon name="close" className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="submit"
                      className="absolute right-2 top-1/2 -translate-y-1/2 px-6 py-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-sm shadow-blue-600/30 transition-colors"
                    >
                      Search
                    </button>

                    {homeSearchFocused && searchQuery.trim().length > 0 && (
                      <div className="absolute left-0 right-0 mt-2 z-40 rounded-2xl border border-white/[0.12] bg-[#11131a]/95 backdrop-blur-xl shadow-2xl overflow-hidden max-h-[70vh] overflow-y-auto">
                        {homeLiveSearch.matchingPacks.length === 0 &&
                        homeLiveSearch.matchingAssets.length === 0 &&
                        homeLiveSearch.similarAssets.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-zinc-400">
                            No presets or packs matched &ldquo;{searchQuery.trim()}&rdquo;. Try
                            searching by synth (<span className="text-zinc-200">Serum</span>,{" "}
                            <span className="text-zinc-200">Analog Lab</span>) or type (
                            <span className="text-zinc-200">keys</span>,{" "}
                            <span className="text-zinc-200">bass</span>,{" "}
                            <span className="text-zinc-200">lead</span>).
                          </div>
                        ) : (
                          <div className="divide-y divide-white/[0.06]">
                            {homeLiveSearch.matchingPacks.length > 0 && (
                              <div className="p-2">
                                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                                  Sound Packs
                                </div>
                                {homeLiveSearch.matchingPacks.map((pack) => {
                                  const coverUrl = getPublicStorageUrl(pack.coverImage);
                                  const packHref = getPackPath(pack);
                                  return (
                                    <a
                                      key={pack.id}
                                      href={packHref}
                                      onClick={(e) => {
                                        if (
                                          e.metaKey ||
                                          e.ctrlKey ||
                                          e.shiftKey ||
                                          e.altKey ||
                                          e.button !== 0
                                        ) {
                                          return;
                                        }
                                        e.preventDefault();
                                        setHomeSearchFocused(false);
                                        setSearchQuery("");
                                        setSelectedPack(pack);
                                        setActiveTab("Presets");
                                      }}
                                      className="w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                          className={`relative w-8 h-8 rounded-lg bg-gradient-to-br ${pack.coverGradient} overflow-hidden flex items-center justify-center text-[10px] font-extrabold text-white shrink-0`}
                                        >
                                          {coverUrl ? (
                                            <Image
                                              src={coverUrl}
                                              alt={pack.title}
                                              fill
                                              sizes="32px"
                                              quality={75}
                                              className="object-cover"
                                            />
                                          ) : (
                                            "VP"
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-white truncate">
                                            {pack.title}
                                          </div>
                                          <div className="text-[10px] font-mono uppercase text-zinc-400">
                                            Pack • {pack.genre}
                                          </div>
                                        </div>
                                      </div>
                                      <UiIcon
                                        name="arrow-right"
                                        className="w-3.5 h-3.5 text-cyan-400 shrink-0"
                                      />
                                    </a>
                                  );
                                })}
                              </div>
                            )}

                            {homeLiveSearch.matchingAssets.length > 0 && (
                              <div className="p-2">
                                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                                  Top Matches
                                </div>
                                {homeLiveSearch.matchingAssets.map((item) => {
                                  const isRowPlaying =
                                    activeAsset?.id === item.id && isPlayingPreview;
                                  const isOwned = ownedIds.includes(item.id);
                                  const coverUrl = getPublicStorageUrl(item.coverImage);
                                  return (
                                    <div
                                      key={item.id}
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => {
                                        void handleTogglePlay(item);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                          e.preventDefault();
                                          void handleTogglePlay(item);
                                        }
                                      }}
                                      className="w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                          className={`relative w-8 h-8 rounded-lg bg-gradient-to-br ${item.coverGradient} overflow-hidden flex items-center justify-center text-[10px] font-extrabold text-white shrink-0`}
                                        >
                                          {coverUrl && (
                                            <Image
                                              src={coverUrl}
                                              alt={item.packTitle}
                                              fill
                                              sizes="32px"
                                              quality={75}
                                              className="object-cover"
                                            />
                                          )}
                                          <span className="relative z-10 w-5 h-5 rounded-full bg-black/55 flex items-center justify-center">
                                            <UiIcon
                                              name={isRowPlaying ? "stop" : "play"}
                                              className="w-2.5 h-2.5 text-white"
                                            />
                                          </span>
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold text-white truncate">
                                            {item.filename}
                                          </div>
                                          <div className="text-[10px] font-mono uppercase text-zinc-400 truncate">
                                            {item.packTitle} • {item.engine} • {item.category}
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleUnlockAsset(item);
                                        }}
                                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wide uppercase inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                                          isOwned
                                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                                            : "bg-blue-600 hover:bg-blue-500 text-white shadow-xs"
                                        }`}
                                      >
                                        <UiIcon name="download" className="w-3 h-3" />
                                        <span>
                                          {isOwned
                                            ? "DOWNLOAD"
                                            : `${item.credits} ${item.credits === 1 ? "CREDIT" : "CREDITS"}`}
                                        </span>
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {homeLiveSearch.similarAssets.length > 0 && (
                              <div className="p-2">
                                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                                  Similar Presets
                                </div>
                                {homeLiveSearch.similarAssets.map((item) => {
                                  const isRowPlaying =
                                    activeAsset?.id === item.id && isPlayingPreview;
                                  const isOwned = ownedIds.includes(item.id);
                                  const coverUrl = getPublicStorageUrl(item.coverImage);
                                  return (
                                    <div
                                      key={item.id}
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => {
                                        void handleTogglePlay(item);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                          e.preventDefault();
                                          void handleTogglePlay(item);
                                        }
                                      }}
                                      className="w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div
                                          className={`relative w-8 h-8 rounded-lg bg-gradient-to-br ${item.coverGradient} overflow-hidden flex items-center justify-center text-[10px] font-extrabold text-white shrink-0`}
                                        >
                                          {coverUrl && (
                                            <Image
                                              src={coverUrl}
                                              alt={item.packTitle}
                                              fill
                                              sizes="32px"
                                              quality={75}
                                              className="object-cover"
                                            />
                                          )}
                                          <span className="relative z-10 w-5 h-5 rounded-full bg-black/55 flex items-center justify-center">
                                            <UiIcon
                                              name={isRowPlaying ? "stop" : "play"}
                                              className="w-2.5 h-2.5 text-white"
                                            />
                                          </span>
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold text-zinc-200 truncate">
                                            {item.filename}
                                          </div>
                                          <div className="text-[10px] font-mono uppercase text-zinc-500 truncate">
                                            {item.packTitle} • {item.engine} • {item.category}
                                          </div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleUnlockAsset(item);
                                        }}
                                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wide uppercase inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                                          isOwned
                                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                                            : "bg-blue-600 hover:bg-blue-500 text-white shadow-xs"
                                        }`}
                                      >
                                        <UiIcon name="download" className="w-3 h-3" />
                                        <span>
                                          {isOwned
                                            ? "DOWNLOAD"
                                            : `${item.credits} ${item.credits === 1 ? "CREDIT" : "CREDITS"}`}
                                        </span>
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {(homeLiveSearch.totalMatches > 0 ||
                              homeLiveSearch.similarAssets.length > 0) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setHomeSearchFocused(false);
                                  setSelectedPack(null);
                                  setSelectedEngine("All");
                                  setSelectedType("All");
                                  setSelectedTag(null);
                                  setActiveTab("Presets");
                                }}
                                className="w-full px-4 py-2.5 bg-blue-600/15 hover:bg-blue-600/25 text-xs font-bold text-cyan-300 flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <span>See all similar presets</span>
                                <UiIcon name="arrow-right" className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </form>

                  {/* Rounded Quick-Filter Pills */}
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                    {homeDiscoveryPills.map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => {
                          setSelectedPack(null);
                          if (pill.action === "engine") {
                            setSelectedEngine(pill.value as SynthEngine);
                            setSelectedType("All");
                          } else {
                            setSelectedEngine("All");
                            setSelectedType(pill.value);
                          }
                          setActiveTab("Presets");
                        }}
                        className="px-4 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] hover:bg-blue-600/15 hover:border-blue-500/50 text-xs font-medium text-zinc-300 hover:text-white transition-all"
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Three-Step Workflow Cards */}
              <section
                aria-label="How Virtual Presets Works"
                className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch"
              >
                {[
                  {
                    icon: "search" as const,
                    title: "Browse Presets",
                    desc: "Search for individual presets, browse by packs, or filter by synth/preset type to easily find the kind of sound you’re looking for.",
                  },
                  {
                    icon: "piano" as const,
                    title: "Audition Sounds",
                    desc: "Listen to previews on any device—or open Virtual Presets on desktop to play every preset live on your MIDI keyboard and interactive Piano Roll before you download.",
                  },
                  {
                    icon: "folder" as const,
                    title: "Connect Folders",
                    desc: "Download presets instantly into your synth’s User folders, making them instantly ready to use next time you open your DAW. No searching for folders or self-import needed.",
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="h-full p-5 sm:p-6 rounded-2xl bg-white/[0.035] hover:bg-white/[0.055] transition-colors flex items-start gap-4"
                  >
                    <div className="w-11 h-11 rounded-xl bg-blue-600/20 text-cyan-300 flex items-center justify-center shrink-0 mt-0.5">
                      <UiIcon name={card.icon} className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="text-base font-bold text-white">{card.title}</div>
                      <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                        {card.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </section>

              {/* Popular Packs Section */}
              {packs.length > 0 && (
                <section className="relative z-10 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-mono uppercase tracking-widest text-zinc-400">
                      Popular Packs
                    </h2>
                    <button
                      onClick={() => setActiveTab("Packs")}
                      className="text-xs font-medium text-blue-400 hover:underline inline-flex items-center gap-1"
                    >
                      <span>View all packs</span>
                      <UiIcon name="arrow-right" className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3.5">
                    {packs.slice(0, 6).map((pack) => renderPackCard(pack, ""))}
                  </div>
                </section>
              )}

              {/* Revolving Sound Designer Carousel Below Popular Packs */}
              <div className="relative z-10">{renderProducerCarousel(true)}</div>
            </div>
          )}

          {activeTab === "Home" && !user && !isMemberHomeRoute && (
            <div className="relative space-y-12 md:space-y-20">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[1200px] max-w-[100vw] h-[540px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(37,99,235,0.22)_0%,rgba(6,182,212,0.1)_42%,rgba(9,9,11,0)_75%)] blur-2xl -z-0"
              />

              <div className="relative z-10">
                {/* Section 1: Open Centered Hero */}
                <section className="w-full mx-auto text-center pt-2 sm:pt-6 pb-6 md:pt-16 md:pb-8 space-y-4 md:space-y-6">
                <h1 className="text-[44px] sm:text-5xl md:text-7xl lg:text-[80px] leading-[1.05] text-balance sm:text-wrap max-w-5xl mx-auto font-extrabold tracking-tight text-white">
                  <span className="sm:whitespace-nowrap">Stop Paying For Sounds</span>{" "}
                  <br className="hidden sm:block" />
                  <span className="sm:whitespace-nowrap bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">
                    You Don’t Use...
                  </span>
                </h1>

                <p className="text-[13.5px] sm:text-lg md:text-xl leading-relaxed text-zinc-400 max-w-[330px] sm:max-w-xl md:max-w-4xl mx-auto mt-4 md:mt-0">
                  Only download the sounds you love.{" "}
                  <br className="hidden md:block" />
                  Play{" "}
                  <span className="text-zinc-100 font-medium">
                    Analog Lab, Serum 2, and Vital presets
                  </span>{" "}
                  before you spend a single credit.
                </p>

                <div className="flex flex-col items-center justify-center gap-2.5 pt-1 md:pt-2">
                  <button
                    type="button"
                    disabled={checkoutLoading}
                    onClick={() => void handleStartSubscription("trial")}
                    className="w-full max-w-[280px] py-3.5 px-6 md:w-auto md:max-w-none md:px-12 md:py-4 lg:px-14 lg:min-w-[280px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-base md:text-lg font-extrabold inline-flex items-center justify-center gap-2.5 shadow-xl shadow-blue-600/35 transition-all"
                  >
                    <span>
                      {checkoutLoading && selectedPlan === "trial"
                        ? "Redirecting..."
                        : "Try it for $1"}
                    </span>
                    <UiIcon name="arrow-right" className="w-4 h-4 md:w-5 md:h-5" />
                  </button>
                  <p className="text-sm md:text-[15px] font-medium text-zinc-300 px-4 md:px-0">
                    7-day trial + {CHECKOUT_PLAN_META.trial.initialCredits} starter credits (5
                    presets), then $9.99/mo. Cancel in 1 click.
                  </p>
                </div>
              </section>

                {/* Section 2: Interactive Most Popular Presets Directly Under Hero */}
                <section className="w-full space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 md:gap-3 px-1 pb-2">
                  <h2 className="text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-white leading-snug">
                    <span className="block md:inline bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">
                      Try It Right Now
                    </span>
                    <span className="hidden md:inline text-zinc-500 font-semibold mx-2">-</span>
                    <span className="block mt-1 md:inline md:mt-0 text-xs sm:text-sm md:text-base font-medium text-zinc-200 leading-relaxed">
                      Select a preset, connect your MIDI controller, type on your keyboard or build
                      a melody in the piano roll to hear how it sounds!
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setPresetSort("popular");
                      setActiveTab("Presets");
                    }}
                    className="text-xs sm:text-sm font-semibold text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1.5 shrink-0 self-start sm:self-end transition-colors"
                  >
                    <span>Explore full catalog</span>
                    <UiIcon name="arrow-right" className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {loadingCatalog ? (
                    <div className="py-8 text-center text-xs opacity-50">Loading catalog...</div>
                  ) : (
                    popularHomeAssets.map((item, idx) =>
                      renderAssetRow(item, { priority: idx < 5 })
                    )
                  )}
                </div>
              </section>
              </div>

              {/* Section 3: Studio Demo Video Preview + Stacked Steps Side-by-Side on Desktop */}
              <section className="relative z-10 w-full grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
                <div className="lg:col-span-9 rounded-2xl border border-white/[0.1] bg-[#0a0c12] overflow-hidden shadow-[0_0_70px_-20px_rgba(37,99,235,0.35)] flex flex-col">
                  {DEMO_VIDEO_URL ? (
                    <video
                      src={DEMO_VIDEO_URL}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full aspect-video object-cover bg-black"
                    />
                  ) : (
                    <div className="relative aspect-video lg:aspect-auto lg:min-h-[460px] flex-1 w-full bg-gradient-to-br from-[#13192b] via-[#0d111c] to-[#08090d] p-4 md:p-8 flex flex-col justify-between gap-3 md:gap-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 md:px-3 py-1 rounded-md bg-blue-600/20 border border-blue-500/35 text-blue-300 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider font-bold whitespace-nowrap">
                          35s Studio Demo
                        </span>
                        <span className="text-[10px] sm:text-xs font-mono text-zinc-400 whitespace-nowrap">
                          Analog Lab • Serum • Vital
                        </span>
                      </div>

                      {!demoPreviewActive ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDemoPreviewActive(true);
                            if (popularHomeAssets[0]) {
                              void handleTogglePlay(popularHomeAssets[0]);
                            }
                          }}
                          className="group my-auto mx-auto flex flex-col items-center gap-2.5 md:gap-3.5 text-center px-2"
                        >
                          <div className="w-14 h-14 md:w-20 md:h-20 rounded-full bg-blue-600 group-hover:bg-blue-500 group-hover:scale-105 text-white flex items-center justify-center shadow-xl shadow-blue-600/40 transition-all">
                            <UiIcon name="play" className="w-5 h-5 md:w-7 md:h-7 ml-0.5" />
                          </div>
                          <div>
                            <div className="text-base font-bold text-white leading-snug">
                              See &amp; Hear Virtual Presets in Action
                            </div>
                            <div className="text-xs text-zinc-400 mt-0.5 md:mt-1">
                              Tap to preview live sound + MIDI workflow
                            </div>
                          </div>
                        </button>
                      ) : (
                        <div className="my-auto max-w-lg mx-auto space-y-3 text-left bg-white/[0.03] border border-white/10 rounded-xl p-4 sm:p-5">
                          <div className="text-xs font-mono text-emerald-400 font-bold">
                            ● Playing Live Catalog Preview
                          </div>
                          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                            1. Tap any preset above to hear instant audio demos.
                            <br />
                            2. Open on desktop to play every preset via USB MIDI or our built-in
                            Piano Roll before spending a single credit.
                          </p>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPack(null);
                                setActiveTab("Presets");
                                setPianoRollOpen(true);
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <UiIcon name="piano" className="w-3.5 h-3.5" />
                              <span>Try Piano Roll</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDemoPreviewActive(false)}
                              className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-zinc-400 hover:text-white"
                            >
                              Reset
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 text-[11px] md:text-xs font-mono text-zinc-400 border-t border-white/[0.07] pt-2.5 md:pt-3">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap min-w-0">
                          <UiIcon name="monitor" className="w-3.5 h-3.5 shrink-0" />
                          <span className="md:hidden">MIDI + Piano Roll (Desktop)</span>
                          <span className="hidden md:inline">Full MIDI + Piano Roll on Desktop</span>
                        </span>
                        <span className="text-blue-400 whitespace-nowrap shrink-0">
                          2 Credits / Preset
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3-Step How It Works Column (Right of Video on Desktop, Stacked on Mobile) */}
                <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-1 gap-3 md:gap-4 h-full">
                  {[
                    {
                      step: "01",
                      title: "Browse Presets",
                      desc: "Search for individual presets, browse by packs, or filter by synth/preset type to easily find the kind of sound you’re looking for.",
                    },
                    {
                      step: "02",
                      title: "Audition Sounds",
                      desc: "Listen to previews on any device—or open Virtual Presets on desktop to play every preset live on your MIDI keyboard and interactive Piano Roll before you download.",
                    },
                    {
                      step: "03",
                      title: "Connect Folders",
                      desc: "Download presets instantly into your synth’s User folders, making them instantly ready to use next time you open your DAW. No searching for folders or self-import needed.",
                    },
                  ].map((card) => (
                    <div
                      key={card.step}
                      className="h-full flex flex-col justify-center rounded-2xl p-4 md:p-5 space-y-1.5 bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.06] transition-colors"
                    >
                      <span className="self-start inline-block px-2 py-0.5 rounded bg-blue-500/15 text-blue-400 font-mono text-[11px] font-bold">
                        STEP {card.step}
                      </span>
                      <h3 className="font-bold text-sm sm:text-base text-white">{card.title}</h3>
                      <p className="text-xs leading-relaxed text-zinc-400">{card.desc}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 4: Open Pricing / Buy Boxes Section */}
              <section id="pricing" className="relative z-10 w-full space-y-8 scroll-mt-24">
                <div className="max-w-2xl mx-auto text-center space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                      Pick Your Plan
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-400">
                      Thousands of presets from industry leaders. Cancel or switch anytime.
                    </p>
                  </div>

                  {/* Monthly / Yearly Toggle */}
                  <div className="inline-flex items-center p-1 rounded-xl border border-white/10 bg-[#0d0f14]">
                    <button
                      type="button"
                      onClick={() => setBillingInterval("monthly")}
                      className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                        billingInterval === "monthly"
                          ? "bg-white/[0.1] text-white shadow-xs"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingInterval("yearly")}
                      className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all ${
                        billingInterval === "yearly"
                          ? "bg-white/[0.1] text-white shadow-xs"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <span>Yearly</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                        2 months free
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                  {/* Beginner Plan Card */}
                  {(() => {
                    const beginnerPlan: CheckoutPlan =
                      billingInterval === "yearly" ? "beginner_yearly" : "beginner_monthly";
                    return (
                      <div className="h-full rounded-2xl border border-white/10 bg-[#0d0f14] p-5 md:p-7 flex flex-col justify-between space-y-4 md:space-y-6">
                        <div className="space-y-2.5 md:space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                              Beginner
                            </span>
                            <span className="px-2.5 py-0.5 rounded-md bg-white/[0.06] text-zinc-300 text-[10px] font-mono font-bold uppercase">
                              60 Credits / Mo
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-3xl font-extrabold text-white">
                              {billingInterval === "yearly" ? "$99.90" : "$9.99"}
                            </span>
                            <span className="text-sm font-medium opacity-60">
                              {billingInterval === "yearly" ? "/year" : "/month"}
                            </span>
                            {billingInterval === "yearly" && (
                              <span className="text-xs font-semibold text-emerald-400">
                                (~$8.33/mo • 2 months free)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            <strong className="text-white">60 credits every month</strong> (30
                            presets) to build your go-to sound palette across every synth.
                          </p>
                          <ul className="space-y-1.5 md:space-y-2 text-xs sm:text-sm md:text-xs text-zinc-300 pt-2.5 md:pt-3 border-t border-white/10">
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>60 credits/month (30 presets)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Live MIDI keyboard, Piano Roll &amp; Link Folders included</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Unused credits roll over while active</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>100% royalty-free commercial release license</span>
                            </li>
                          </ul>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleStartSubscription(beginnerPlan)}
                          disabled={checkoutLoading}
                          className="w-full py-3 rounded-xl border border-blue-500/50 bg-blue-600/15 hover:bg-blue-600 hover:text-white disabled:opacity-50 text-blue-300 text-sm font-bold transition-colors"
                        >
                          {checkoutLoading && selectedPlan === beginnerPlan
                            ? "Redirecting..."
                            : billingInterval === "yearly"
                            ? "Get Beginner • $99.90/yr"
                            : "Get Beginner • $9.99/mo"}
                        </button>
                      </div>
                    );
                  })()}

                  {/* Pro Plan Card */}
                  {(() => {
                    const proPlan: CheckoutPlan =
                      billingInterval === "yearly" ? "pro_yearly" : "pro_monthly";
                    return (
                      <div className="relative h-full rounded-2xl border-2 border-blue-500 bg-gradient-to-b from-blue-600/15 to-[#0d0f14] p-5 pt-6 md:p-7 flex flex-col justify-between space-y-4 md:space-y-6 shadow-xl shadow-blue-600/10">
                        <span className="absolute -top-3 left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-5 px-3 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap">
                          Most Popular • 2× Credits
                        </span>

                        <div className="space-y-2.5 md:space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
                              Pro
                            </span>
                            <span className="px-2.5 py-0.5 rounded-md bg-blue-500/20 text-cyan-300 text-[10px] font-mono font-bold uppercase">
                              120 Credits / Mo
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-3xl font-extrabold text-white">
                              {billingInterval === "yearly" ? "$149.90" : "$14.99"}
                            </span>
                            <span className="text-sm font-medium opacity-60">
                              {billingInterval === "yearly" ? "/year" : "/month"}
                            </span>
                            {billingInterval === "yearly" && (
                              <span className="text-xs font-semibold text-emerald-400">
                                (~$12.49/mo • 2 months free)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-300 leading-relaxed">
                            <strong className="text-white">120 credits every month</strong> (60
                            presets) for daily producers who want double the monthly downloads.
                          </p>
                          <ul className="space-y-1.5 md:space-y-2 text-xs sm:text-sm md:text-xs text-zinc-200 pt-2.5 md:pt-3 border-t border-white/10">
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>120 credits/month (60 presets) — double Beginner credits</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Live MIDI keyboard, Piano Roll &amp; Link Folders included</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Unused credits roll over while active</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>100% royalty-free commercial release license</span>
                            </li>
                          </ul>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleStartSubscription(proPlan)}
                          disabled={checkoutLoading}
                          className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-blue-600/30 transition-colors"
                        >
                          {checkoutLoading && selectedPlan === proPlan
                            ? "Redirecting..."
                            : billingInterval === "yearly"
                            ? "Get Pro • $149.90/yr"
                            : "Get Pro • $14.99/mo"}
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* $1 7-Day Trial CTA (hidden if logged-in user already used trial) */}
                {!(user && hasUsedTrial) && (
                  <div
                    className={`rounded-2xl border bg-gradient-to-r from-cyan-500/10 via-[#0d111a] to-blue-600/10 p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all duration-300 ${
                      trialCardHighlighted
                        ? "border-cyan-400 ring-2 ring-cyan-400/50 shadow-[0_0_40px_-8px_rgba(34,211,238,0.45)]"
                        : "border-cyan-500/30"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono uppercase tracking-wider font-bold">
                        $1 7-Day Trial • Instant Access
                      </div>
                      <h3 className="text-lg font-extrabold text-white">
                        Try Virtual Presets for 7 Days for just $1
                      </h3>
                      <p className="text-xs text-zinc-300 leading-relaxed max-w-2xl">
                        Get <strong className="text-white">10 credits immediately</strong> (5
                        presets) with full MIDI, Piano Roll, and Synth Folder access. Auto-converts
                        to Beginner Monthly ($9.99/mo, 60 credits/mo) after 7 days—cancel anytime in
                        1 click.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleStartSubscription("trial")}
                      disabled={checkoutLoading}
                      className="px-6 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 text-sm font-extrabold whitespace-nowrap shrink-0 shadow-lg shadow-cyan-500/20 transition-colors inline-flex items-center justify-center gap-2"
                    >
                      <span>
                        {checkoutLoading && selectedPlan === "trial"
                          ? "Redirecting..."
                          : "Start $1 7-day trial"}
                      </span>
                      <UiIcon name="arrow-right" className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-mono text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                    <span>100% Royalty-Free</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Unused Credits Roll Over</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Cancel Anytime</span>
                  </span>
                </div>
              </section>

              {/* Section 5: Borderless Producer Social Proof Carousel */}
              <div className="relative z-10">{renderProducerCarousel(true)}</div>

              {/* Section 6: Compact 4-Question FAQ Accordion */}
              <section
                aria-label="Frequently Asked Questions"
                className="relative z-10 w-full max-w-4xl mx-auto pb-4 md:pb-6 space-y-5 md:space-y-6"
              >
                <div className="text-center space-y-1.5">
                  <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                    Frequently Asked Questions
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-400">
                    Quick answers before you start your $1 trial.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {[
                    {
                      q: "What synths and DAWs do I need?",
                      a: "Our presets are built for Analog Lab, Serum 2, and Vital, and work in any DAW—including FL Studio, Ableton Live, Logic Pro, Pro Tools, and Studio One. You don't even need paid synths to get started: our Analog Lab presets work with the free version (Analog Lab Play), and Vital is 100% free to download.",
                    },
                    {
                      q: "Do I keep my presets if I cancel?",
                      a: "Yes. Every preset you unlock and download is yours to keep forever, even if you cancel your membership.",
                    },
                    {
                      q: "How does the $1 7-day trial work?",
                      a: "Try Virtual Presets for 7 days for $1 with 10 starter credits (5 presets) included. If you love it, your membership continues automatically—or cancel anytime in 1 click from your account settings.",
                    },
                    {
                      q: "Are these 100% royalty-free for commercial releases?",
                      a: "Yes. Every preset you download is 100% royalty-free for beats, syncs, commercial releases, and major placements.",
                    },
                  ].map((item, idx) => {
                    const isOpen = openFaqIndex === idx;
                    return (
                      <div
                        key={item.q}
                        className={`rounded-2xl border transition-colors ${
                          isOpen
                            ? "border-blue-500/35 bg-white/[0.04]"
                            : "border-white/[0.08] bg-white/[0.02] hover:border-white/15"
                        }`}
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                          className="w-full px-4 py-3.5 md:px-5 md:py-4 flex items-center justify-between gap-4 text-left"
                        >
                          <span className="text-sm md:text-[15px] font-bold text-white">
                            {item.q}
                          </span>
                          <UiIcon
                            name="chevron-down"
                            className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ${
                              isOpen ? "rotate-180 text-cyan-300" : ""
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="px-4 pb-3.5 md:px-5 md:pb-4 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                            {item.a}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {activeTab !== "Home" && activeTab !== "Packs" && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <ThemeDropdown
                    label="Synth"
                    value={selectedEngine}
                    options={[
                      { value: "All", label: "All Engines" },
                      { value: "Analog Lab", label: "Analog Lab" },
                      { value: "Serum", label: "Serum" },
                      { value: "Vital", label: "Vital" },
                    ]}
                    onChange={(val) => setSelectedEngine(val as SynthEngine)}
                  />

                  <ThemeDropdown
                    label="Type"
                    value={selectedType}
                    options={typeOptions}
                    onChange={(val) => setSelectedType(val)}
                  />

                  {activeTab === "Presets" && (
                    <ThemeDropdown
                      label="Sort"
                      value={presetSort}
                      options={[
                        { value: "popular", label: "Popular" },
                        { value: "newest", label: "Newest" },
                        { value: "for_you", label: "For You" },
                      ]}
                      onChange={(val) => setPresetSort(val as PresetSortMode)}
                    />
                  )}

                  {(selectedEngine !== "All" ||
                    selectedType !== "All" ||
                    selectedTag ||
                    selectedPack) && (
                    <button
                      onClick={() => {
                        setSelectedEngine("All");
                        setSelectedType("All");
                        setSelectedTag(null);
                        setSelectedPack(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-blue-400 hover:bg-blue-500/10 transition-colors"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {activeTab !== "Home" && activeTab !== "Packs" && activeTab !== "My Library" && !selectedPack && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-mono uppercase tracking-widest opacity-45">
                  Featured Sound Packs
                </h2>
                <button
                  onClick={() => setActiveTab("Packs")}
                  className="text-[11px] font-medium text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>View all packs</span>
                  <UiIcon name="arrow-right" className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {packs.slice(0, 6).map((pack) => renderPackCard(pack, ""))}
              </div>
            </section>
          )}

          {activeTab !== "Home" && selectedPack && (
            <section className="rounded-2xl border p-4 flex items-center justify-between gap-4 bg-white/[0.03] border-white/[0.08]">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`relative w-14 h-14 rounded-xl overflow-hidden bg-gradient-to-br ${selectedPack.coverGradient} flex items-center justify-center text-white shadow-lg shrink-0 font-extrabold text-xs`}
                >
                  {selectedPack.coverImage && getPublicStorageUrl(selectedPack.coverImage) ? (
                    <Image
                      src={getPublicStorageUrl(selectedPack.coverImage)!}
                      alt={selectedPack.title}
                      fill
                      sizes="64px"
                      quality={80}
                      className="object-cover"
                    />
                  ) : (
                    "VP"
                  )}
                </div>
                <h1 className="text-base font-bold tracking-tight truncate">{selectedPack.title}</h1>
              </div>
              <button
                onClick={() => setSelectedPack(null)}
                className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 border-white/10 bg-white/[0.04] hover:bg-white/[0.08]"
              >
                <UiIcon name="close" className="w-3 h-3" />
                <span>Clear Pack</span>
              </button>
            </section>
          )}

          {activeTab === "Packs" && !selectedPack && (
            <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {packs.map((pack) => renderPackCard(pack, ""))}
            </section>
          )}

          {activeTab !== "Home" && !(activeTab === "Packs" && !selectedPack) && (
            <section className="space-y-1">
              {searchResultPartition.hasActiveSearch &&
              (searchResultPartition.directAssets.length > 0 ||
                searchResultPartition.similarAssets.length > 0) ? (
                <>
                  {searchResultPartition.directAssets.length > 0 && (
                    <>
                      <div className="px-3 pb-1 text-[11px] font-mono uppercase tracking-widest opacity-45">
                        Matching Presets ({searchResultPartition.directAssets.length})
                      </div>
                      {searchResultPartition.directAssets.map((item, idx) =>
                        renderAssetRow(item, { tourFirstRow: idx === 0 })
                      )}
                    </>
                  )}

                  {searchResultPartition.similarAssets.length > 0 && (
                    <div
                      className={
                        searchResultPartition.directAssets.length > 0
                          ? "pt-5 space-y-1"
                          : "space-y-1"
                      }
                    >
                      <div className="px-3 pb-1.5 text-[11px] font-mono uppercase tracking-widest text-cyan-400/80">
                        Similar Presets ({searchResultPartition.similarAssets.length})
                      </div>
                      {searchResultPartition.similarAssets.map((item, idx) =>
                        renderAssetRow(item, {
                          tourFirstRow:
                            searchResultPartition.directAssets.length === 0 && idx === 0,
                        })
                      )}
                    </div>
                  )}
                </>
              ) : (
                filteredAssets.map((item, idx) =>
                  renderAssetRow(item, { tourFirstRow: idx === 0 })
                )
              )}

              {!loadingCatalog && filteredAssets.length === 0 && (
                <div className="py-16 text-center text-sm opacity-50">
                  {activeTab === "My Library" && !user
                    ? "Sign in to view your saved presets."
                    : "No presets match your current filters."}
                </div>
              )}
            </section>
          )}

          {/* Clean Legal & Support Footer */}
          <div className="relative z-10 pt-8 pb-12 md:pb-0 border-t border-white/[0.07] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-zinc-500">
            <div>© {new Date().getFullYear()} Virtual Presets. All rights reserved.</div>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link href="/license" className="hover:text-zinc-200 transition-colors">
                Royalty-Free License
              </Link>
              <Link href="/terms" className="hover:text-zinc-200 transition-colors">
                Terms of Service
              </Link>
              <Link href="/privacy" className="hover:text-zinc-200 transition-colors">
                Privacy Policy
              </Link>
              <Link href="/refunds" className="hover:text-zinc-200 transition-colors">
                Refund Policy
              </Link>
              <a
                href="mailto:hello@virtualpresets.com"
                className="hover:text-zinc-200 transition-colors"
              >
                hello@virtualpresets.com
              </a>
            </div>
          </div>
        </main>
      </div>

      {showSynthDeck && activeAsset && (
        <footer className="fixed bottom-0 inset-x-0 z-30 border-t border-white/[0.08] bg-[#09090b] md:bg-[#09090b]/95 md:backdrop-blur-2xl shadow-[0_-12px_40px_rgba(0,0,0,0.75)]">
          <div className="md:hidden px-3.5 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`relative w-8 h-8 rounded-lg overflow-hidden bg-gradient-to-br ${activeAsset.coverGradient} flex items-center justify-center text-white text-[10px] font-extrabold shrink-0`}
                >
                  {activeAsset.coverImage && getPublicStorageUrl(activeAsset.coverImage) ? (
                    <Image
                      src={getPublicStorageUrl(activeAsset.coverImage)!}
                      alt={activeAsset.packTitle}
                      fill
                      sizes="48px"
                      quality={75}
                      className="object-cover"
                    />
                  ) : (
                    "VP"
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-blue-400 font-semibold truncate">
                    {activeAsset.engine}
                  </div>
                  <div className="text-xs font-bold text-white truncate">{activeAsset.filename}</div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => handleTogglePlay(activeAsset)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <UiIcon name={isPlayingPreview ? "stop" : "play"} className="w-3 h-3" />
                  <span>{isPlayingPreview ? "Stop" : "Play"}</span>
                </button>
                <button
                  onClick={() => {
                    stopAllAudio();
                    setPianoRollOpen(false);
                    setHomeDeckVisible(false);
                  }}
                  title="Close Player"
                  className="px-2.5 py-1.5 rounded-lg border border-white/10 text-xs font-medium text-zinc-400 hover:text-white"
                >
                  <UiIcon name="close" className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-white/[0.08] bg-[#09090b]">
              <div className="flex items-center gap-2 opacity-60 pointer-events-none">
                {renderOctaveControls()}
                {renderPianoStrip(false, "min-w-0", false, true)}
              </div>
              <div className="absolute inset-0 bg-[#09090b]/45 flex items-center justify-center px-3 text-center">
                <p className="text-[11px] font-medium text-zinc-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] leading-snug">
                  Connect your MIDI, play keyboard keys or use our Built In Piano Roll to preview
                  presets on Desktop!
                </p>
              </div>
            </div>
          </div>

          <div className="hidden md:block">
            {isPianoRollVisible && (
              <LogicPianoRoll
                rollNotes={rollNotes}
                setRollNotes={setRollNotes}
                rollBpm={rollBpm}
                setRollBpm={setRollBpm}
                isPresetMidiLocked={isPresetMidiLocked}
                bpmDisclaimer={bpmDisclaimer}
                onAttemptLockedBpm={() =>
                  setBpmDisclaimer(
                    "Preset Preview will sound best at this BPM. If you’d like to change it, click “Unlock BPM”"
                  )
                }
                onUnlockBpm={() => {
                  setIsPresetMidiLocked(false);
                  setBpmDisclaimer(null);
                }}
                isRollPlaying={isRollPlaying}
                onTogglePlay={() => void togglePianoRollPlayback()}
                currentStep={currentStep}
                onSeekStep={(step) => {
                  playheadStepRef.current = step;
                  setCurrentStep(step);
                }}
                activeNotes={activeNotes}
                onTriggerNote={(noteName, dur, vel) => {
                  stopPreviewAudio();
                  void triggerTimedNote(noteName, dur, vel);
                }}
                importedMidiName={importedMidiName}
                onImportMidiBuffer={handleImportMidiBuffer}
                onClickImportButton={() => midiFileInputRef.current?.click()}
                onUserEditedNotes={() => {}}
                onClearNotes={() => {
                  stopAllAudio();
                  setRollNotes([]);
                  setImportedMidiName(null);
                  setBpmDisclaimer(null);
                }}
                onClose={() => {
                  stopAllAudio();
                  setPianoRollOpen(false);
                }}
              />
            )}

            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5">
              <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
                <div className="flex items-center justify-between w-full lg:w-auto gap-3.5 min-w-[280px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`relative w-10 h-10 rounded-lg overflow-hidden bg-gradient-to-br ${activeAsset.coverGradient} flex items-center justify-center text-white text-[10px] font-extrabold shrink-0`}
                    >
                      {activeAsset.coverImage && getPublicStorageUrl(activeAsset.coverImage) ? (
                        <Image
                          src={getPublicStorageUrl(activeAsset.coverImage)!}
                          alt={activeAsset.packTitle}
                          fill
                          sizes="48px"
                          quality={75}
                          className="object-cover"
                        />
                      ) : (
                        "VP"
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-blue-400 font-semibold">
                          {activeAsset.engine}
                        </span>
                        <span
                          className={`text-[10px] font-mono ${
                            sampleError
                              ? "text-rose-400"
                              : isSpriteReady && isSampleReady
                              ? "text-emerald-400"
                              : "text-amber-400 animate-pulse"
                          }`}
                        >
                          {sampleError
                            ? `• ${sampleError}`
                            : isSpriteReady && isSampleReady
                            ? "• Ready"
                            : "• Loading..."}
                        </span>
                      </div>
                      <div className="text-xs font-bold truncate max-w-[185px] mt-0.5">
                        {activeAsset.filename}
                      </div>
                    </div>
                  </div>

                  <div
                    data-tour="piano-roll-controls"
                    className="flex items-center gap-2 shrink-0 flex-wrap justify-end"
                  >
                    <button
                      onClick={() => handleTogglePlay(activeAsset)}
                      className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <UiIcon name={isPlayingPreview ? "stop" : "play"} className="w-3 h-3" />
                      <span>{isPlayingPreview ? "Stop" : "Play"}</span>
                    </button>

                    <button
                      onClick={() => {
                        if (activeTab === "Home") {
                          setActiveTab("Presets");
                          setPianoRollOpen(true);
                          return;
                        }
                        if (pianoRollOpen) {
                          stopAllAudio();
                          setPianoRollOpen(false);
                        } else {
                          setPianoRollOpen(true);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                        isPianoRollVisible
                          ? "bg-blue-600 text-white border-blue-500 shadow-sm shadow-blue-600/30"
                          : "border-blue-500/40 bg-blue-600/15 text-blue-300 hover:bg-blue-600/25 hover:border-blue-400"
                      }`}
                    >
                      <UiIcon name="piano" className="w-3.5 h-3.5" />
                      <span>Piano Roll</span>
                    </button>

                    {midiSupported && midiDevices.length > 0 && (
                      <span
                        title={`Connected MIDI: ${midiDevices.join(", ")}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold max-w-[170px] truncate"
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span className="truncate">MIDI: {midiDevices[0]}</span>
                      </span>
                    )}

                    {midiSupported && midiAuthorized && midiDevices.length === 0 && (
                      <button
                        onClick={connectHardwareMidi}
                        title="MIDI permission active — plug in a USB MIDI keyboard to play"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400"
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span>MIDI Ready</span>
                      </button>
                    )}

                    {midiSupported && !midiAuthorized && (
                      <button
                        type="button"
                        onClick={connectHardwareMidi}
                        title="Connect a USB or Bluetooth MIDI keyboard to preview presets"
                        className="px-3.5 py-2 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors border-white/15 bg-white/[0.07] text-white hover:border-blue-400 hover:bg-white/[0.12]"
                      >
                        <UiIcon name="sliders" className="w-3.5 h-3.5" />
                        <span>Connect MIDI</span>
                      </button>
                    )}

                    {!midiSupported && (
                      <button
                        type="button"
                        onClick={() => void connectHardwareMidi()}
                        title="Hardware MIDI controller browser compatibility info"
                        className="px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200 hover:border-white/20 hover:bg-white/[0.06]"
                      >
                        <UiIcon name="midi" className="w-3.5 h-3.5 opacity-80" />
                        <span>Connect MIDI</span>
                        <span
                          aria-hidden="true"
                          className="w-3.5 h-3.5 rounded-full border border-zinc-500/70 text-[9px] font-mono font-bold inline-flex items-center justify-center leading-none text-zinc-400"
                        >
                          i
                        </span>
                      </button>
                    )}

                    {activeTab === "Home" && (
                      <button
                        onClick={() => {
                          stopAllAudio();
                          setPianoRollOpen(false);
                          setHomeDeckVisible(false);
                        }}
                        title="Close Synth Deck"
                        className="px-2.5 py-2 rounded-lg border border-white/10 text-xs font-medium text-zinc-400 hover:text-white"
                      >
                        <UiIcon name="close" className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => setDockMinimized(!dockMinimized)}
                      className="lg:hidden px-2.5 py-2 rounded-lg border border-white/10 text-xs font-medium text-zinc-300"
                    >
                      {dockMinimized ? "Show" : "Hide"}
                    </button>
                  </div>
                </div>

                {!dockMinimized && (
                  <div className="w-full lg:w-[490px] xl:w-[550px] overflow-x-auto select-none">
                    <div className="flex items-center gap-2 min-w-[400px] w-full">
                      {renderOctaveControls()}
                      {renderPianoStrip(true, "min-w-[340px]", true, false)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </footer>
      )}

      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border p-6 space-y-4 shadow-2xl bg-[#09090b] border-white/10 text-zinc-100">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">
                  {authMode === "signin" && "Sign In to Virtual Presets"}
                  {authMode === "forgot" && "Reset Your Password"}
                  {authMode === "reset" && "Set New Password"}
                  {authMode === "welcome_password" && "You're In! Set a Password"}
                </h3>
                <p className="text-xs opacity-60">
                  {authMode === "forgot"
                    ? "We'll email you a secure password reset link"
                    : authMode === "reset"
                    ? "Choose a new password for your studio account"
                    : authMode === "welcome_password"
                    ? "Your membership is active. Set a password so you can sign in anytime."
                    : "Access your credits & unlocked presets"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingPostAuthAction(null);
                  setAuthModalOpen(false);
                  setAuthMode("signin");
                }}
                className="px-2.5 py-1 rounded-lg hover:bg-white/10"
              >
                <UiIcon name="close" className="w-3.5 h-3.5" />
              </button>
            </div>

            {authMode === "signin" && (
              <>
                <button
                  type="button"
                  disabled={googleAuthLoading || authLoading}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full py-2.5 px-4 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.11] hover:border-white/25 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2.5 transition-all"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                    />
                  </svg>
                  <span>
                    {googleAuthLoading ? "Connecting to Google..." : "Continue with Google"}
                  </span>
                </button>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-1 border-t border-white/[0.08]" />
                  <span className="px-3 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    or
                  </span>
                  <div className="flex-1 border-t border-white/[0.08]" />
                </div>
              </>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode !== "reset" && authMode !== "welcome_password" && (
                <div>
                  <label className="text-xs font-semibold opacity-75 block mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@studio.com"
                    className="w-full px-3 py-2 rounded-xl border text-xs outline-none focus:border-blue-600 bg-zinc-950 border-white/10"
                  />
                </div>
              )}

              {authMode === "signin" && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold opacity-75">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("forgot");
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className="text-[11px] text-blue-400 hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 rounded-xl border text-xs outline-none focus:border-blue-600 bg-zinc-950 border-white/10"
                  />
                </div>
              )}

              {(authMode === "reset" || authMode === "welcome_password") && (
                <div>
                  <label className="text-xs font-semibold opacity-75 block mb-1">
                    New Password (min 6 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 rounded-xl border text-xs outline-none focus:border-blue-600 bg-zinc-950 border-white/10"
                  />
                </div>
              )}

              {authError && <p className="text-xs text-rose-400">{authError}</p>}
              {authNotice && <p className="text-xs text-emerald-400">{authNotice}</p>}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold transition-colors"
              >
                {authLoading
                  ? "Please wait..."
                  : authMode === "signin"
                  ? "Sign In"
                  : authMode === "forgot"
                  ? "Send Reset Link"
                  : "Save Password"}
              </button>

              {authMode === "welcome_password" && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalOpen(false);
                    setAuthMode("signin");
                  }}
                  className="w-full py-2 rounded-xl border border-white/10 text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  Skip for now — start browsing presets
                </button>
              )}
            </form>

            {authMode !== "reset" && authMode !== "welcome_password" && (
              <div className="text-center text-xs opacity-75 pt-1">
                {authMode === "signin" ? (
                  <>
                    New to Virtual Presets?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalOpen(false);
                        setPaymentModalOpen(true);
                      }}
                      className="text-blue-400 font-semibold hover:underline"
                    >
                      Start $1 7-day trial
                    </button>
                  </>
                ) : (
                  <>
                    Remembered your password?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("signin");
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className="text-blue-400 font-semibold hover:underline"
                    >
                      Back to sign in
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {trialUnlockAsset && !user && (
        <div
          onClick={() => {
            if (!checkoutLoading) setTrialUnlockAsset(null);
          }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#09090b] text-zinc-100 shadow-2xl overflow-hidden"
          >
            <div className="pointer-events-none absolute -top-24 -right-24 w-56 h-56 rounded-full bg-blue-600/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-48 h-48 rounded-full bg-cyan-500/12 blur-3xl" />

            <div className="relative z-10 p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono uppercase tracking-wider font-bold">
                    $1 7-Day Trial
                  </span>
                  <h3 className="text-lg font-extrabold tracking-tight text-white leading-snug">
                    Unlock this preset with your $1 7-Day Trial
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={checkoutLoading}
                  onClick={() => setTrialUnlockAsset(null)}
                  aria-label="Close trial unlock modal"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors"
                >
                  <UiIcon name="close" className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="px-3.5 py-3 rounded-xl border border-white/[0.08] bg-white/[0.03] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {trialUnlockAsset.filename}
                  </div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 truncate mt-0.5">
                    {trialUnlockAsset.packTitle} • {trialUnlockAsset.engine}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-blue-600/20 border border-blue-500/35 text-blue-300 text-[10px] font-mono font-bold shrink-0">
                  {trialUnlockAsset.credits} CREDITS
                </span>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                Get <strong className="text-white">{CHECKOUT_PLAN_META.trial.initialCredits} starter credits</strong>{" "}
                immediately (enough for 5 presets, including this one) with full MIDI, Piano Roll,
                and Link Folders access. Continues at $9.99/mo after 7 days—cancel in 1 click.
              </p>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={checkoutLoading}
                  onClick={() => void handleStartSubscription("trial")}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-extrabold shadow-lg shadow-blue-600/30 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>
                    {checkoutLoading && selectedPlan === "trial"
                      ? "Redirecting to Stripe..."
                      : "Start $1 trial"}
                  </span>
                  <UiIcon name="arrow-right" className="w-4 h-4" />
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    disabled={checkoutLoading}
                    onClick={() => {
                      setTrialUnlockAsset(null);
                      navigateToPricingSection(false);
                    }}
                    className="text-xs font-medium text-zinc-400 hover:text-cyan-300 hover:underline transition-colors"
                  >
                    View all plans
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {paymentModalOpen && (
        <div
          onClick={() => void handleClosePaymentModal()}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border p-6 space-y-5 shadow-2xl bg-[#09090b] border-white/10 text-zinc-100"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">
                  {isSubscribed ? "Instant Credit Top-Up" : "Join Virtual Presets"}
                </h3>
                <p className="text-xs opacity-60">
                  {isSubscribed
                    ? `Current balance: ${credits} credits • Member rate: $7.99 / 50 credits`
                    : "MIDI, Piano Roll & Synth Folders included on every plan • Cancel anytime"}
                </p>
              </div>
              <button
                type="button"
                disabled={checkoutLoading}
                onClick={() => void handleClosePaymentModal()}
                aria-label="Close membership modal"
                className="px-2.5 py-1 rounded-lg hover:bg-white/10 disabled:opacity-40"
              >
                <UiIcon name="close" className="w-3.5 h-3.5" />
              </button>
            </div>

            {paymentModalNotice && !isSubscribed && (
              <div className="px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200 leading-relaxed">
                {paymentModalNotice}
              </div>
            )}

            {isSubscribed ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-cyan-500/35 bg-gradient-to-br from-blue-600/15 to-cyan-600/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300 font-bold">
                      Member Exclusive Bundle
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold">
                      20% OFF MONTHLY RATE
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold text-white">
                    +50 Credits • <span className="text-cyan-300">$7.99</span>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Top up anytime mid-cycle for 25 more preset unlocks. Credits are added
                    instantly and roll over while your membership is active.
                  </p>
                </div>

                <button
                  onClick={() => void handleTopupCredits()}
                  disabled={topupLoading}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-blue-600/25 transition-colors"
                >
                  {topupLoading
                    ? "Redirecting to Stripe..."
                    : "Buy 50 credits • $7.99"}
                </button>
              </div>
            ) : (
              (() => {
                const modalBeginnerPlan: CheckoutPlan =
                  billingInterval === "yearly" ? "beginner_yearly" : "beginner_monthly";
                const modalProPlan: CheckoutPlan =
                  billingInterval === "yearly" ? "pro_yearly" : "pro_monthly";
                const activeModalPlan: CheckoutPlan =
                  selectedPlan === "beginner_monthly" || selectedPlan === "beginner_yearly"
                    ? modalBeginnerPlan
                    : modalProPlan;

                return (
                  <>
                    {/* Monthly / Yearly Toggle */}
                    <div className="flex justify-center">
                      <div className="inline-flex items-center p-1 rounded-xl border border-white/10 bg-zinc-950">
                        <button
                          type="button"
                          onClick={() => {
                            setBillingInterval("monthly");
                            setSelectedPlan(
                              selectedPlan.startsWith("beginner")
                                ? "beginner_monthly"
                                : "pro_monthly"
                            );
                          }}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            billingInterval === "monthly"
                              ? "bg-white/[0.1] text-white"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          Monthly
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBillingInterval("yearly");
                            setSelectedPlan(
                              selectedPlan.startsWith("beginner")
                                ? "beginner_yearly"
                                : "pro_yearly"
                            );
                          }}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                            billingInterval === "yearly"
                              ? "bg-white/[0.1] text-white"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <span>Yearly</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-mono font-bold uppercase">
                            2 months free
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedPlan(modalBeginnerPlan)}
                        className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                          activeModalPlan === modalBeginnerPlan
                            ? "border-blue-500 bg-blue-600/15 ring-1 ring-blue-500"
                            : "border-white/[0.08] bg-zinc-950/60 hover:border-white/20"
                        }`}
                      >
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Beginner
                          </div>
                          <div className="text-2xl font-extrabold mt-1">
                            {billingInterval === "yearly" ? "$99.90" : "$9.99"}
                            <span className="text-xs font-medium opacity-60">
                              {billingInterval === "yearly" ? "/yr" : "/mo"}
                            </span>
                          </div>
                          {billingInterval === "yearly" && (
                            <div className="text-[11px] text-emerald-400 font-medium">
                              ~$8.33/mo • 2 months free
                            </div>
                          )}
                        </div>
                        <div className="mt-3 pt-3 border-t border-white/10 space-y-0.5">
                          <div className="text-xs font-bold text-blue-400 uppercase">
                            60 CREDITS / MO
                          </div>
                          <div className="text-[11px] opacity-60">30 presets every month</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedPlan(modalProPlan)}
                        className={`relative p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                          activeModalPlan === modalProPlan
                            ? "border-blue-500 bg-blue-600/15 ring-1 ring-blue-500"
                            : "border-white/[0.08] bg-zinc-950/60 hover:border-white/20"
                        }`}
                      >
                        <span className="absolute -top-2.5 right-3 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider">
                          2× Credits
                        </span>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
                            Pro
                          </div>
                          <div className="text-2xl font-extrabold mt-1">
                            {billingInterval === "yearly" ? "$149.90" : "$14.99"}
                            <span className="text-xs font-medium opacity-60">
                              {billingInterval === "yearly" ? "/yr" : "/mo"}
                            </span>
                          </div>
                          {billingInterval === "yearly" && (
                            <div className="text-[11px] text-emerald-400 font-medium">
                              ~$12.49/mo • 2 months free
                            </div>
                          )}
                        </div>
                        <div className="mt-3 pt-3 border-t border-white/10 space-y-0.5">
                          <div className="text-xs font-bold text-cyan-300 uppercase">
                            120 CREDITS / MO
                          </div>
                          <div className="text-[11px] opacity-60">60 presets every month</div>
                        </div>
                      </button>
                    </div>

                    <ul className="space-y-1.5 text-xs opacity-75">
                      <li className="flex items-center gap-1.5">
                        <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                        <span>MIDI controller, Piano Roll &amp; Link Folders on all plans</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Unused credits roll over while your membership is active</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <UiIcon name="check" className="w-3.5 h-3.5 text-emerald-400" />
                        <span>100% royalty-free commercial release license</span>
                      </li>
                    </ul>

                    <button
                      type="button"
                      onClick={() => void handleStartSubscription(activeModalPlan)}
                      disabled={checkoutLoading}
                      className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-blue-600/25 transition-colors"
                    >
                      {checkoutLoading && selectedPlan === activeModalPlan
                        ? "Redirecting to Stripe..."
                        : activeModalPlan === "pro_yearly"
                        ? "Get Pro • $149.90/yr"
                        : activeModalPlan === "pro_monthly"
                        ? "Get Pro • $14.99/mo"
                        : activeModalPlan === "beginner_yearly"
                        ? "Get Beginner • $99.90/yr"
                        : "Get Beginner • $9.99/mo"}
                    </button>

                    {!(user && hasUsedTrial) && (
                      <div className="pt-3 border-t border-white/10 space-y-2.5">
                        <button
                          type="button"
                          onClick={() => void handleStartSubscription("trial")}
                          disabled={checkoutLoading}
                          className="w-full py-2.5 px-4 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-50 text-cyan-200 text-xs sm:text-sm font-bold transition-colors"
                        >
                          {checkoutLoading && selectedPlan === "trial"
                            ? "Redirecting to Stripe..."
                            : "Start $1 7-day trial (10 credits now)"}
                        </button>
                        <p className="text-[11px] text-center text-zinc-400 leading-relaxed">
                          $1 today for 10 credits (5 presets), then auto-converts to Beginner
                          Monthly ($9.99/mo, 60 credits/mo) after 7 days.
                        </p>
                      </div>
                    )}

                    {!user && (
                      <div className="text-center text-xs text-zinc-400">
                        Already have an account?{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setPendingPostAuthAction({
                              kind: "payment_modal",
                              plan: activeModalPlan,
                            });
                            setPaymentModalOpen(false);
                            setAuthMode("signin");
                            setAuthError(null);
                            setAuthNotice(null);
                            setAuthModalOpen(true);
                          }}
                          className="text-blue-400 font-semibold hover:underline"
                        >
                          Sign in with Google or email
                        </button>
                      </div>
                    )}
                  </>
                );
              })()
            )}
          </div>
        </div>
      )}

      {extrasUpsellAsset && (
        <div
          onClick={() => {
            if (!unlockingExtrasId) {
              closeExtrasUpsellModal();
            }
          }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="relative w-full max-w-md">
            {downloadToast && (
              <div
                role="status"
                aria-live="polite"
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={pauseDownloadToastTimer}
                onMouseLeave={resumeDownloadToastTimer}
                className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-[60] w-full max-w-[420px]"
              >
                <div
                  key={downloadToast.id}
                  className={`vp-toast-enter rounded-xl border bg-[#09090b]/95 backdrop-blur-xl px-4 py-3 shadow-[0_12px_36px_rgba(0,0,0,0.75)] flex items-start justify-between gap-3 ${
                    downloadToast.kind === "saved"
                      ? "border-emerald-500/45 shadow-[0_12px_36px_rgba(0,0,0,0.75),0_0_24px_rgba(16,185,129,0.16)]"
                      : "border-cyan-500/40 shadow-[0_12px_36px_rgba(0,0,0,0.75),0_0_24px_rgba(37,99,235,0.2)]"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        downloadToast.kind === "saved"
                          ? "bg-emerald-500/15 border border-emerald-500/35 text-emerald-300"
                          : "bg-blue-600/20 border border-cyan-500/35 text-cyan-300"
                      }`}
                    >
                      <UiIcon
                        name={downloadToast.kind === "saved" ? "check" : "folder"}
                        className="w-3.5 h-3.5"
                      />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-semibold text-white leading-snug break-words">
                        {downloadToast.message}
                      </div>
                      {downloadToast.kind === "reminder" && downloadToast.synth && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissDownloadToast();
                            setSynthFolderError(null);
                            setSynthFoldersModalOpen(true);
                          }}
                          className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1 text-left transition-colors cursor-pointer"
                        >
                          <span>Link {downloadToast.synth} folder to auto-save next time</span>
                          <UiIcon name="arrow-right" className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dismissDownloadToast();
                    }}
                    aria-label="Dismiss notification"
                    className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 shrink-0 transition-colors cursor-pointer"
                  >
                    <UiIcon name="close" className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full rounded-2xl border border-white/10 bg-[#09090b] text-zinc-100 shadow-2xl overflow-hidden"
            >
            <div className="pointer-events-none absolute -top-24 -right-24 w-60 h-60 rounded-full bg-blue-600/18 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-52 h-52 rounded-full bg-cyan-500/10 blur-3xl" />

            <div className="relative z-10 p-6 space-y-5">
              {extrasOwnedIds.includes(extrasUpsellAsset.id) ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono uppercase tracking-wider font-bold">
                        <UiIcon name="check" className="w-3 h-3" />
                        <span>Bundle Unlocked</span>
                      </span>
                      <h3 className="text-lg font-extrabold tracking-tight text-white">
                        MIDI + Audio Preview Ready
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={closeExtrasUpsellModal}
                      aria-label="Close modal"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <UiIcon name="close" className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void triggerExtraDownload(extrasUpsellAsset, "midi")}
                      className="py-3 px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-bold uppercase tracking-wide inline-flex items-center justify-center gap-2 transition-all"
                    >
                      <UiIcon name="download" className="w-3.5 h-3.5" />
                      <span>Download MIDI</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void triggerExtraDownload(extrasUpsellAsset, "audio")}
                      className="py-3 px-4 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/35 text-blue-200 text-xs font-bold uppercase tracking-wide inline-flex items-center justify-center gap-2 transition-all"
                    >
                      <UiIcon name="download" className="w-3.5 h-3.5" />
                      <span>Download Audio</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={closeExtrasUpsellModal}
                    className="w-full py-2.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 text-xs font-semibold transition-colors"
                  >
                    Done
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-extrabold tracking-tight text-white">
                      Add MIDI + Audio Preview?
                    </h3>
                    <button
                      type="button"
                      disabled={unlockingExtrasId === extrasUpsellAsset.id}
                      onClick={closeExtrasUpsellModal}
                      aria-label="Close modal"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors shrink-0"
                    >
                      <UiIcon name="close" className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="rounded-xl border border-blue-500/30 bg-gradient-to-br from-blue-600/12 via-[#0e1118] to-[#09090b] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        MIDI + Audio Preview Bundle
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-600/20 border border-blue-500/40 text-cyan-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                        1 Credit
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 text-xs">
                        <span className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 flex items-center justify-center shrink-0">
                          <UiIcon name="midi" className="w-3.5 h-3.5" />
                        </span>
                        <div className="font-semibold text-zinc-100">MIDI File (.mid)</div>
                      </div>

                      <div className="flex items-center gap-2.5 text-xs">
                        <span className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 flex items-center justify-center shrink-0">
                          <UiIcon name="audio" className="w-3.5 h-3.5" />
                        </span>
                        <div className="font-semibold text-zinc-100">Audio Preview Stem</div>
                      </div>
                    </div>
                  </div>

                  {extrasError && (
                    <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                      {extrasError}
                    </div>
                  )}

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={unlockingExtrasId === extrasUpsellAsset.id}
                      onClick={() => void handleUnlockExtras(extrasUpsellAsset)}
                      className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-blue-600/25 transition-all inline-flex items-center justify-center gap-2"
                    >
                      <UiIcon name="download" className="w-4 h-4" />
                      <span>
                        {unlockingExtrasId === extrasUpsellAsset.id
                          ? "Unlocking..."
                          : "Unlock for 1 Credit"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={unlockingExtrasId === extrasUpsellAsset.id}
                      onClick={closeExtrasUpsellModal}
                      className="w-full py-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] disabled:opacity-40 text-zinc-400 hover:text-zinc-100 text-xs font-semibold transition-colors"
                    >
                      No thanks
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {midiUnsupportedModalOpen && (
        <div
          onClick={() => setMidiUnsupportedModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#09090b] text-zinc-100 p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 text-cyan-300 flex items-center justify-center shrink-0">
                  <UiIcon name="midi" className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-white">Hardware MIDI Keyboard</h3>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Browser Compatibility
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMidiUnsupportedModalOpen(false)}
                aria-label="Close MIDI compatibility modal"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <UiIcon name="close" className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-sm text-zinc-300 leading-relaxed">
              Hardware MIDI controllers aren&apos;t natively supported in Safari. Switch to Chrome,
              Edge, or Firefox to plug in your MIDI keyboard—or use your computer keyboard and the
              Piano Roll right here.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMidiUnsupportedModalOpen(false);
                  if (activeTab === "Home") {
                    setSelectedPack(null);
                    setActiveTab("Presets");
                  }
                  setPianoRollOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <UiIcon name="piano" className="w-3.5 h-3.5" />
                <span>Open Piano Roll</span>
              </button>
              <button
                type="button"
                onClick={() => setMidiUnsupportedModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 text-xs font-semibold transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {synthFoldersModalOpen && (
        <div
          onClick={() => {
            if (!linkingSynth) {
              setSynthFoldersModalOpen(false);
              setSynthFolderError(null);
            }
          }}
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#09090b] text-zinc-100 shadow-2xl overflow-hidden"
          >
            <div className="pointer-events-none absolute -top-24 -right-24 w-56 h-56 rounded-full bg-blue-600/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-48 h-48 rounded-full bg-cyan-500/10 blur-3xl" />

            <div className="relative z-10 p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-400 font-semibold">
                    <UiIcon name="folder" className="w-3 h-3" />
                    <span>Auto-Save Downloads</span>
                  </div>
                  <h3 className="text-lg font-extrabold tracking-tight text-white">
                    Synth Folders
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Link each synth&apos;s preset folder to auto-save downloads into{" "}
                    <span className="font-mono text-zinc-300">Virtual Presets / [Pack]</span>.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!!linkingSynth}
                  onClick={() => {
                    setSynthFoldersModalOpen(false);
                    setSynthFolderError(null);
                  }}
                  aria-label="Close Synth Folders modal"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors"
                >
                  <UiIcon name="close" className="w-3.5 h-3.5" />
                </button>
              </div>

              {!fsSupported ? (
                <>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    Direct synth folder syncing requires Chrome or Edge on desktop. In this browser,
                    presets will download to your normal Downloads folder—or switch to Chrome/Edge
                    to drop them straight into your synths.
                  </p>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSynthFoldersModalOpen(false);
                        setSynthFolderError(null);
                      }}
                      className="px-4 py-2.5 rounded-xl border border-white/10 bg-white/[0.06] hover:bg-white/[0.1] text-zinc-100 text-xs font-semibold transition-colors"
                    >
                      Got it
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="px-3 py-2 rounded-xl border border-blue-500/20 bg-blue-950/20 text-[11px] text-zinc-300 leading-relaxed">
                    {desktopOs === "windows" ? (
                      <>
                        <span className="font-semibold text-cyan-300">Tip:</span> Click{" "}
                        <span className="text-white font-medium">Copy Path</span>, click{" "}
                        <span className="text-white font-medium">Link Folder</span>, then paste into
                        the top folder address bar and press{" "}
                        <span className="font-mono text-white">Enter</span>.
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-cyan-300">Tip:</span> Click{" "}
                        <span className="text-white font-medium">Copy Path</span>, click{" "}
                        <span className="text-white font-medium">Link Folder</span>, then press{" "}
                        <span className="font-mono text-white">⌘ + Shift + G</span> and paste to
                        jump straight there.
                      </>
                    )}
                  </div>

                  <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-0.5">
                    {catalogSynths.map((synth) => {
                      const linked = linkedSynthFolders[synth];
                      const isBusy = linkingSynth === synth;
                      const defaultPath = getDefaultSynthPresetPath(synth, desktopOs);
                      const isCopied = copiedPathSynth === synth;
                      return (
                        <div
                          key={synth}
                          className="p-3 rounded-xl border border-white/[0.08] bg-white/[0.025] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{synth}</div>
                              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] truncate">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    linked ? "bg-emerald-400" : "bg-zinc-600"
                                  }`}
                                />
                                <span
                                  className={
                                    linked
                                      ? "font-mono text-emerald-300 truncate"
                                      : "text-zinc-500 truncate"
                                  }
                                  title={linked ? linked.folderName : "Not linked"}
                                >
                                  {linked ? linked.folderName : "Not linked"}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!linked && defaultPath && (
                                <button
                                  type="button"
                                  disabled={!!linkingSynth}
                                  onClick={() => void handleCopySynthPath(synth, defaultPath)}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors disabled:opacity-50 ${
                                    isCopied
                                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                      : "border-white/12 bg-white/[0.04] hover:bg-white/[0.09] hover:border-cyan-400/45 text-zinc-200"
                                  }`}
                                >
                                  <UiIcon
                                    name={isCopied ? "check" : "copy"}
                                    className="w-3 h-3"
                                  />
                                  <span>{isCopied ? "Copied!" : "Copy Path"}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={!!linkingSynth}
                                onClick={() => void handleLinkSynthFolder(synth)}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
                                  linked
                                    ? "border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-zinc-200"
                                    : "bg-blue-600 hover:bg-blue-500 text-white shadow-xs"
                                }`}
                              >
                                {isBusy ? "Selecting..." : linked ? "Change" : "Link Folder"}
                              </button>

                              {linked && (
                                <button
                                  type="button"
                                  disabled={!!linkingSynth}
                                  onClick={() => void handleUnlinkSynthFolder(synth)}
                                  className="px-2.5 py-1.5 rounded-lg border border-white/10 text-[11px] font-medium text-zinc-400 hover:text-rose-300 hover:border-rose-500/40 disabled:opacity-50 transition-colors"
                                >
                                  Unlink
                                </button>
                              )}
                            </div>
                          </div>

                          {!linked && defaultPath && (
                            <div
                              title={defaultPath}
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/[0.06] font-mono text-[10px] text-zinc-400 truncate select-all"
                            >
                              {defaultPath}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-[11px] text-zinc-400 leading-relaxed px-0.5">
                    Your browser will ask to &apos;edit files&apos; in this folder—this only lets
                    Virtual Presets save downloaded presets straight into your synth.
                  </p>

                  {synthFolderError && (
                    <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                      {synthFolderError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!!linkingSynth}
                    onClick={() => {
                      setSynthFoldersModalOpen(false);
                      setSynthFolderError(null);
                    }}
                    className="w-full py-2.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-40 text-zinc-200 text-xs font-semibold transition-colors"
                  >
                    Done
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {downloadToast && !extrasUpsellAsset && (
        <div
          role="status"
          aria-live="polite"
          onMouseEnter={pauseDownloadToastTimer}
          onMouseLeave={resumeDownloadToastTimer}
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[60] w-[calc(100vw-2rem)] max-w-[420px]"
        >
          <div
            key={downloadToast.id}
            className={`vp-toast-enter rounded-xl border bg-[#09090b]/95 backdrop-blur-xl px-4 py-3 shadow-[0_12px_36px_rgba(0,0,0,0.75)] flex items-start justify-between gap-3 ${
              downloadToast.kind === "saved"
                ? "border-emerald-500/45 shadow-[0_12px_36px_rgba(0,0,0,0.75),0_0_24px_rgba(16,185,129,0.16)]"
                : "border-cyan-500/40 shadow-[0_12px_36px_rgba(0,0,0,0.75),0_0_24px_rgba(37,99,235,0.2)]"
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                  downloadToast.kind === "saved"
                    ? "bg-emerald-500/15 border border-emerald-500/35 text-emerald-300"
                    : "bg-blue-600/20 border border-cyan-500/35 text-cyan-300"
                }`}
              >
                <UiIcon
                  name={downloadToast.kind === "saved" ? "check" : "folder"}
                  className="w-3.5 h-3.5"
                />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold text-white leading-snug break-words">
                  {downloadToast.message}
                </div>
                {downloadToast.kind === "reminder" && downloadToast.synth && (
                  <button
                    type="button"
                    onClick={() => {
                      dismissDownloadToast();
                      setSynthFolderError(null);
                      setSynthFoldersModalOpen(true);
                    }}
                    className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300 hover:underline inline-flex items-center gap-1 text-left transition-colors cursor-pointer"
                  >
                    <span>Link {downloadToast.synth} folder to auto-save next time</span>
                    <UiIcon name="arrow-right" className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={dismissDownloadToast}
              aria-label="Dismiss notification"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 shrink-0 transition-colors cursor-pointer"
            >
              <UiIcon name="close" className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {legalModalDoc && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border p-6 space-y-4 shadow-2xl bg-[#111216] border-white/10 text-zinc-100 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold">
                {legalModalDoc === "license" && "Royalty-Free Commercial License"}
                {legalModalDoc === "terms" && "Terms of Service"}
                {legalModalDoc === "privacy" && "Privacy Policy"}
                {legalModalDoc === "refund" && "Refund Policy"}
              </h3>
              <button
                onClick={() => setLegalModalDoc(null)}
                className="px-2.5 py-1 rounded-lg hover:bg-white/10"
              >
                <UiIcon name="close" className="w-3.5 h-3.5" />
              </button>
            </div>

            {legalModalDoc === "license" && (
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <p>
                  Every preset unlocked on Virtual Presets includes a worldwide, perpetual,
                  non-exclusive, 100% royalty-free commercial license.
                </p>
                <p>
                  <strong className="text-white">Permitted Uses:</strong> You may use downloaded
                  presets in unlimited commercial and non-commercial music releases, beats, film/TV
                  sync placements, video games, and live performances without owing royalties.
                </p>
                <p>
                  <strong className="text-white">Restrictions:</strong> You may not resell, share,
                  redistribute, or repackage individual preset files (.labx, .SerumPreset, .fxp,
                  .vital) as part of another sound pack or sample library.
                </p>
              </div>
            )}

            {legalModalDoc === "terms" && (
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <p>
                  Virtual Presets memberships are billed recurringly (monthly or annually) via
                  Stripe. Credits are added to your account upon payment and roll over as long as
                  your subscription remains active.
                </p>
                <p>
                  You may cancel or change your plan at any time via the Stripe Billing Portal in
                  your account drawer. Once a preset has been unlocked with credits and made
                  available for download, credit redemptions are final.
                </p>
                <p>
                  Questions or billing support: reach us anytime at{" "}
                  <a href="mailto:hello@virtualpresets.com" className="text-blue-400 underline">
                    hello@virtualpresets.com
                  </a>
                  .
                </p>
              </div>
            )}

            {legalModalDoc === "privacy" && (
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <p>
                  We collect only the account information needed to authenticate your studio
                  library (email address), track your credit balance and unlocked presets, and
                  process subscription billing securely through Stripe.
                </p>
                <p>
                  Payment card details are processed directly by Stripe and are never stored on
                  Virtual Presets servers. We never sell your personal data to third parties.
                </p>
                <p>
                  To request account or data deletion, contact{" "}
                  <a href="mailto:hello@virtualpresets.com" className="text-blue-400 underline">
                    hello@virtualpresets.com
                  </a>
                  .
                </p>
              </div>
            )}

            {legalModalDoc === "refund" && (
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <p>
                  Thank you for purchasing from Virtual Presets. Due to the nature of digital
                  products, all sales are final, and we do not offer refunds or exchanges once a
                  product has been delivered. By completing your purchase, you acknowledge and agree
                  to this no-refunds policy.
                </p>
                <p>
                  Questions or billing support: reach us anytime at{" "}
                  <a href="mailto:hello@virtualpresets.com" className="text-blue-400 underline">
                    hello@virtualpresets.com
                  </a>
                  .
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {accountOpen && user && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md h-full p-6 flex flex-col justify-between overflow-y-auto bg-[#111216] text-zinc-100">
            <div className="space-y-6">
              <div
                ref={founderPopoverRef}
                className="relative flex items-start justify-between gap-2 border-b pb-4 border-white/10"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {renderUserAvatar("md")}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-base truncate max-w-[200px] sm:max-w-[230px]">
                        {user.email}
                      </h3>
                      {isFounder && (
                        <button
                          type="button"
                          onClick={() => setFounderPopoverOpen((prev) => !prev)}
                          aria-expanded={founderPopoverOpen}
                          aria-haspopup="dialog"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase border border-cyan-400/45 bg-gradient-to-r from-blue-500/20 via-cyan-400/15 to-blue-500/20 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.22)] hover:border-cyan-300/75 hover:bg-cyan-400/20 hover:text-white transition-all cursor-pointer select-none shrink-0"
                        >
                          <UiIcon name="crown" className="w-3 h-3 text-cyan-300" />
                          <span>FOUNDER</span>
                        </button>
                      )}
                    </div>
                    <p className="text-xs opacity-60 mt-0.5">
                      {isSubscribed
                        ? formatSubscriptionPlanLabel(subscriptionPlan, subscriptionStatus)
                        : "Inactive Membership"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setFounderPopoverOpen(false);
                    setAccountOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-lg hover:bg-white/10 shrink-0"
                >
                  <UiIcon name="close" className="w-3.5 h-3.5" />
                </button>

                {isFounder && founderPopoverOpen && (
                  <div
                    role="dialog"
                    aria-label="Founding Member badge details"
                    className="absolute left-0 right-0 sm:left-12 sm:right-auto sm:w-72 top-full mt-2 z-50 rounded-xl border border-cyan-400/30 bg-[#09090b]/95 backdrop-blur-md p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.75),0_0_24px_rgba(34,211,238,0.14)] text-left"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <UiIcon name="crown" className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>Founding Member</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                      Exclusive badge awarded only to the first 100 producers to join Virtual Presets.
                    </p>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-600 text-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider opacity-80 font-semibold">
                    Available Balance
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-mono uppercase font-bold">
                    {isSubscribed
                      ? formatSubscriptionPlanBadge(subscriptionPlan, subscriptionStatus)
                      : "NO PLAN"}
                  </span>
                </div>
                <div className="text-3xl font-bold uppercase">{credits} CREDITS</div>
                {isSubscribed && currentPeriodEnd && (
                  <div className="text-[11px] opacity-85">
                    Renews {new Date(currentPeriodEnd).toLocaleDateString()}
                  </div>
                )}
                <div className="pt-2 flex flex-wrap gap-2">
                  {isSubscribed ? (
                    <>
                      <button
                        onClick={() => void handleTopupCredits()}
                        disabled={topupLoading}
                        className="px-3 py-1.5 rounded-lg bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 disabled:opacity-50 transition-colors uppercase"
                      >
                        {topupLoading ? "Redirecting..." : "+50 Credits • $7.99"}
                      </button>
                      <button
                        onClick={handleOpenPortal}
                        disabled={portalLoading}
                        className="px-3 py-1.5 rounded-lg bg-black/25 text-white text-xs font-semibold hover:bg-black/35 disabled:opacity-50 transition-colors uppercase"
                      >
                        {portalLoading ? "Opening..." : "Manage Subscription"}
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        setPaymentModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 transition-colors uppercase"
                    >
                      + Join Membership
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setAccountOpen(false);
                      setActiveTab("My Library");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-black/25 text-white text-xs font-semibold hover:bg-black/35"
                  >
                    Open My Library ({ownedIds.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={handleReplayTour}
                className="text-zinc-400 hover:text-cyan-300 font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>Replay Tour</span>
              </button>
              <button
                onClick={handleSignOut}
                className="px-3 py-1.5 rounded-lg border border-white/10 hover:border-rose-500 text-rose-400 font-semibold"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      <OnboardingTour
        open={tourOpen}
        steps={onboardingSteps}
        onFinish={handleFinishTour}
      />
    </div>
  );
}
