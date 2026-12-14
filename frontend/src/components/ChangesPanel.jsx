import { RefreshCw, TrendingDown, TrendingUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatMonth } from "@/format";

function ChangeGroup({
  title,
  tone,
  badge,
  rows,
  emptyText,
  latestMonth,
  onSelectTheme,
}) {
  return (
    <section className="flex flex-col gap-3 rounded-md border border-outline-variant bg-surface-container-lowest p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-title-md">
          {tone === "bad" ? (
            <TrendingUp className="size-4 text-error" aria-hidden="true" />
          ) : (
            <TrendingDown className="size-4 text-positive" aria-hidden="true" />
          )}
          {title}
        </h3>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-label-sm",
            tone === "bad"
              ? "bg-error-container text-on-error-container"
              : "bg-positive-container text-on-positive-container"
          )}
        >
          {badge}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-sm bg-surface-container-low px-3 py-4 text-body-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((row) => (
            <button
              key={row.theme}
              type="button"
              onClick={() => onSelectTheme(row)}
              className="flex w-full flex-wrap items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-low p-3 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              title={`Read negative reviews about ${row.theme} in ${formatMonth(latestMonth)}`}
            >
              <span className="min-w-0">
                <span className="block text-title-md">{row.theme}</span>
                <span className="block text-body-sm tabular-nums text-muted-foreground">
                  {row.latest_share}% ({row.latest_negative}) vs{" "}
                  {row.previous_share}% ({row.previous_negative})
                </span>
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-1 font-mono text-mono-sm font-semibold tabular-nums",
                  tone === "bad"
                    ? "bg-error-container text-on-error-container"
                    : "bg-positive-container text-on-positive-container"
                )}
              >
                {row.delta_pp > 0 ? "+" : ""}
                {row.delta_pp.toFixed(1)} pp
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export default function ChangesPanel({
  data,
  error,
  loading,
  onSelectTheme,
  onRetry,
}) {
  if (error) {
    return (
      <div className="rounded-md border border-error/40 bg-error-container px-4 py-6 text-center text-on-error-container">
        <p className="text-title-md">Could not load what changed</p>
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
    );
  }

  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {[0, 1].map((item) => (
          <div
            key={item}
            className="rounded-md border border-outline-variant bg-surface-container-lowest p-4"
          >
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-2 h-4 w-full" />
            <Skeleton className="mt-4 h-14 w-full" />
            <Skeleton className="mt-2 h-14 w-full" />
            <Skeleton className="mt-2 h-14 w-full" />
          </div>
        ))}
        {loading && <span className="sr-only">Loading changes…</span>}
      </div>
    );
  }

  if (!data.has_comparison) {
    return (
      <div className="rounded-md border border-outline-variant bg-surface-container-lowest p-6 text-center">
        <p className="text-headline-md">Nothing to compare yet</p>
        <p className="mx-auto mt-1 max-w-xl text-body-sm text-muted-foreground">
          {data.message ||
            "At least two months of dated reviews are needed to compare what changed."}
        </p>
        {data.latest_month && (
          <p className="mt-2 font-mono text-mono-sm text-muted-foreground">
            Latest month in the data: {formatMonth(data.latest_month)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md border border-outline-variant bg-surface-container-low p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-headline-md">
              {formatMonth(data.latest_month)} vs {formatMonth(data.previous_month)}
            </h2>
            <p className="text-body-sm text-muted-foreground">
              Share of labeled reviews complaining about each theme, in percentage
              points. City and platform filters apply; the Month filter is ignored
              here.
            </p>
          </div>
          <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">
            {formatMonth(data.previous_month)}: {data.previous_labeled} labeled ·{" "}
            {formatMonth(data.latest_month)}: {data.latest_labeled} labeled
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <ChangeGroup
          title="Biggest complaint rises"
          tone="bad"
          badge="Top 5 rises"
          rows={data.rises || []}
          emptyText="No theme's negative share rose between these two months."
          latestMonth={data.latest_month}
          onSelectTheme={onSelectTheme}
        />
        <ChangeGroup
          title="Biggest complaint falls"
          tone="good"
          badge="Top 5 falls"
          rows={data.falls || []}
          emptyText="No theme's negative share fell between these two months."
          latestMonth={data.latest_month}
          onSelectTheme={onSelectTheme}
        />
      </div>

      <p className="text-body-sm text-muted-foreground">
        Click a theme to read its negative reviews from{" "}
        {formatMonth(data.latest_month)}.
      </p>
    </div>
  );
}
