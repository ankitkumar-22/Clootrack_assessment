function query(params) {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}

function messageFrom(data, status) {
  if (data && typeof data === "object") {
    return data.error || data.detail || data.message || null;
  }
  if (typeof data === "string") {
    const text = data.trim();
    if (!text) return null;
    // A proxy or Django debug page can return HTML; show a short readable line.
    const plain = text.startsWith("<")
      ? text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      : text;
    return plain.slice(0, 300) || `Request failed (${status})`;
  }
  return null;
}

async function parse(response) {
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message =
      messageFrom(data, response.status) ||
      `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

async function fetchWithNetworkMessage(path, options) {
  try {
    return await fetch(path, options);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error(
      "Could not reach the API. Check that the backend is running and try again."
    );
  }
}

async function request(path, { signal, method = "GET", body } = {}) {
  const response = await fetchWithNetworkMessage(path, {
    method,
    body,
    signal,
    headers: { Accept: "application/json" },
  });
  return parse(response);
}

export const api = {
  status: (options) => request("/api/status", options),

  summary: (filters, options) =>
    request(`/api/summary${query(filters)}`, options),

  changes: (filters, options) =>
    request(
      `/api/changes${query({ city: filters.city, platform: filters.platform })}`,
      options
    ),

  reviews: (params, options) =>
    request(`/api/reviews${query(params)}`, options),

  retry: () => request("/api/retry", { method: "POST" }),

  importCsv: (file) => {
    const body = new FormData();
    body.append("file", file);
    return request("/api/import", { method: "POST", body });
  },

  /**
   * The export endpoint is deliberately weird: 200 is a CSV, 202 means the
   * worker is still labeling, and 503 carries a JSON error. Returning the
   * status lets the UI explain each case instead of downloading an error page.
   */
  exportLabels: async () => {
    const response = await fetchWithNetworkMessage("/api/export/labels.csv", {
      headers: { Accept: "text/csv, application/json" },
    });

    if (response.status === 202) {
      return { kind: "pending", data: await parse(response) };
    }
    if (!response.ok) {
      // parse() throws an Error with the server's message.
      await parse(response);
    }
    return { kind: "file", blob: await response.blob() };
  },
};

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
