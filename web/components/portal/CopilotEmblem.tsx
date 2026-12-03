"use client";

import React from "react";

export type CopilotEmblemSize = "sm" | "md" | "lg";
export type CopilotEmblemState = "idle" | "thinking" | "done";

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
        <g
          className="ct-cop-emblem__ring"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
        >
          <path d="M16 2.5A13.5 13.5 0 0 1 28.4 10.7" />
          <path d="M16 29.5A13.5 13.5 0 0 1 3.6 21.3" />
        </g>
        <g className="ct-cop-emblem__dots" fill="currentColor">
          <circle cx="27.2" cy="21.5" r="1.45" />
          <circle cx="4.8" cy="10.5" r="1.45" />
        </g>
        <g className="ct-cop-emblem__star">
          <path
            fill="currentColor"
            d="M16 5.2C17.15 11.4 20.6 14.85 26.8 16C20.6 17.15 17.15 20.6 16 26.8C14.85 20.6 11.4 17.15 5.2 16C11.4 14.85 14.85 11.4 16 5.2Z"
          />
          <path
            className="ct-cop-emblem__core"
            fill="var(--cop-surface, var(--tc-surface, var(--ct-surface, #ffffff)))"
            d="M16 12.6L19.4 16L16 19.4L12.6 16Z"
          />
        </g>
      </svg>
    </span>
  );
}
