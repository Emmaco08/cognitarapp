"use client";

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { CopilotEmblemState } from "./CopilotEmblem";
import type { CopilotOp, CopilotVerification } from "@/lib/ai-question-copilot";
import type { ParsedDocQuestion } from "@/lib/document-parser";
import { GlobalCopilotDrawer } from "./GlobalCopilotDrawer";

export interface CopilotShellMeta {
  role: "admin" | "teacher";
  username: string;
  firstName: string;
  schoolName: string;
}

export interface CopilotStagedApplyResult {
  message: string;
  undoSnapshot?: ParsedDocQuestion[];
}

export interface CopilotPageBinding {
  id: string;
  mode: "live" | "staged";
  examId?: number | null;
  sectionId?: number | null;
  examName?: string;
  sectionName?: string;
  getStagedQuestions?: () => ParsedDocQuestion[];
  applyStagedOps?: (
    ops: CopilotOp[],
    selected: Set<number>,
    verifications?: CopilotVerification[]
  ) => CopilotStagedApplyResult;
  undoStagedSnapshot?: (snapshot: ParsedDocQuestion[]) => string;
  onReloadQuestions?: () => Promise<void>;
}

interface CopilotContextValue {
  open: boolean;
  setOpen: (next: boolean) => void;
  toggle: () => void;
  wide: boolean;
  setWide: (next: boolean) => void;
  toggleWide: () => void;
  busy: boolean;
  setBusy: (next: boolean) => void;
  emblemState: CopilotEmblemState;
  setEmblemState: React.Dispatch<React.SetStateAction<CopilotEmblemState>>;
  shellMeta: CopilotShellMeta | null;
  registerShellMeta: (meta: CopilotShellMeta) => () => void;
  pageBinding: CopilotPageBinding | null;
  registerPageBinding: (binding: CopilotPageBinding) => void;
  clearPageBinding: (id: string) => void;
  pendingPrompt: string | null;
  openWithPrompt: (prompt?: string) => void;
  consumePendingPrompt: () => void;
}

const CopilotContext = createContext<CopilotContextValue | null>(null);

export function CopilotProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = useState(false);
  const [wide, setWideState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emblemState, setEmblemState] = useState<CopilotEmblemState>("idle");
  const [shellMeta, setShellMeta] = useState<CopilotShellMeta | null>(null);
  const [pageBindings, setPageBindings] = useState<CopilotPageBinding[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const shellTokenRef = useRef(0);
  const pageBinding = pageBindings.length > 0 ? pageBindings[pageBindings.length - 1] : null;

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
  }, []);

  const toggle = useCallback(() => {
    if (!open && shellMeta && pageBinding?.mode !== "staged") {
      const exam = pageBinding?.examId ? "?examId=" + pageBinding.examId : "";
      window.open("/campus/" + shellMeta.role + "/copilot" + exam, "_blank", "noopener,noreferrer");
      return;
    }
    setOpenState((v) => !v);
  }, [open, pageBinding, shellMeta]);

  const setWide = useCallback((next: boolean) => {
    setWideState(next);
  }, []);

  const toggleWide = useCallback(() => {
    setWideState((v) => !v);
  }, []);

  const registerShellMeta = useCallback((meta: CopilotShellMeta) => {
    const token = ++shellTokenRef.current;
    setShellMeta((prev) => {
      const isGenericUser = meta.username === "Administrator" || meta.username === "Teacher";
      const isGenericSchool = meta.schoolName === "CogniTara School";
      const next: CopilotShellMeta =
        prev && prev.role === meta.role
          ? {
              role: meta.role,
              username: isGenericUser && prev.username !== "Administrator" && prev.username !== "Teacher" ? prev.username : meta.username,
              firstName: isGenericUser && prev.username !== "Administrator" && prev.username !== "Teacher" ? prev.firstName : meta.firstName,
              schoolName: isGenericSchool && prev.schoolName !== "CogniTara School" ? prev.schoolName : meta.schoolName,
            }
          : meta;
      if (
        prev &&
        prev.role === next.role &&
        prev.username === next.username &&
        prev.firstName === next.firstName &&
        prev.schoolName === next.schoolName
      ) {
        return prev;
      }
      return next;
    });
    return () => {
      window.setTimeout(() => {
        if (shellTokenRef.current === token) {
          setShellMeta(null);
          setOpenState(false);
        }
      }, 0);
    };
  }, []);

  const registerPageBinding = useCallback((binding: CopilotPageBinding) => {
    setPageBindings((prev) => [...prev.filter((b) => b.id !== binding.id), binding]);
  }, []);

  const clearPageBinding = useCallback((id: string) => {
    setPageBindings((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const openWithPrompt = useCallback((prompt?: string) => {
    setOpenState(true);
    if (prompt && prompt.trim()) {
      setPendingPrompt(prompt.trim());
    }
  }, []);

  const consumePendingPrompt = useCallback(() => {
    setPendingPrompt(null);
  }, []);

  const value = useMemo<CopilotContextValue>(
    () => ({
      open,
      setOpen,
      toggle,
      wide,
      setWide,
      toggleWide,
      busy,
      setBusy,
      emblemState,
      setEmblemState,
      shellMeta,
      registerShellMeta,
      pageBinding,
      registerPageBinding,
      clearPageBinding,
      pendingPrompt,
      openWithPrompt,
      consumePendingPrompt,
    }),
    [
      open,
      setOpen,
      toggle,
      wide,
      setWide,
      toggleWide,
      busy,
      emblemState,
      shellMeta,
      registerShellMeta,
      pageBinding,
      registerPageBinding,
      clearPageBinding,
      pendingPrompt,
      openWithPrompt,
      consumePendingPrompt,
    ]
  );

  return (
    <CopilotContext.Provider value={value}>
      {children}
      <GlobalCopilotDrawer />
    </CopilotContext.Provider>
  );
}

const NOOP_CONTEXT: CopilotContextValue = {
  open: false,
  setOpen: () => {},
  toggle: () => {},
  wide: false,
  setWide: () => {},
  toggleWide: () => {},
  busy: false,
  setBusy: () => {},
  emblemState: "idle",
  setEmblemState: () => {},
  shellMeta: null,
  registerShellMeta: () => () => {},
  pageBinding: null,
  registerPageBinding: () => {},
  clearPageBinding: () => {},
  pendingPrompt: null,
  openWithPrompt: () => {},
  consumePendingPrompt: () => {},
};

export function useCopilot(): CopilotContextValue {
  const ctx = useContext(CopilotContext);
  return ctx ?? NOOP_CONTEXT;
}
