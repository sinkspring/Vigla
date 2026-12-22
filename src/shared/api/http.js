/**
 * A failed `fetchJson` call: which of the three failures it was, plus the URL
 * and, when the server answered, the status.
 */
class HttpError extends Error {
  /**
   * @param {"network" | "status" | "format"} kind
   * @param {string} message
   * @param {{ url: string, status?: number }} details
   */
  constructor(kind, message, { url, status }) {
    super(message);
    this.name = "HttpError";
    this.kind = kind;
    this.url = url;
    this.status = status;
  }
}

/**
 * Fetches a URL and returns the parsed JSON. Rejects with an `HttpError` for a
 * network failure, a non-2xx status, or a 2xx answer that is not JSON.
 *
 * The request sends `Accept: application/json`: Vite answers an unknown path
 * with `index.html` and status 200 when the request accepts anything (part7,
 * fact 1).
 *
 * @param {string} url
 * @param {typeof fetch} [fetchFn] - a stand-in in tests, so no network is used
 * @returns {Promise<unknown>}
 */
async function fetchJson(url, fetchFn = fetch) {
  let response;
  try {
    response = await fetchFn(url, { headers: { Accept: "application/json" } });
  } catch {
    throw new HttpError("network", `Could not reach ${url}`, { url });
  }

  if (!response.ok) {
    throw new HttpError(
      "status",
      `${url} answered with status ${response.status}`,
      { url, status: response.status },
    );
  }

  try {
    return await response.json();
  } catch {
    throw new HttpError("format", `${url} did not answer with JSON`, {
      url,
      status: response.status,
    });
  }
}

export { HttpError, fetchJson };
