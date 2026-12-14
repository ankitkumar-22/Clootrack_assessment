import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatMonth, platformLabel, plural } from "@/format";

const ALL = "all";

function FilterSelect({ id, label, value, onChange, placeholder, options, disabled }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label-sm text-muted-foreground">
        {label}
      </label>
      <Select
        value={value || ALL}
        onValueChange={(next) => onChange(next === ALL ? "" : next)}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          className="h-9 w-full rounded-sm border-outline-variant bg-surface-container-lowest text-body-sm"
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{placeholder}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function phaseFor(status, statusError, total) {
  if (!status) {
    return statusError
      ? { label: "Offline", className: "bg-error-container text-on-error-container" }
      : { label: "Connecting", className: "bg-surface-container text-muted-foreground" };
  }
  if (!status.llm_configured && status.pending > 0) {
    return { label: "Idle", className: "bg-warning-container text-on-warning-container" };
  }
  if (status.error) {
    return { label: "Error", className: "bg-error-container text-on-error-container" };
  }
  if (status.pending > 0) {
    return { label: "Working", className: "bg-warning-container text-on-warning-container" };
  }
  if (total === 0) {
    return status.llm_configured
      ? { label: "Empty", className: "bg-surface-container text-muted-foreground" }
      : { label: "Idle", className: "bg-warning-container text-on-warning-container" };
  }
  if (!status.llm_configured) {
    return { label: "No key", className: "bg-warning-container text-on-warning-container" };
  }
  return { label: "Ready", className: "bg-positive-container text-on-positive-container" };
}

export default function FilterRail({
  summary,
  status,
  statusError,
  filters,
  onFilterChange,
  onClearFilters,
  onSelectNone,
  onRetryFailed,
}) {
  const options = summary.filters || { cities: [], platforms: [], months: [] };
  const total = status?.total ?? summary.totals.reviews;
  const processed = status?.processed ?? summary.totals.processed;
  const pending = status?.pending ?? summary.totals.pending;
  const failed = status?.failed ?? summary.totals.failed;
  const noContent = summary.totals.no_content;
  const locked = total === 0;
  const anyFilter = Boolean(filters.city || filters.platform || filters.month);
  const pct = total ? Math.round((processed / total) * 100) : 0;
  const phase = phaseFor(status, statusError, total);

  const cityOptions = (options.cities || []).map((city) => ({
    value: city,
    label: city,
  }));
  const platformOptions = (options.platforms || []).map((platform) => ({
    value: platform,
    label: platformLabel(platform),
  }));
  const monthOptions = [...(options.months || [])]
    .sort()
    .reverse()
    .map((month) => ({ value: month, label: formatMonth(month) }));

  const progressColor =
    pending > 0
      ? "bg-primary"
      : processed > 0
        ? "bg-positive"
        : "bg-muted-foreground/50";

  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-[88px]">
      <section
        className="rounded-md border border-outline-variant bg-surface-container-lowest p-4"
        aria-label="Dashboard filters"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-title-md">Filters</h2>
          {locked ? (
            <span className="text-label-sm text-muted-foreground">Locked</span>
          ) : anyFilter ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="text-label-sm text-primary hover:underline"
            >
              Reset all
            </button>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <FilterSelect
            id="filter-city"
            label="City"
            value={filters.city}
            onChange={(city) => onFilterChange({ ...filters, city })}
            placeholder="All cities"
            options={cityOptions}
            disabled={locked}
          />
          <FilterSelect
            id="filter-platform"
            label="Platform"
            value={filters.platform}
            onChange={(platform) => onFilterChange({ ...filters, platform })}
            placeholder="All platforms"
            options={platformOptions}
            disabled={locked}
          />
          <FilterSelect
            id="filter-month"
            label="Month"
            value={filters.month}
            onChange={(month) => onFilterChange({ ...filters, month })}
            placeholder="All months"
            options={monthOptions}
            disabled={locked}
          />
        </div>
      </section>

      <section
        className="rounded-md border border-outline-variant bg-surface-container-lowest p-4"
        aria-label="Pipeline status"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-title-md">Pipeline status</h2>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-label-sm",
              phase.className
            )}
          >
            {phase.label}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-body-sm text-muted-foreground">Processed</span>
            <span className="font-mono text-mono-sm tabular-nums">
              {processed} / {total}
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-surface-container"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label="Reviews processed"
          >
            <div
              className={cn("h-full rounded-full transition-all", progressColor)}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-1.5 border-t border-outline-variant pt-3">
          <div className="flex items-center justify-between">
            <span className="text-body-sm text-muted-foreground">LLM key</span>
            <span
              className={cn(
                "font-mono text-mono-sm",
                status?.llm_configured ? "text-positive" : "text-warning"
              )}
            >
              {status ? (status.llm_configured ? "Configured" : "Missing") : "…"}
            </span>
          </div>

          {pending > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-muted-foreground">Pending</span>
              <span className="font-mono text-mono-sm tabular-nums">
                {plural(pending, "review")}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-body-sm text-muted-foreground">
              No content (NONE)
            </span>
            {noContent > 0 ? (
              <button
                type="button"
                onClick={onSelectNone}
                className="font-mono text-mono-sm tabular-nums text-primary hover:underline"
              >
                {plural(noContent, "review")}
              </button>
            ) : (
              <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">
                0
              </span>
            )}
          </div>

          {failed > 0 && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-sm text-muted-foreground">Failed</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRetryFailed}
                className="h-auto gap-1 px-1 py-0 text-mono-sm text-error hover:text-error"
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {failed} · retry
                </span>
              </Button>
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}
