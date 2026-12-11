// 候補記事の取得（fetch-*.js）が共有する通信まわりの処理。
// HTTP異常・タイムアウトを「0件」と取り違えないよう、必ず例外にする（2026-12-11：兵庫県の記者発表が移転後に無言で0件になっていた）。

export class SourceError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = "SourceError";
    this.kind = kind; // http / timeout / network / structure
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// HTMLやJSONを文字列で取得する。4xxは再試行しない（何度試しても同じため）。5xx・タイムアウト・通信断だけ再試行する
export async function fetchText(url, { timeoutMs = 20000, retries = 2, retryWaitMs = 3000, fetchImpl = fetch } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    let error;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return { text: await res.text(), url: res.url || url };
      error = new SourceError("http", `HTTP ${res.status}: ${url}`);
      if (res.status < 500) throw error;
    } catch (e) {
      if (e === error) throw e;
      const timedOut = e.name === "TimeoutError" || e.name === "AbortError";
      error = timedOut ? new SourceError("timeout", `${timeoutMs}ミリ秒以内に応答がありません: ${url}`) : new SourceError("network", `通信に失敗しました（${e.cause?.code ?? e.message}）: ${url}`);
    }
    if (attempt >= retries) throw error;
    await wait(retryWaitMs);
  }
}
