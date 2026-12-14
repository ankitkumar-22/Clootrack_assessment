const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatDate(iso) {
  if (!iso) return "Undated";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatMonth(ym) {
  if (!ym) return "";
  const [year, month] = ym.split("-").map(Number);
  if (!year || !month) return ym;
  return `${MONTHS[month - 1]} ${year}`;
}

export function platformLabel(platform) {
  if (!platform) return "Unknown";
  const value = platform.toLowerCase();
  if (value === "ios") return "iOS";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function percent(part, whole) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

export function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many || `${one}s`}`;
}

export function sentimentLabel(sentiment) {
  if (!sentiment) return "All";
  return sentiment.charAt(0).toUpperCase() + sentiment.slice(1);
}

export function importSummary(result, fileName) {
  const parts = [];
  if (result.imported) parts.push(`${result.imported} new`);
  if (result.updated) parts.push(`${result.updated} updated`);
  if (result.skipped) parts.push(`${result.skipped} skipped`);

  let text = `Imported ${fileName}: ${parts.join(", ") || "no rows"}.`;
  if (result.warnings && result.warnings.length) {
    text += ` Warnings: ${result.warnings.join("; ")}`;
  }
  return text;
}

export function filterSummary(filters, monthOverride) {
  const parts = [];
  if (monthOverride || filters.month) parts.push(formatMonth(monthOverride || filters.month));
  if (filters.city) parts.push(filters.city);
  if (filters.platform) parts.push(platformLabel(filters.platform));
  return parts.length ? parts.join(" · ") : "All reviews";
}
