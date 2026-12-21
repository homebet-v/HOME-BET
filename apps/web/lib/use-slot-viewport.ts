"use client";

import { useLayoutEffect, type RefObject } from "react";

/** Reserve the measured title and controls, then fit the square reels in the rest. */
export function useSlotViewport(player: RefObject<HTMLDivElement | null>, ready: boolean, layout: string, sound: boolean, autoOpen: boolean, rulesOpen: boolean, aspect = 1) {
  useLayoutEffect(() => {
    const root = player.current;
    const main = root?.querySelector<HTMLElement>(".slot-play-area");
    const board = main?.querySelector<HTMLElement>(".slot-board-stage");
    if (!ready || !root || !main || !board) return;
    const header = root.querySelector(".slot-theme-header");
    const footer = root.querySelector("footer");
    const cloverControls = root.dataset.game === "clover-fest"
      ? main.querySelector<HTMLElement>(".slot-control-dock") : null;
    const cloverPaytable = cloverControls ? main.querySelector<HTMLElement>(".jokers-paytable") : null;
    const number = (value: string) => Number.parseFloat(value) || 0;
    let frame = 0;
    const measure = () => {
      const rootStyle = getComputedStyle(root);
      const viewportHeight = (root.closest("dialog")?.clientHeight ?? window.innerHeight) - number(rootStyle.borderTopWidth) - number(rootStyle.borderBottomWidth);
      const mainStyle = getComputedStyle(main);
      let reserved = (header?.getBoundingClientRect().height ?? 0) + (footer?.getBoundingClientRect().height ?? 0)
        + number(mainStyle.paddingTop) + number(mainStyle.paddingBottom);
      for (const child of main.children) {
        const style = getComputedStyle(child);
        if (style.display === "none" || style.position === "absolute") continue;
        reserved += number(style.marginTop) + number(style.marginBottom);
        if (child !== board) reserved += child.getBoundingClientRect().height;
      }
      const width = main.clientWidth - number(mainStyle.paddingLeft) - number(mainStyle.paddingRight);
      const size = `${Math.floor(Math.max(96, Math.min(460, width, (viewportHeight - reserved - 2) * aspect)))}px`;
      if (root.style.getPropertyValue("--slot-board-size") !== size) root.style.setProperty("--slot-board-size", size);
      if (cloverPaytable) {
        const paytableShift = Math.max(0, board.offsetTop - cloverPaytable.offsetTop - cloverPaytable.offsetHeight - 6);
        const shift = `${paytableShift}px`;
        if (root.style.getPropertyValue("--clover-paytable-offset") !== shift) root.style.setProperty("--clover-paytable-offset", shift);
        const topGap = Math.max(0, cloverPaytable.offsetTop + paytableShift - number(mainStyle.paddingTop));
        const groupShift = `${-topGap * 0.58}px`;
        if (root.style.getPropertyValue("--clover-group-offset") !== groupShift) root.style.setProperty("--clover-group-offset", groupShift);
      }
      if (cloverControls) {
        let previous = board;
        for (const child of main.children) {
          if (child === cloverControls) break;
          if (!(child instanceof HTMLElement)) continue;
          const style = getComputedStyle(child);
          if (style.display !== "none" && style.position !== "absolute") previous = child;
        }
        const gap = Math.max(0, cloverControls.offsetTop - previous.offsetTop - previous.offsetHeight);
        const shift = `${-gap / 2}px`;
        if (root.style.getPropertyValue("--clover-controls-offset") !== shift) root.style.setProperty("--clover-controls-offset", shift);
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(main);
    for (const element of [header, footer, ...main.children]) if (element && element !== board) observer.observe(element);
    const changes = cloverControls ? new MutationObserver(schedule) : null;
    if (cloverControls) {
      observer.observe(board);
      changes?.observe(main, { childList: true });
    }
    window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); changes?.disconnect(); window.removeEventListener("resize", schedule); };
  }, [player, ready, layout, sound, autoOpen, rulesOpen, aspect]);
}
