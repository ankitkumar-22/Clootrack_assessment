import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  SearchX,
  Star,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  filterSummary,
  formatDate,
  platformLabel,
  plural,
  sentimentLabel,
} from "@/format";

const SENTIMENT_CHIP = {
  negative: "border-error/20 bg-error-container text-on-error-container",
  positive: "border-positive/20 bg-positive-container text-on-positive-container",
  neutral: "border-outline-variant bg-surface-container text-foreground",
};

const SENTIMENT_DOT = {
  negative: "bg-error",
  positive: "bg-positive",
  neutral: "bg-muted-foreground/50",
};

function countsFor(drill, summary) {
  if (!drill || !summary) return null;
  if (drill.counts) return drill.counts;
  if (drill.theme === "NONE") {
    return { review_count: summary.totals.no_content };
  }
  if (!drill.theme) {
    const value = summary.totals[drill.sentiment] || 0;
    return { review_count: value, [drill.sentiment]: value };
  }
  const theme = summary.themes.find((item) => item.name === drill.theme);
  if (!theme) return null;
  if (drill.sub_theme) {
    return theme.sub_themes.find((item) => item.name === drill.sub_theme) || null;
  }
  return theme;
}

function titleFor(drill) {
  if (!drill) return "";
  if (drill.title) return drill.title;
  if (drill.theme === "NONE") return "No specific topic (NONE)";
  if (drill.sub_theme) return `${drill.theme} · ${drill.sub_theme}`;
  return drill.theme;
}

function subtitleFor(drill, filters, data) {
  if (!drill) return "";
  let scope;
  if (drill.theme === "NONE") {
    scope = "Reviews with no real content, reported as NONE";
  } else if (!drill.theme) {
    scope = `Distinct reviews with at least one ${drill.sentiment || ""} mention`;
  } else if (drill.sub_theme) {
    scope = `Sub-theme of ${drill.theme}${
      drill.sentiment ? ` · ${sentimentLabel(drill.sentiment)}` : ""
    }`;
  } else if (drill.sentiment) {
    scope = `${sentimentLabel(drill.sentiment)} mentions of ${drill.theme}`;
  } else {
    scope = `Every mention of ${drill.theme}`;
  }
  const count = data ? plural(data.total, "matching review") : "Loading reviews…";
  return `${scope} · ${filterSummary(filters, drill.month)} · ${count}`;
}

