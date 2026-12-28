"use client";

import { useEffect, useRef } from "react";

const INVENTORY_UPDATED_EVENT = "yahweh:inventory-updated";
const INVENTORY_UPDATED_STORAGE_KEY = "yahweh:inventory-updated-at";

export function announceInventoryUpdated() {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new Event(INVENTORY_UPDATED_EVENT));
  try {
    window.localStorage.setItem(INVENTORY_UPDATED_STORAGE_KEY, String(Date.now()));
  } catch {
    // Same-tab events and periodic refresh still work when storage is unavailable.
  }
}

export function useInventoryRefresh(refresh: () => void) {
  const refreshRef = useRef(refresh);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        refreshRef.current();
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === INVENTORY_UPDATED_STORAGE_KEY) {
        refreshIfVisible();
      }
    };

    window.addEventListener("focus", refreshIfVisible);
    window.addEventListener(INVENTORY_UPDATED_EVENT, refreshIfVisible);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", refreshIfVisible);
    const interval = window.setInterval(refreshIfVisible, 30000);

    return () => {
      window.removeEventListener("focus", refreshIfVisible);
      window.removeEventListener(INVENTORY_UPDATED_EVENT, refreshIfVisible);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.clearInterval(interval);
    };
  }, []);
}
