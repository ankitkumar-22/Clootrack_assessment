import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  FileText,
  FolderOpen,
  Loader2,
  Upload,
  UploadCloud,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const REQUIRED_COLUMNS = "review_id, date, city, platform, rating, review_text";

function formatBytes(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function UploadDialog({
  open,
  onClose,
  onUpload,
  uploading,
  error,
  initialFile,
}) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(initialFile || null);
    setLocalError(null);
    setDragging(false);
  }, [open, initialFile]);

  const acceptFile = (candidate) => {
    if (!candidate) return;
    const looksCsv =
      /\.csv$/i.test(candidate.name) || candidate.type === "text/csv";
    if (!looksCsv) {
      setLocalError("Choose a .csv file. Other file types cannot be imported.");
      return;
    }
    setLocalError(null);
    setFile(candidate);
  };

  const drop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (uploading) return;
    acceptFile(event.dataTransfer.files && event.dataTransfer.files[0]);
  };

  const submit = () => {
    if (!file || uploading) return;
    onUpload(file);
  };

  const shownError = localError || error;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !uploading) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-xl gap-4 overflow-y-auto rounded-md border-outline-variant bg-surface-container-lowest p-5 sm:rounded-md sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-headline-md">Upload reviews CSV</DialogTitle>
          <DialogDescription className="text-body-sm">
            Upsert up to 1,000 rows by <code className="font-mono">review_id</code>.
            Existing rows are updated; a bad date or rating is stored blank instead
            of dropping the row.
          </DialogDescription>
        </DialogHeader>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!uploading) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={cn(
            "flex flex-col items-center gap-3 rounded-md border border-dashed p-6 text-center transition-colors",
            dragging
              ? "border-primary bg-primary/5"
              : "border-outline bg-surface-container-low"
          )}
        >
          <UploadCloud className="size-7 text-primary" aria-hidden="true" />
          <p className="text-body-sm">
            Drag and drop <code className="font-mono">reviews.csv</code> here, or
            browse from your computer
          </p>
          <input
            ref={inputRef}
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => {
              acceptFile(event.target.files && event.target.files[0]);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => inputRef.current && inputRef.current.click()}
            className="gap-2 border-outline-variant bg-surface-container-lowest"
          >
            <FolderOpen className="size-4" aria-hidden="true" />
            Choose CSV file
          </Button>
          <p className="font-mono text-label-sm text-muted-foreground">
            Required columns: {REQUIRED_COLUMNS}
          </p>
        </div>

        {file && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-outline-variant bg-surface-container-low p-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-body-sm font-medium">{file.name}</p>
                <p className="font-mono text-label-sm text-muted-foreground">
                  {formatBytes(file.size)}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={uploading}
              onClick={() => setFile(null)}
              aria-label="Remove selected file"
              className="size-8 shrink-0"
            >
              <X className="size-4" />
            </Button>
          </div>
        )}

        {shownError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-error/40 bg-error-container px-3 py-2 text-body-sm text-on-error-container"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{shownError}</span>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={uploading}
            className="border-outline-variant bg-surface-container-lowest"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={submit}
            disabled={!file || uploading}
            className="gap-2"
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-4" aria-hidden="true" />
            )}
            {uploading ? "Importing…" : "Import CSV"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
