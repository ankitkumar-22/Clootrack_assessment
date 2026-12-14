import {
  AlertTriangle,
  CheckCircle2,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  WifiOff,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const TONES = {
  info: "border-outline-variant bg-surface-container-lowest text-foreground",
  success: "border-positive/30 bg-positive-container text-on-positive-container",
  warning: "border-warning/40 bg-warning-container text-on-warning-container",
  error: "border-error/40 bg-error-container text-on-error-container",
};

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertTriangle,
};

function Banner({
  tone = "info",
  icon,
  title,
  children,
  action,
  onDismiss,
  role,
}) {
  const Icon = icon || ICONS[tone];
  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-start justify-between gap-3 rounded-md border px-4 py-3",
        TONES[tone]
      )}
      role={role || (tone === "error" ? "alert" : "status")}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          {title && (
            <p className="text-title-md leading-snug">{title}</p>
          )}
          {children && (
            <div className="text-body-sm leading-relaxed opacity-90">
              {children}
            </div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="rounded-sm p-1 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function RetryButton({ onClick, children = "Retry" }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      className="h-8 gap-1.5 border-current bg-transparent text-current hover:bg-black/5 hover:text-current dark:hover:bg-white/10"
    >
      <RefreshCw className="size-3.5" aria-hidden="true" />
      {children}
    </Button>
  );
}

export default function Banners({
  status,
  statusError,
  summaryError,
  actionMessage,
  onRetryFailed,
  onRetryLoad,
  onDismissAction,
}) {
  const banners = [];
  const pending = status?.pending ?? 0;
  const processed = status?.processed ?? 0;
  const total = status?.total ?? 0;
  const failed = status?.failed ?? 0;
  const noKey = Boolean(status && !status.llm_configured);
  const pct = total ? Math.round((processed / total) * 100) : 0;

  if (statusError) {
    banners.push(
      <Banner
        key="status-error"
        tone="error"
        icon={WifiOff}
        title="Could not reach the API"
        action={<RetryButton onClick={onRetryLoad}>Retry connection</RetryButton>}
        role="alert"
      >
        {statusError}
      </Banner>
    );
  }

  if (noKey) {
    banners.push(
      <Banner
        key="no-key"
        tone="warning"
        icon={KeyRound}
        title="No LLM key configured"
      >
        Set <code className="font-mono">GEMINI_API_KEY</code> in{" "}
        <code className="font-mono">.env</code> and restart the backend and
        worker. Importing still works, but reviews stay pending until a key is
        available.
      </Banner>
    );
  } else if (status?.error) {
    banners.push(
      <Banner
        key="labeling-error"
        tone="error"
        title="Labeling needs attention"
        action={
          failed > 0 ? (
            <RetryButton onClick={onRetryFailed}>
              Retry {failed} failed
            </RetryButton>
          ) : null
        }
        role="alert"
      >
        {status.error}
      </Banner>
    );
  }

  if (!noKey && !status?.error && pending > 0) {
    banners.push(
      <div
        key="progress"
        className="w-full rounded-md border border-outline-variant bg-surface-container-lowest p-4"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Loader2
              className="mt-0.5 size-5 shrink-0 animate-spin text-primary"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-0.5">
              <p className="text-title-md leading-snug tabular-nums">
                Labeling {processed} of {total} reviews…
              </p>
              <p className="text-body-sm text-muted-foreground">
                Themes appear as each batch finishes. Export unlocks automatically
                once every review is processed.
              </p>
            </div>
          </div>
          <span className="font-mono text-mono-sm tabular-nums text-primary">
            {pct}% complete
          </span>
        </div>
        <Progress
          value={pct}
          className="mt-3 h-2 bg-surface-container [&>div]:bg-primary"
          aria-label="Labeling progress"
        />
      </div>
    );
  }

  if (failed > 0 && !status?.error) {
    banners.push(
      <Banner
        key="failed"
        tone="warning"
        title={`${failed} ${failed === 1 ? "review could" : "reviews could"} not be labeled`}
        action={
          <RetryButton onClick={onRetryFailed}>
            Retry failed
          </RetryButton>
        }
      >
        Failed reviews are left out of the export. Retry them or check the worker
        logs for the underlying error.
      </Banner>
    );
  }

  if (summaryError) {
    banners.push(
      <Banner
        key="summary-error"
        tone="warning"
        title="Could not refresh dashboard data"
        action={<RetryButton onClick={onRetryLoad}>Refresh</RetryButton>}
      >
        {summaryError}. Showing the last successful load.
      </Banner>
    );
  }

  if (actionMessage) {
    banners.push(
      <Banner
        key="action"
        tone={actionMessage.kind || "info"}
        title={actionMessage.title}
        onDismiss={onDismissAction}
      >
        {actionMessage.text}
      </Banner>
    );
  }

  if (!banners.length) return null;
  return <div className="flex flex-col gap-2">{banners}</div>;
}
