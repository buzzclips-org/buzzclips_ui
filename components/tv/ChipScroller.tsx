"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";

interface ChipScrollerProps {
  children: React.ReactNode;
  ariaLabel: string;
  className?: string;
}

/**
 * Horizontal chip row that shows fade edges and arrow buttons when there is
 * more content to scroll, instead of silently clipping chips at the edge.
 */
export function ChipScroller({ children, ariaLabel, className }: ChipScrollerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [update, children]);

  // Keep the selected chip visible (e.g. after a reset or initial load).
  useEffect(() => {
    const el = ref.current;
    const selected = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && selected) {
      const left = selected.offsetLeft - el.offsetLeft;
      if (left < el.scrollLeft || left + selected.offsetWidth > el.scrollLeft + el.clientWidth) {
        el.scrollTo({ left: Math.max(0, left - 24), behavior: "smooth" });
      }
    }
  }, [children]);

  const scrollBy = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };

  return (
    <div className={clsx("relative", className)}>
      <div
        ref={ref}
        role="group"
        aria-label={ariaLabel}
        onScroll={update}
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none"
      >
        {children}
      </div>
      {/* Edge fades (non-interactive) */}
      <div
        aria-hidden
        className={clsx(
          "pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-card to-transparent transition-opacity",
          canLeft ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        aria-hidden
        className={clsx(
          "pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-card to-transparent transition-opacity",
          canRight ? "opacity-100" : "opacity-0"
        )}
      />
      {canLeft && (
        <button
          type="button"
          onClick={() => scrollBy(-1)}
          aria-label="Scroll left"
          className="absolute left-0 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-background/90 border border-border/60 shadow-sm flex items-center justify-center text-foreground hover:bg-muted cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}
      {canRight && (
        <button
          type="button"
          onClick={() => scrollBy(1)}
          aria-label="Scroll right"
          className="absolute right-0 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-background/90 border border-border/60 shadow-sm flex items-center justify-center text-foreground hover:bg-muted cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

interface ChipProps {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
}

export function Chip({ selected, onClick, children, count }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={clsx(
        "h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap transition-colors border inline-flex items-center gap-1.5 shrink-0 cursor-pointer select-none",
        selected
          ? "bg-foreground text-background border-foreground"
          : "bg-muted/50 text-foreground/80 border-transparent hover:bg-muted hover:text-foreground"
      )}
    >
      {children}
      {typeof count === "number" && (
        <span className={clsx("tabular-nums text-[11px]", selected ? "opacity-70" : "text-muted-foreground")}>
          {count}
        </span>
      )}
    </button>
  );
}
