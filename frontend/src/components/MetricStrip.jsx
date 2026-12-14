import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { plural } from "@/format";

function Tile({ label, value, sub, tone, onClick, hint }) {
  const content = (
    <>
      <span className="text-label-sm text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-headline-lg tabular-nums",
          tone === "negative" && "text-error",
          tone === "positive" && "text-positive"
        )}
      >
        {value}
      </span>
      <span
        className={cn(
          "flex items-center gap-1 text-body-sm",
          hint ? "text-primary" : "text-muted-foreground"
        )}
      >
        {sub}
        {hint && <ArrowRight className="size-3.5" aria-hidden="true" />}
      </span>
    </>
  );

  const className =
    "flex min-w-0 flex-col gap-0.5 rounded-md border border-outline-variant bg-surface-container-lowest p-4 text-left";

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          className,
          "transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        )}
      >
        {content}
      </button>
    );
  }

  return <div className={className}>{content}</div>;
}

export default function MetricStrip({ totals, onSelectNone, onSelectMentions }) {
  const progressLabel =
    totals.failed > 0
      ? `${totals.processed} labeled · ${totals.failed} failed`
      : totals.pending > 0
        ? `${totals.processed} labeled · ${totals.pending} pending`
        : `${totals.processed} labeled`;

  return (
    <section
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      aria-label="Key metrics"
    >
      <Tile
        label="Reviews in view"
        value={totals.reviews}
        sub={progressLabel}
      />
      <Tile
        label="Mentioning negative"
        value={totals.negative}
        sub="distinct reviews · inspect"
        tone="negative"
        onClick={() => onSelectMentions("negative")}
      />
      <Tile
        label="Mentioning positive"
        value={totals.positive}
        sub="distinct reviews · inspect"
        tone="positive"
        onClick={() => onSelectMentions("positive")}
      />
      <Tile
        label="No content (NONE)"
        value={totals.no_content}
        sub={
          totals.no_content > 0
            ? `Inspect ${plural(totals.no_content, "review")}`
            : "Nothing to inspect"
        }
        hint={totals.no_content > 0}
        onClick={totals.no_content > 0 ? onSelectNone : undefined}
      />
    </section>
  );
}
