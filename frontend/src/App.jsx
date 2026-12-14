import { useEffect, useState } from "react";
import { AlertTriangle, LayoutGrid, RefreshCw, TrendingUp } from "lucide-react";

import { api, downloadBlob } from "./api.js";
import { importSummary, plural } from "./format.js";
import AppHeader from "./components/AppHeader.jsx";
import Banners from "./components/Banners.jsx";
import ChangesPanel from "./components/ChangesPanel.jsx";
import EmptyState from "./components/EmptyState.jsx";
import FilterRail from "./components/FilterRail.jsx";
import MetricStrip from "./components/MetricStrip.jsx";
import ReviewDrawer from "./components/ReviewDrawer.jsx";
import ThemeList from "./components/ThemeList.jsx";
import UploadDialog from "./components/UploadDialog.jsx";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const EMPTY_FILTERS = { city: "", platform: "", month: "" };

function LoadingDashboard() {
  return (
    <div
      className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[264px_minmax(0,1fr)]"
      aria-busy="true"
    >
      <div className="flex flex-col gap-4">
        <Skeleton className="h-52 w-full rounded-md" />
        <Skeleton className="h-44 w-full rounded-md" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-24 w-full rounded-md" />
          ))}
        </div>
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-44 w-full rounded-md" />
        <Skeleton className="h-44 w-full rounded-md" />
        <span className="sr-only">Loading dashboard…</span>
      </div>
    </div>
  );
}

function ErrorCard({ message, onRetry }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-3 rounded-md border border-error/40 bg-error-container px-6 py-10 text-center text-on-error-container">
      <AlertTriangle className="size-7" aria-hidden="true" />
      <h2 className="text-headline-md">Could not load the dashboard</h2>
      <p className="text-body-sm opacity-90">{message}</p>
      <Button
        type="button"
        variant="outline"
        onClick={onRetry}
        className="mt-1 gap-2 border-current bg-transparent text-current hover:bg-black/5 hover:text-current dark:hover:bg-white/10"
      >
        <RefreshCw className="size-4" aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}

function NoMatches({ hasFilters, onClear, onRefresh }) {
  return (
    <div className="rounded-md border border-outline-variant bg-surface-container-lowest px-6 py-10 text-center">
      <h2 className="text-headline-md">No reviews match these filters</h2>
      <p className="mx-auto mt-1 max-w-lg text-body-sm text-muted-foreground">
        {hasFilters
          ? "Try widening the city, platform or month filter."
          : "The dashboard is catching up with newly imported reviews. Refresh in a moment."}
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={hasFilters ? onClear : onRefresh}
        className="mt-3 gap-2 border-outline-variant bg-surface-container-lowest"
      >
        {hasFilters ? (
          "Clear filters"
        ) : (
          <>
            <RefreshCw className="size-4" aria-hidden="true" />
            Refresh
          </>
        )}
      </Button>
    </div>
  );
}

