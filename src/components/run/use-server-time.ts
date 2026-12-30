"use client";

import { useEffect, useState } from "react";

const TICK_MS = 500;

/** The server's time, counted from when the page was rendered, so a wrong clock on the device changes nothing. */
export function useServerTime(renderedAt: number, isRunning: boolean): number {
  const [time, setTime] = useState(renderedAt);
  useEffect(() => {
    if (!isRunning) return;
    const start = performance.now();
    const timer = setInterval(() => setTime(renderedAt + performance.now() - start), TICK_MS);
    return () => clearInterval(timer);
  }, [renderedAt, isRunning]);
  return time;
}
