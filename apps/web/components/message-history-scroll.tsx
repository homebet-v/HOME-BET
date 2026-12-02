"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function MessageHistoryScroll({ children, historyKey, latestId, newest }: {
  children: ReactNode;
  historyKey: string;
  latestId?: string;
  newest: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const previousPage = useRef("");
  const nearBottom = useRef(true);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (previousPage.current !== historyKey) {
      previousPage.current = historyKey;
      nearBottom.current = newest;
      element.scrollTop = newest ? element.scrollHeight : 0;
    } else if (newest && nearBottom.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [historyKey, latestId, newest]);

  return <div ref={scroller} onScroll={event => {
    const element = event.currentTarget;
    nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
  }} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6">
    {children}
  </div>;
}