export default function App() {
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [changes, setChanges] = useState(null);
  const [changesError, setChangesError] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [activeTab, setActiveTab] = useState("themes");

  const [drill, setDrill] = useState(null);
  const [page, setPage] = useState(1);
  const [reviewsData, setReviewsData] = useState(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadInitialFile, setUploadInitialFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);

  const [reloadTick, setReloadTick] = useState(0);
  const reload = () => setReloadTick((tick) => tick + 1);

  // Poll progress every 3 seconds.
  useEffect(() => {
    let cancelled = false;
    let controller = null;

    async function poll() {
      controller?.abort();
      controller = new AbortController();
      try {
        const next = await api.status({ signal: controller.signal });
        if (cancelled) return;
        setStatus(next);
        setStatusError(null);
      } catch (error) {
        if (cancelled || error.name === "AbortError") return;
        setStatusError(error.message || "Network error");
      }
    }

    poll();
    const timer = window.setInterval(poll, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      controller?.abort();
    };
  }, [reloadTick]);

  const statusKey = status
    ? `${status.total}:${status.processed}:${status.pending}:${status.failed}:${status.error || ""}:${status.llm_configured}`
    : "none";

  // Summary and changes share the same city/platform/month filters.
  useEffect(() => {
    const controller = new AbortController();
    setLoadingSummary(true);

    (async () => {
      const [summaryResult, changesResult] = await Promise.allSettled([
        api.summary(filters, { signal: controller.signal }),
        api.changes(filters, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;

      if (summaryResult.status === "fulfilled") {
        setSummary(summaryResult.value);
        setSummaryError(null);
      } else {
        setSummaryError(
          summaryResult.reason?.message || "Could not load the dashboard."
        );
      }

      if (changesResult.status === "fulfilled") {
        setChanges(changesResult.value);
        setChangesError(null);
      } else {
        setChangesError(
          changesResult.reason?.message || "Could not load what changed."
        );
      }

      setLoadingSummary(false);
    })();

    return () => controller.abort();
  }, [filters.city, filters.platform, filters.month, statusKey, reloadTick]);

  // Drill-down reviews for the open drawer.
  useEffect(() => {
    if (!drill) {
      // Keep the last page around so the closing drawer does not flash skeletons.
      setReviewsLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setReviewsLoading(true);
    setReviewsError(null);

    api
      .reviews(
        {
          theme: drill.theme,
          sub_theme: drill.sub_theme,
          sentiment: drill.sentiment,
          city: filters.city,
          platform: filters.platform,
          month: drill.month || filters.month,
          page,
        },
        { signal: controller.signal }
      )
      .then((data) => {
        if (!controller.signal.aborted) setReviewsData(data);
      })
      .catch((error) => {
        if (controller.signal.aborted || error.name === "AbortError") return;
        setReviewsError(error.message || "Could not load reviews.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setReviewsLoading(false);
      });

    return () => controller.abort();
  }, [
    drill?.theme,
    drill?.sub_theme,
    drill?.sentiment,
    drill?.month,
    page,
    filters.city,
    filters.platform,
    filters.month,
    statusKey,
    reloadTick,
  ]);

  const updateFilters = (next) => {
    setFilters(next);
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const startDrill = (next) => {
    setReviewsData(null);
    setReviewsError(null);
    setDrill(next);
    setPage(1);
  };

  const openTheme = (theme) => {
    startDrill({ theme, sub_theme: "", sentiment: "" });
  };

  const openSub = (theme, subTheme) => {
    startDrill({ theme, sub_theme: subTheme, sentiment: "" });
  };

  const openNone = () => {
    const count = summary?.totals.no_content || 0;
    startDrill({
      theme: "NONE",
      sub_theme: "",
      sentiment: "",
      counts: { review_count: count },
    });
  };

  const openMentions = (sentiment) => {
    const count = summary ? summary.totals[sentiment] || 0 : 0;
    startDrill({
      theme: "",
      sub_theme: "",
      sentiment,
      counts: { review_count: count, [sentiment]: count },
      title:
        sentiment === "negative"
          ? "Reviews mentioning negative"
          : "Reviews mentioning positive",
    });
  };

  const openChangedTheme = (row) => {
    startDrill({
      theme: row.theme,
      sub_theme: "",
      sentiment: "negative",
      month: changes?.latest_month || null,
      counts: {
        review_count: row.latest_negative,
        negative: row.latest_negative,
      },
    });
  };

  const changeSentiment = (sentiment) => {
    setDrill((current) => (current ? { ...current, sentiment } : current));
    setPage(1);
  };

  const closeDrill = () => {
    setDrill(null);
    setPage(1);
  };

  const openUpload = (file = null) => {
    setUploadInitialFile(file || null);
    setUploadError(null);
    setUploadOpen(true);
  };

  const closeUpload = () => {
    if (uploading) return;
    setUploadOpen(false);
    setUploadInitialFile(null);
    setUploadError(null);
  };

  const handleUpload = async (file) => {
    if (uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      const result = await api.importCsv(file);
      setUploadOpen(false);
      setUploadInitialFile(null);
      setActionMessage({
        kind: "success",
        title: "CSV imported",
        text: importSummary(result, file.name),
      });
      reload();
    } catch (error) {
      setUploadError(error.message || "Import failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setActionMessage(null);
    try {
      const result = await api.exportLabels();
      if (result.kind === "file") {
        downloadBlob(result.blob, "labels.csv");
        setActionMessage({
          kind: "success",
          title: "Export ready",
          text: "Downloaded labels.csv.",
        });
      } else if (result.kind === "pending") {
        const processed = result.data?.processed ?? 0;
        const total = result.data?.total ?? 0;
        setActionMessage({
          kind: "info",
          title: "Still labeling",
          text: `${processed} of ${total} reviews are done. Export unlocks when processing finishes.`,
        });
      }
    } catch (error) {
      setActionMessage({
        kind: "error",
        title: "Export failed",
        text: error.message || "Could not export labels.",
      });
    } finally {
      setExporting(false);
    }
  };

  const handleRetryFailed = async () => {
    if (retrying) return;
    setRetrying(true);
    setActionMessage(null);
    try {
      const result = await api.retry();
      setActionMessage({
        kind: "success",
        title: "Retry queued",
        text: result.requeued
          ? `Requeued ${plural(result.requeued, "failed review")} for labeling.`
          : "There were no failed reviews to retry.",
      });
      reload();
    } catch (error) {
      setActionMessage({
        kind: "error",
        title: "Could not retry",
        text: error.message || "Could not requeue failed reviews.",
      });
    } finally {
      setRetrying(false);
    }
  };

  const anyFilter = Boolean(filters.city || filters.platform || filters.month);
  const globalTotal = status?.total ?? summary?.totals?.reviews ?? 0;
  const isEmptyDatabase =
    Boolean(summary) && globalTotal === 0 && !anyFilter;
  const noMatches =
    Boolean(summary) && !isEmptyDatabase && summary.totals.reviews === 0;
  const combinedError = summaryError || statusError;

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        status={status}
        summary={summary}
        statusError={statusError}
        onUpload={() => openUpload()}
        onRetryFailed={handleRetryFailed}
        onExport={handleExport}
        exporting={exporting}
        retrying={retrying}
      />

      <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6">
        {!summary && !combinedError ? (
          <LoadingDashboard />
        ) : !summary ? (
          <ErrorCard
            message={combinedError || "The API did not return a dashboard."}
            onRetry={reload}
          />
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[264px_minmax(0,1fr)]">
            <FilterRail
              summary={summary}
              status={status}
              statusError={statusError}
              filters={filters}
              onFilterChange={updateFilters}
              onClearFilters={clearFilters}
              onSelectNone={openNone}
              onRetryFailed={handleRetryFailed}
            />

            <div className="flex min-w-0 flex-col gap-4">
              <Banners
                status={status}
                statusError={statusError}
                summaryError={summaryError}
                actionMessage={actionMessage}
                onRetryFailed={handleRetryFailed}
                onRetryLoad={reload}
                onDismissAction={() => setActionMessage(null)}
              />

              {isEmptyDatabase ? (
                <EmptyState
                  onOpenUpload={() => openUpload()}
                  onDropFile={(file) => openUpload(file)}
                />
              ) : noMatches ? (
                <NoMatches
                  hasFilters={anyFilter}
                  onClear={clearFilters}
                  onRefresh={reload}
                />
              ) : (
                <>
                  <MetricStrip
                    totals={summary.totals}
                    onSelectNone={openNone}
                    onSelectMentions={openMentions}
                  />

                  <Tabs
                    value={activeTab}
                    onValueChange={setActiveTab}
                    className="flex flex-col gap-4"
                  >
                    <TabsList className="h-auto w-full justify-start gap-6 overflow-x-auto rounded-none border-b border-outline-variant bg-transparent p-0">
                      <TabsTrigger
                        value="themes"
                        className="gap-2 rounded-none border-b-2 border-transparent px-0 pb-2.5 pt-0 text-label-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:ring-offset-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                      >
                        <LayoutGrid className="size-4" aria-hidden="true" />
                        Themes &amp; Sub-themes
                      </TabsTrigger>
                      <TabsTrigger
                        value="changes"
                        className="gap-2 rounded-none border-b-2 border-transparent px-0 pb-2.5 pt-0 text-label-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:ring-offset-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                      >
                        <TrendingUp className="size-4" aria-hidden="true" />
                        What Changed
                      </TabsTrigger>
                    </TabsList>

                    <TabsContent value="themes" className="mt-0">
                      <ThemeList
                        themes={summary.themes}
                        noContent={summary.totals.no_content}
                        pending={status?.pending ?? summary.totals.pending}
                        loading={loadingSummary}
                        onSelectTheme={openTheme}
                        onSelectSub={openSub}
                        onSelectNone={openNone}
                      />
                    </TabsContent>

                    <TabsContent value="changes" className="mt-0">
                      <ChangesPanel
                        data={changes}
                        error={changesError}
                        loading={loadingSummary}
                        onSelectTheme={openChangedTheme}
                        onRetry={reload}
                      />
                    </TabsContent>
                  </Tabs>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      <ReviewDrawer
        open={Boolean(drill)}
        drill={drill}
        filters={filters}
        summary={summary}
        data={reviewsData}
        loading={reviewsLoading}
        error={reviewsError}
        onClose={closeDrill}
        onSentiment={changeSentiment}
        onPage={setPage}
        onRetry={reload}
      />

      <UploadDialog
        open={uploadOpen}
        onClose={closeUpload}
        onUpload={handleUpload}
        uploading={uploading}
        error={uploadError}
        initialFile={uploadInitialFile}
      />
    </div>
  );
}