function ReviewCard({ review, drill }) {
  return (
    <article className="flex flex-col gap-2 rounded-md border border-outline-variant bg-surface-container-lowest p-3.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label-sm text-muted-foreground">
        <span className="font-mono text-mono-sm font-semibold text-foreground">
          {review.review_id}
        </span>
        <span aria-hidden="true">·</span>
        <span>{formatDate(review.date)}</span>
        {review.city && (
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-foreground">
            {review.city}
          </span>
        )}
        {review.platform && (
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-foreground">
            {platformLabel(review.platform)}
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-0.5 whitespace-nowrap font-mono tabular-nums text-foreground">
          {review.rating != null ? (
            <>
              <Star className="size-3.5 fill-current" aria-hidden="true" />
              {review.rating}/5
            </>
          ) : (
            "No rating"
          )}
        </span>
      </div>

      <p className="whitespace-pre-wrap break-words text-body-md text-pretty">
        {review.text || <em className="text-muted-foreground">(empty review)</em>}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        {review.labels.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container px-2 py-0.5 text-label-sm text-muted-foreground">
            <span className="size-1.5 rounded-full bg-muted-foreground/50" />
            NONE · no specific topic
          </span>
        ) : (
          review.labels.map((label, index) => {
            const current =
              label.theme === drill.theme &&
              (!drill.sub_theme || label.sub_theme === drill.sub_theme);
            return (
              <span
                key={`${label.theme}-${label.sub_theme || ""}-${index}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-label-sm",
                  SENTIMENT_CHIP[label.sentiment] ||
                    "border-outline-variant bg-surface-container text-foreground",
                  current && "ring-1 ring-inset ring-primary/50"
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    SENTIMENT_DOT[label.sentiment] || "bg-muted-foreground/50"
                  )}
                  aria-hidden="true"
                />
                {label.theme}
                {label.sub_theme ? ` · ${label.sub_theme}` : ""} ·{" "}
                {label.sentiment}
              </span>
            );
          })
        )}
      </div>
    </article>
  );
}

function SentimentControl({ drill, counts, onSentiment }) {
  const canToggle =
    drill.theme &&
    drill.theme !== "NONE" &&
    !drill.month &&
    counts &&
    counts.review_count != null;

  if (canToggle) {
    const options = [
      { value: "", label: "All", count: counts.review_count },
      { value: "negative", label: "Negative", count: counts.negative || 0 },
      { value: "positive", label: "Positive", count: counts.positive || 0 },
      { value: "neutral", label: "Neutral", count: counts.neutral || 0 },
    ].filter(
      (option) =>
        option.value === "" ||
        option.count > 0 ||
        drill.sentiment === option.value
    );

    return (
      <div
        className="inline-flex flex-wrap items-center gap-1 rounded-sm border border-outline-variant bg-surface-container p-1"
        role="group"
        aria-label="Filter reviews by sentiment"
      >
        {options.map((option) => {
          const active = (drill.sentiment || "") === option.value;
          return (
            <button
              key={option.value || "all"}
              type="button"
              onClick={() => onSentiment(option.value)}
              aria-pressed={active}
              className={cn(
                "rounded-xs px-2.5 py-1 text-label-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border border-outline-variant bg-surface-container-lowest text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option.label}{" "}
              <span className="font-mono text-mono-sm tabular-nums opacity-70">
                {option.count}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  let label;
  let count;
  if (drill.theme === "NONE") {
    label = "NONE · neutral";
    count = counts?.review_count;
  } else if (!drill.theme) {
    label = `${sentimentLabel(drill.sentiment)} mentions`;
    count = counts?.review_count ?? counts?.[drill.sentiment];
  } else {
    label = sentimentLabel(drill.sentiment);
    count = counts?.[drill.sentiment] ?? counts?.review_count;
  }

  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container px-2.5 py-1 text-label-lg text-muted-foreground">
      {label}
      {count != null && (
        <span className="font-mono text-mono-sm tabular-nums text-foreground">
          {count}
        </span>
      )}
    </span>
  );
}

export default function ReviewDrawer({
  open,
  drill,
  filters,
  summary,
  data,
  loading,
  error,
  onClose,
  onSentiment,
  onPage,
  onRetry,
}) {
  // Keep the last drill-mounted sheet so Radix can play its close animation.
  const [renderedDrill, setRenderedDrill] = useState(drill);
  useEffect(() => {
    if (drill) setRenderedDrill(drill);
  }, [drill]);

  const activeDrill = drill || renderedDrill;
  if (!activeDrill) return null;

  const counts = countsFor(activeDrill, summary);
  const title = titleFor(activeDrill);
  const subtitle = subtitleFor(activeDrill, filters, data);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-l border-outline-variant bg-surface-container-lowest p-0 sm:max-w-[540px]"
      >
        <SheetHeader className="space-y-1 border-b border-outline-variant px-5 py-4 pr-12 text-left">
          <span className="text-label-sm text-primary">
            {activeDrill.theme && activeDrill.theme !== "NONE"
              ? "Theme drill-down"
              : "Review drill-down"}
          </span>
          <SheetTitle className="break-words text-headline-md">{title}</SheetTitle>
          <SheetDescription className="text-body-sm">
            {subtitle}
          </SheetDescription>
        </SheetHeader>

        <div className="border-b border-outline-variant bg-surface-container-low px-5 py-3">
          <SentimentControl
            drill={activeDrill}
            counts={counts}
            onSentiment={onSentiment}
          />
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
          {error ? (
            <div className="rounded-md border border-error/40 bg-error-container px-4 py-6 text-center text-on-error-container">
              <p className="text-title-md">Could not load reviews</p>
              <p className="mt-1 text-body-sm opacity-90">{error}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="mt-3 gap-1.5 border-current bg-transparent text-current hover:bg-black/5 hover:text-current dark:hover:bg-white/10"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : !data ? (
            <div className="flex flex-col gap-2" aria-label="Loading reviews">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="rounded-md border border-outline-variant bg-surface-container-lowest p-3.5"
                >
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="mt-3 h-4 w-full" />
                  <Skeleton className="mt-1.5 h-4 w-5/6" />
                  <div className="mt-3 flex gap-1.5">
                    <Skeleton className="h-5 w-24 rounded-full" />
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                </div>
              ))}
              <span className="sr-only">Loading reviews…</span>
            </div>
          ) : data.reviews.length === 0 ? (
            <div className="rounded-md border border-dashed border-outline-variant bg-surface-container-low px-4 py-10 text-center">
              <SearchX
                className="mx-auto size-7 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="mt-2 text-title-md">No reviews match this view</p>
              <p className="mt-1 text-body-sm text-muted-foreground">
                Try another sentiment or clear a dashboard filter.
              </p>
            </div>
          ) : (
            <div
              className={cn(
                "flex flex-col gap-2 transition-opacity",
                loading && "opacity-60"
              )}
            >
              {data.reviews.map((review) => (
                <ReviewCard
                  key={review.review_id}
                  review={review}
                  drill={activeDrill}
                />
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-outline-variant bg-surface-container-low px-5 py-3">
          {data ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">
                Page {data.page} of {data.pages} ·{" "}
                {plural(data.total, "review")} ({data.page_size}/page)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={data.page <= 1 || loading}
                  onClick={() => onPage(data.page - 1)}
                  className="gap-1 border-outline-variant bg-surface-container-lowest"
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={data.page >= data.pages || loading}
                  onClick={() => onPage(data.page + 1)}
                  className="gap-1 border-outline-variant bg-surface-container-lowest"
                >
                  Next
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : (
            <span className="text-body-sm text-muted-foreground">
              Loading reviews…
            </span>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
