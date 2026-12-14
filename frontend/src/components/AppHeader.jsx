import {
  Download,
  Hourglass,
  Moon,
  RefreshCw,
  Sun,
  Upload,
  UtensilsCrossed,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { formatMonth, plural } from "@/format";

function headerSubtitle(status, summary, statusError) {
  if (statusError) return "App-store theme intelligence · API unreachable";
  if (!status) return "App-store theme intelligence";
  if (status.total === 0) {
    return "App-store theme intelligence · Waiting for CSV import";
  }
  if (!status.llm_configured && status.pending > 0) {
    return "App-store theme intelligence · Waiting for LLM key";
  }
  if (status.pending > 0) {
    return "App-store theme intelligence · Labeling in progress";
  }
  if (status.error) {
    return "App-store theme intelligence · Needs attention";
  }
  const months = summary?.filters?.months || [];
  const latest = months[months.length - 1];
  return latest
    ? `App-store theme intelligence · Data through ${formatMonth(latest)}`
    : "App-store theme intelligence";
}

export default function AppHeader({
  status,
  summary,
  statusError,
  onUpload,
  onRetryFailed,
  onExport,
  exporting,
  retrying,
}) {
  const { theme, toggleTheme } = useTheme();

  const total = status?.total ?? summary?.totals?.reviews ?? 0;
  const pending = status?.pending ?? 0;
  const processed = status?.processed ?? 0;
  const failed = status?.failed ?? 0;
  const exportBlocked = pending > 0;
  const exportDisabled = exporting || !status || total === 0 || exportBlocked;

  const exportLabel =
    pending > 0
      ? `Exporting (${processed}/${total})`
      : "Export labels.csv";
  const exportTitle =
    pending > 0
      ? `${pending} reviews are still being labeled. Export unlocks when processing finishes.`
      : !status
        ? "Waiting for the API to report status."
        : total === 0
          ? "Import reviews before exporting labels."
          : "Download labels.csv (one row per review and theme).";

  const dotClass = statusError
    ? "bg-error"
    : !status?.llm_configured && pending > 0
      ? "bg-warning"
      : status?.error
        ? "bg-error"
        : pending > 0
          ? "animate-pulse bg-warning"
          : total > 0
            ? "bg-positive"
            : "bg-outline";

  return (
    <header className="sticky top-0 z-30 border-b border-outline-variant bg-surface-container-lowest/95 backdrop-blur supports-[backdrop-filter]:bg-surface-container-lowest/85">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            <UtensilsCrossed className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-headline-md">Zesto Review Insights</h1>
              <Badge
                variant="outline"
                className="gap-1.5 rounded-full border-outline-variant bg-surface-container px-2.5 py-0.5 text-foreground shadow-none"
                role="status"
                aria-live="polite"
              >
                <span
                  className={cn("size-2 shrink-0 rounded-full", dotClass)}
                  aria-hidden="true"
                />
                <span className="text-label-sm tabular-nums">
                  {status ? plural(total, "review") : "…"}
                </span>
              </Badge>
            </div>
            <p className="hidden text-body-sm text-muted-foreground sm:block">
              {headerSubtitle(status, summary, statusError)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {failed > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetryFailed}
              disabled={retrying}
              title={`${failed} ${failed === 1 ? "review" : "reviews"} could not be labeled. Requeue them.`}
              className="gap-1.5 border-error/40 bg-error-container text-on-error-container hover:bg-error-container/80 hover:text-on-error-container"
            >
              <RefreshCw
                className={cn("size-4", retrying && "animate-spin")}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">
                {retrying ? "Retrying…" : `Retry failed (${failed})`}
              </span>
              <span className="sm:hidden">Retry</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExport}
            disabled={exportDisabled}
            title={exportTitle}
            className="gap-1.5 border-outline-variant bg-surface-container-lowest"
          >
            {pending > 0 ? (
              <Hourglass className="size-4" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{exportLabel}</span>
            <span className="md:hidden">Export</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            className="text-muted-foreground hover:text-foreground"
          >
            {theme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </Button>

          <Button
            type="button"
            onClick={onUpload}
            className="gap-2"
            title="Import a CSV of app-store reviews"
          >
            <Upload className="size-4" aria-hidden="true" />
            Upload CSV
          </Button>
        </div>
      </div>
    </header>
  );
}
