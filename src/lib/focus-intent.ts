"use client";

import { useEffect, type RefObject } from "react";

// Lets a shortcut or command focus a field that may be on another page:
// requestFocus("new-note") then navigate; the field focuses itself on mount.

export type FocusTarget = "new-note" | "ask";

const EVENT = "worklog:focus";
let pending: FocusTarget | null = null;

export function requestFocus(target: FocusTarget) {
  pending = target;
  window.dispatchEvent(new CustomEvent<FocusTarget>(EVENT, { detail: target }));
}

export function useFocusTarget(target: FocusTarget, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const focus = () => {
      pending = null;
      ref.current?.focus();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      ref.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    };
    if (pending === target) focus();
    const onRequest = (event: Event) => {
      if ((event as CustomEvent<FocusTarget>).detail === target) focus();
    };
    window.addEventListener(EVENT, onRequest);
    return () => window.removeEventListener(EVENT, onRequest);
  }, [target, ref]);
}

export const OPEN_PALETTE_EVENT = "worklog:open-palette";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
}
