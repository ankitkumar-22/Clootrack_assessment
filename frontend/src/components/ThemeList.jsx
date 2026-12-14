import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { percent, plural } from "@/format";

function SentimentBar({ positive, negative, neutral, label }) {
  const total = positive + negative + neutral;
  const segments = [
    { key: "negative", count: negative, className: "bg-error" },
    { key: "neutral", count: neutral, className: "bg-muted-foreground/40" },
    { key: "positive", count: positive, className: "bg-positive" },
  ].filter((segment) => segment.count > 0);

  return (
    <div
      className="flex h-2 w-full overflow-hidden rounded-full bg-surface-container"
      role="img"
      aria-label={`${label}: ${negative} negative, ${positive} positive${
        neutral ? `, ${neutral} neutral` : ""
      } mentions`}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          className={cn("h-full min-w-[2px]", segment.className)}
          style={{ flexGrow: segment.count, flexBasis: 0 }}
          title={`${segment.key}: ${segment.count} (${percent(segment.count, total)}%)`}
        />
      ))}
    </div>
  );
}

function LegendDot({ className, children }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-2.5 rounded-full", className)} aria-hidden="true" />
      {children}
    </span>
  );
}

function ThemeCard({ theme, open, onOpenChange, onSelectTheme, onSelectSub }) {
  const total = theme.positive + theme.negative + theme.neutral;
  const negPct = percent(theme.negative, total);
  const hasSubthemes = theme.sub_themes.length > 0;

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <article className="rounded-md border border-outline-variant bg-surface-container-lowest p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-1.5">
            {hasSubthemes ? (
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-0.5 size-7 shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={`${open ? "Collapse" : "Expand"} sub-themes for ${theme.name}`}
                >
                  {open ? (
                    <ChevronDown className="size-4" />
                  ) : (
                    <ChevronRight className="size-4" />
                  )}
                </Button>
              </CollapsibleTrigger>
            ) : (
              <span className="size-7 shrink-0" aria-hidden="true" />
            )}

            <div className="min-w-0">
              <h3 className="text-title-md leading-6">{theme.name}</h3>
              <p className="text-body-sm tabular-nums text-muted-foreground">
                {plural(theme.review_count, "distinct review")}
                {" · "}
                {plural(theme.sub_themes.length, "sub-theme")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="w-44 max-w-full">
              <div className="mb-1 flex items-center justify-between gap-2 font-mono text-mono-sm tabular-nums">
                <span className="text-error">
                  {theme.negative} neg ({negPct}%)
                </span>
                <span className="text-positive">{theme.positive} pos</span>
              </div>
              <SentimentBar
                positive={theme.positive}
                negative={theme.negative}
                neutral={theme.neutral}
                label={theme.name}
              />
              {theme.neutral > 0 && (
                <p className="mt-1 text-right font-mono text-label-sm text-muted-foreground">
                  {theme.neutral} neutral
                </p>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onSelectTheme(theme.name)}
              className="border-outline-variant bg-surface-container-lowest"
            >
              View reviews
            </Button>
          </div>
        </div>

        {hasSubthemes && (
          <CollapsibleContent>
            <div className="mt-3 flex flex-col gap-1.5 border-t border-outline-variant pt-3 sm:pl-9">
              {theme.sub_themes.map((sub) => {
                const subTotal = sub.positive + sub.negative + sub.neutral;
                return (
                  <button
                    key={sub.name}
                    type="button"
                    onClick={() => onSelectSub(theme.name, sub.name)}
                    className="group flex w-full flex-wrap items-center justify-between gap-2 rounded-sm border border-outline-variant bg-surface-container-low px-3 py-2 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span className="text-body-md">{sub.name}</span>
                    <span className="flex flex-wrap items-center gap-3 font-mono text-mono-sm tabular-nums">
                      <span className="text-error">{sub.negative} neg</span>
                      <span className="text-positive">{sub.positive} pos</span>
                      {sub.neutral > 0 && (
                        <span className="text-muted-foreground">
                          {sub.neutral} neu
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        {percent(sub.negative, subTotal)}% neg
                      </span>
                      <ArrowRight
                        className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </CollapsibleContent>
        )}
      </article>
    </Collapsible>
  );
}

export default function ThemeList({
  themes,
  noContent,
  pending = 0,
  loading = false,
  onSelectTheme,
  onSelectSub,
  onSelectNone,
}) {
  const [expanded, setExpanded] = useState(() => new Set());
  const initialized = useRef(false);
  const hasNeutral = themes.some((theme) => theme.neutral > 0);

  useEffect(() => {
    if (!initialized.current && themes.length > 0) {
      initialized.current = true;
      setExpanded(new Set([themes[0].name]));
    }
  }, [themes]);

  const setOpen = (name, open) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (open) next.add(name);
      else next.delete(name);
      return next;
    });
  };

  return (
    <section className="flex flex-col gap-3" aria-label="Themes and sub-themes">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-body-sm text-muted-foreground">
          {pending > 0
            ? "Themes appear as each labeling batch finishes and the list refreshes automatically. Expand a theme or open a row to read the reviews behind it."
            : "Sorted by negative review count, so the worst problem is on top. Expand a theme for sub-themes, or open any row to read the reviews behind it."}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-label-sm text-muted-foreground">
          {loading && (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Updating
            </span>
          )}
          <LegendDot className="bg-error">Negative</LegendDot>
          <LegendDot className="bg-positive">Positive</LegendDot>
          {hasNeutral && (
            <LegendDot className="bg-muted-foreground/40">Neutral</LegendDot>
          )}
        </div>
      </div>

      {themes.length === 0 ? (
        <div className="rounded-md border border-outline-variant bg-surface-container-lowest px-4 py-8 text-center">
          <p className="text-title-md">
            {pending > 0 ? "Finding themes…" : "No themes yet"}
          </p>
          <p className="mt-1 text-body-sm text-muted-foreground">
            {pending > 0
              ? "Themes appear here as each labeling batch finishes."
              : "Themes appear here as soon as reviews are labeled."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {themes.map((theme) => (
            <ThemeCard
              key={theme.name}
              theme={theme}
              open={expanded.has(theme.name)}
              onOpenChange={(open) => setOpen(theme.name, open)}
              onSelectTheme={onSelectTheme}
              onSelectSub={onSelectSub}
            />
          ))}
        </div>
      )}

      {noContent > 0 && (
        <button
          type="button"
          onClick={onSelectNone}
          className="flex w-full items-center justify-between gap-3 rounded-md border border-dashed border-outline-variant bg-surface-container-lowest px-4 py-3 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <span>
            <span className="block text-body-md font-medium">
              No specific topic (NONE)
            </span>
            <span className="block text-body-sm text-muted-foreground">
              {plural(noContent, "review")} with no actionable content
            </span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
