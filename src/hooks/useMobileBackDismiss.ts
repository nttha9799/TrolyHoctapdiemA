"use client";

import { useEffect, useRef } from "react";

let suppressHistoryBackUntil = 0;

/**
 * Prevents `useMobileBackDismiss`'s unmount cleanup from calling
 * `window.history.back()` right as a modal/drawer triggers `router.push(...)`.
 */
export function suppressNextOverlayHistoryBack(windowMs = 800) {
  suppressHistoryBackUntil = Date.now() + windowMs;
}

/**
 * Syncs a modal/drawer's open state with the mobile browser history stack so
 * pressing the hardware/gesture Back button closes the overlay instead of
 * navigating away from the current page.
 */
export function useMobileBackDismiss(open: boolean, onDismiss: () => void) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const entryIdRef = useRef<string | null>(null);
  const closedByPopstateRef = useRef(false);
  const openedHrefRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || typeof window === "undefined") {
      return;
    }

    const token = `studyos-overlay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    entryIdRef.current = token;
    closedByPopstateRef.current = false;
    openedHrefRef.current = window.location.href;

    const prevState =
      window.history.state && typeof window.history.state === "object"
        ? (window.history.state as Record<string, unknown>)
        : {};

    try {
      window.history.pushState({ ...prevState, __studyosOverlay: token }, "");
    } catch {
      entryIdRef.current = null;
      return;
    }

    const handlePopState = () => {
      if (entryIdRef.current === token) {
        closedByPopstateRef.current = true;
        entryIdRef.current = null;
        onDismissRef.current();
      }
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (
        !closedByPopstateRef.current &&
        entryIdRef.current === token &&
        Date.now() >= suppressHistoryBackUntil &&
        window.location.href === openedHrefRef.current
      ) {
        entryIdRef.current = null;
        const currentState = window.history.state as Record<string, unknown> | null;
        if (currentState?.__studyosOverlay === token) {
          try {
            window.history.back();
          } catch {
            // Ignore history rollback failures
          }
        }
      } else {
        entryIdRef.current = null;
      }
    };
  }, [open]);
}
