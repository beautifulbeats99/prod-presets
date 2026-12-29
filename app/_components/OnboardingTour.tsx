"use client";

import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from "react";

export interface OnboardingTourStep {
  id: string;
  title: string;
  description: string;
  targetSelector: string;
  fallbackSelector?: string;
  ctaLabel?: string;
  desktopOnly?: boolean;
  padding?: number;
  prepare?: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OnboardingTourProps {
  open: boolean;
  steps: OnboardingTourStep[];
  onFinish: () => void;
}

const TOOLTIP_WIDTH = 340;
const VIEWPORT_MARGIN = 16;
const TOOLTIP_GAP = 14;

function findVisibleElement(step: OnboardingTourStep): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const selectors = [step.targetSelector, step.fallbackSelector].filter(
    (s): s is string => Boolean(s)
  );

  for (const selector of selectors) {
    const candidates = Array.from(document.querySelectorAll<HTMLElement>(selector));
    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (
        rect.width > 4 &&
        rect.height > 4 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      ) {
        return el;
      }
    }
  }

  return null;
}

export default function OnboardingTour({
  open,
  steps,
  onFinish,
}: OnboardingTourProps) {
  const [eligibleSteps, setEligibleSteps] = useState<OnboardingTourStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });
  const [tooltipHeight, setTooltipHeight] = useState(196);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);

  // Filter out desktop-only steps on mobile viewports when opening
  useEffect(() => {
    if (!open) {
      setEligibleSteps([]);
      setStepIndex(0);
      setTargetRect(null);
      activeTargetRef.current = null;
      return;
    }

    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 768;
    const filtered = steps.filter((step) => !step.desktopOnly || isDesktop);

    if (filtered.length === 0) {
      onFinish();
      return;
    }

    setEligibleSteps(filtered);
    setStepIndex(0);
    setViewport({ width: window.innerWidth, height: window.innerHeight });
  }, [open, steps, onFinish]);

  const currentStep = eligibleSteps[stepIndex] ?? null;

  const advanceStep = useCallback(() => {
    if (stepIndex + 1 >= eligibleSteps.length) {
      onFinish();
    } else {
      setStepIndex((prev) => prev + 1);
    }
  }, [stepIndex, eligibleSteps.length, onFinish]);

  const measureCurrentTarget = useCallback(() => {
    if (!currentStep || typeof window === "undefined") return false;
    const el = findVisibleElement(currentStep);
    activeTargetRef.current = el;
    if (!el) {
      setTargetRect(null);
      return false;
    }

    const rect = el.getBoundingClientRect();
    const pad = currentStep.padding ?? 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const top = Math.max(4, rect.top - pad);
    const left = Math.max(4, rect.left - pad);
    const right = Math.min(vw - 4, rect.right + pad);
    const bottom = Math.min(vh - 4, rect.bottom + pad);

    setViewport({ width: vw, height: vh });
    setTargetRect({
      top,
      left,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    });
    return true;
  }, [currentStep]);

  // Prepare view, scroll target into view, and gracefully skip if missing
  useEffect(() => {
    if (!open || !currentStep) return;

    currentStep.prepare?.();

    let cancelled = false;
    let attempts = 0;
    let rafId: number | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const tryLocate = () => {
      if (cancelled) return;
      const el = findVisibleElement(currentStep);
      if (el) {
        activeTargetRef.current = el;
        const rect = el.getBoundingClientRect();
        const isInViewport =
          rect.top >= 72 &&
          rect.bottom <= window.innerHeight - 72 &&
          rect.left >= 0 &&
          rect.right <= window.innerWidth;

        if (!isInViewport) {
          el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        }

        measureCurrentTarget();

        // Track smooth scroll / layout animations for ~500ms after entering a step
        const startTime = performance.now();
        const tick = (now: number) => {
          if (cancelled) return;
          measureCurrentTarget();
          if (now - startTime < 520) {
            rafId = window.requestAnimationFrame(tick);
          }
        };
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      attempts += 1;
      if (attempts < 8) {
        retryTimer = setTimeout(tryLocate, 75);
      } else {
        // Target isn't rendered/visible on this view — gracefully skip to next step
        advanceStep();
      }
    };

    retryTimer = setTimeout(tryLocate, 40);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [open, currentStep, measureCurrentTarget, advanceStep]);

  // Keep spotlight synced on scroll & resize
  useEffect(() => {
    if (!open || !currentStep) return;

    const handleReposition = () => {
      measureCurrentTarget();
    };

    window.addEventListener("resize", handleReposition, { passive: true });
    window.addEventListener("scroll", handleReposition, { passive: true, capture: true });
    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, currentStep, measureCurrentTarget]);

  // Esc to dismiss
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onFinish();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onFinish]);

  // Measure actual rendered tooltip height to prevent vertical clipping
  useLayoutEffect(() => {
    if (tooltipRef.current) {
      const h = tooltipRef.current.offsetHeight;
      if (h > 0 && Math.abs(h - tooltipHeight) > 2) {
        setTooltipHeight(h);
      }
    }
  }, [currentStep, targetRect, tooltipHeight]);

  if (!open || !currentStep || !targetRect) {
    return null;
  }

  const isLastStep = stepIndex === eligibleSteps.length - 1;
  const effectiveTooltipWidth = Math.min(TOOLTIP_WIDTH, viewport.width - VIEWPORT_MARGIN * 2);

  // Choose tooltip placement (below preferred, above if near bottom, clamped to viewport)
  const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - VIEWPORT_MARGIN;
  const spaceAbove = targetRect.top - VIEWPORT_MARGIN;

  let tooltipTop: number;
  if (spaceBelow >= tooltipHeight + TOOLTIP_GAP || spaceBelow >= spaceAbove) {
    tooltipTop = targetRect.top + targetRect.height + TOOLTIP_GAP;
  } else {
    tooltipTop = targetRect.top - tooltipHeight - TOOLTIP_GAP;
  }
  tooltipTop = Math.max(
    VIEWPORT_MARGIN,
    Math.min(viewport.height - tooltipHeight - VIEWPORT_MARGIN, tooltipTop)
  );

  // Horizontally center relative to the spotlight target, then clamp cleanly within viewport
  const idealLeft = targetRect.left + targetRect.width / 2 - effectiveTooltipWidth / 2;
  const tooltipLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(viewport.width - effectiveTooltipWidth - VIEWPORT_MARGIN, idealLeft)
  );

  const cutoutRight = targetRect.left + targetRect.width;
  const cutoutBottom = targetRect.top + targetRect.height;

  return (
    <div
      aria-live="polite"
      className="fixed inset-0 z-[80] pointer-events-none"
    >
      {/* 4-panel dimmed backdrop leaving the spotlight target 100% crisp & directly clickable */}
      <div
        aria-hidden="true"
        className="fixed left-0 right-0 top-0 bg-black/72 transition-[height] duration-200 ease-out pointer-events-auto"
        style={{ height: Math.max(0, targetRect.top) }}
      />
      <div
        aria-hidden="true"
        className="fixed left-0 right-0 bottom-0 bg-black/72 transition-[top] duration-200 ease-out pointer-events-auto"
        style={{ top: Math.max(0, cutoutBottom) }}
      />
      <div
        aria-hidden="true"
        className="fixed left-0 bg-black/72 transition-[top,width,height] duration-200 ease-out pointer-events-auto"
        style={{
          top: targetRect.top,
          width: Math.max(0, targetRect.left),
          height: targetRect.height,
        }}
      />
      <div
        aria-hidden="true"
        className="fixed right-0 bg-black/72 transition-[top,left,height] duration-200 ease-out pointer-events-auto"
        style={{
          top: targetRect.top,
          left: Math.max(0, cutoutRight),
          height: targetRect.height,
        }}
      />

      {/* Glowing cyan/electric-blue spotlight ring (click-through) */}
      <div
        aria-hidden="true"
        className="fixed z-[81] rounded-xl border border-cyan-400/80 shadow-[0_0_0_1px_rgba(34,211,238,0.45),0_0_28px_rgba(37,99,235,0.45)] transition-[top,left,width,height] duration-200 ease-out pointer-events-none"
        style={{
          top: targetRect.top,
          left: targetRect.left,
          width: targetRect.width,
          height: targetRect.height,
        }}
      />

      {/* Floating dark-mode walkthrough card */}
      <div
        ref={tooltipRef}
        role="dialog"
        aria-modal="false"
        aria-label={currentStep.title}
        className="fixed z-[82] pointer-events-auto rounded-2xl border border-cyan-400/35 bg-[#09090b]/96 backdrop-blur-xl p-5 text-zinc-100 shadow-[0_20px_54px_rgba(0,0,0,0.85),0_0_32px_rgba(37,99,235,0.24)] transition-[top,left] duration-200 ease-out"
        style={{
          top: tooltipTop,
          left: tooltipLeft,
          width: effectiveTooltipWidth,
        }}
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[11px] font-mono font-bold text-cyan-300 tracking-wide">
            <span>
              {stepIndex + 1} / {eligibleSteps.length}
            </span>
          </span>

          <button
            type="button"
            onClick={onFinish}
            aria-label="Close walkthrough"
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className="w-3.5 h-3.5"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <h3 className="text-[15px] font-extrabold tracking-tight text-white">
          {currentStep.title}
        </h3>
        <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-zinc-300">
          {currentStep.description}
        </p>

        <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onFinish}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            >
              Skip
            </button>
            <div className="flex items-center gap-1" aria-hidden="true">
              {eligibleSteps.map((step, idx) => (
                <span
                  key={step.id}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === stepIndex
                      ? "w-4 bg-cyan-400"
                      : idx < stepIndex
                      ? "w-1.5 bg-blue-500/70"
                      : "w-1.5 bg-white/15"
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={advanceStep}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg shadow-blue-600/30 transition-colors cursor-pointer"
          >
            <span>{isLastStep ? currentStep.ctaLabel || "Start Exploring" : "Next"}</span>
            {!isLastStep && (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-3.5 h-3.5"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m0 0l-5-5m5 5l-5 5" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
