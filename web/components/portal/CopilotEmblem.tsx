"use client";

import React from "react";

export type CopilotEmblemSize = "sm" | "md" | "lg";
export type CopilotEmblemState = "idle" | "thinking" | "done";

/**
 * CogniTara Spark emblem (v4): a four point star with two orbiting satellites.
 * Idle: the star breathes and quarter turns, the satellites twinkle.
 * Thinking: the star spins, the satellites orbit and a twin comet ring sweeps.
 * Done: a springy settle pop. Markup mirrors prismEmblemHtml() in
 * static/js/cognitara-ai-copilot.js so Offline and Online stay pixel identical.
 */
export function CopilotEmblem({
  size = "md",
  state = "idle",
  className,
}: {
  size?: CopilotEmblemSize;
  state?: CopilotEmblemState;
  className?: string;
}) {
  return (
    <span
      className={className ? `ct-cop-emblem ${className}` : "ct-cop-emblem"}
      data-size={size}
      data-state={state}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" fill="none">
        <circle
          className="ct-cop-emblem__orbit"
          cx="16"
          cy="16"
          r="14.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="14 31.55"
        />
        <path
          className="ct-cop-emblem__star"
          fill="currentColor"
          d="M16 6C17.6 11.8 20.2 14.4 26 16C20.2 17.6 17.6 20.2 16 26C14.4 20.2 11.8 17.6 6 16C11.8 14.4 14.4 11.8 16 6Z"
        />
        <g className="ct-cop-emblem__sats">
          <path
            className="ct-cop-emblem__spark"
            fill="currentColor"
            d="M26.5 1.7C27.11 3.9 28.1 4.89 30.3 5.5C28.1 6.11 27.11 7.1 26.5 9.3C25.89 7.1 24.9 6.11 22.7 5.5C24.9 4.89 25.89 3.9 26.5 1.7Z"
          />
          <circle className="ct-cop-emblem__dot" cx="26.5" cy="26" r="1.6" fill="currentColor" />
        </g>
      </svg>
    </span>
  );
}

/** Animated hero orb used by the empty state (ripples + rotating sheen ring). */
export function CopilotHeroOrb({ state = "idle" }: { state?: CopilotEmblemState }) {
  return (
    <div className="ct-cop-hero-orb" data-state={state}>
      <span className="ct-cop-hero-orb__ripple" />
      <span className="ct-cop-hero-orb__ripple" />
      <span className="ct-cop-hero-orb__disc">
        <CopilotEmblem size="lg" state={state} />
      </span>
    </div>
  );
}
