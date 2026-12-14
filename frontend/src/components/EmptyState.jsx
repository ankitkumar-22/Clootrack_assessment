import { useState } from "react";
import { FileUp, FolderOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    label: "Step 1 · POST /api/import",
    title: "Save to PostgreSQL",
    body: "Rows are validated and queued as pending immediately.",
  },
  {
    label: "Step 2 · Background worker",
    title: "Discover & label",
    body: "Finds themes without a hard-coded list and labels batches of 30.",
  },
  {
    label: "Step 3 · Dashboard & CSV",
    title: "Explore & export",
    body: "Drill into negative reviews and download labels.csv.",
  },
];

export default function EmptyState({ onOpenUpload, onDropFile }) {
  const [dragging, setDragging] = useState(false);

  return (
    <section
      className="flex flex-col items-center gap-5 rounded-md border border-outline-variant bg-surface-container-lowest p-6 text-center sm:p-8"
      aria-labelledby="empty-title"
    >
      <div
        className="flex size-12 items-center justify-center rounded-full border border-outline-variant bg-surface-container text-primary"
        aria-hidden="true"
      >
        <FileUp className="size-6" />
      </div>

      <div className="max-w-xl space-y-1">
        <h2 id="empty-title" className="text-headline-lg text-balance">
          Import your Zesto reviews CSV
        </h2>
        <p className="text-body-md text-muted-foreground text-pretty">
          Upload up to 1,000 app-store reviews. The background worker will
          discover themes, sub-themes and per-theme sentiment automatically — no
          theme list to configure.
        </p>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files && event.dataTransfer.files[0];
          if (file) onDropFile(file);
        }}
        className={cn(
          "flex w-full max-w-xl flex-col items-center gap-3 rounded-md border border-dashed p-6 transition-colors",
          dragging
            ? "border-primary bg-primary/5"
            : "border-outline bg-surface-container-low"
        )}
      >
        <p className="text-body-sm">
          Drag and drop <code className="font-mono">reviews.csv</code> here, or
          browse from your computer
        </p>
        <Button type="button" onClick={onOpenUpload} className="gap-2">
          <FolderOpen className="size-4" aria-hidden="true" />
          Choose CSV file
        </Button>
        <p className="font-mono text-mono-sm text-muted-foreground">
          Required columns: review_id, date, city, platform, rating, review_text
        </p>
      </div>

      <div className="grid w-full max-w-2xl grid-cols-1 gap-4 border-t border-outline-variant pt-5 text-left md:grid-cols-3">
        {STEPS.map((step) => (
          <div key={step.label} className="flex flex-col gap-1">
            <span className="text-label-sm text-primary">{step.label}</span>
            <h3 className="text-title-md">{step.title}</h3>
            <p className="text-body-sm text-muted-foreground">{step.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
