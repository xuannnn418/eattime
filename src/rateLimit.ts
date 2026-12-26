/**
 * 圖片辨識的使用次數限制，避免公開後 Gemini 額度被用完。
 * 只存在記憶體，伺服器重新啟動就歸零；展示規模夠用，不需要資料庫。
 */
export interface RateLimitRule {
  limit: number;
  windowMs: number;
  message: string;
}

export type RateLimitResult = { allowed: true } | { allowed: false; message: string };

export function createRateLimiter(perClient: RateLimitRule, global: RateLimitRule) {
  const clients = new Map<string, number[]>();
  let all: number[] = [];

  return function check(clientId: string, now: number = Date.now()): RateLimitResult {
    all = all.filter((t) => now - t < global.windowMs);
    if (all.length >= global.limit) return { allowed: false, message: global.message };

    for (const [id, times] of clients) {
      const recent = times.filter((t) => now - t < perClient.windowMs);
      if (recent.length === 0) clients.delete(id);
      else clients.set(id, recent);
    }
    const mine = clients.get(clientId) ?? [];
    if (mine.length >= perClient.limit) return { allowed: false, message: perClient.message };

    clients.set(clientId, [...mine, now]);
    all.push(now);
    return { allowed: true };
  };
}

/** 讀取環境變數中的正整數；沒設定或格式錯誤時用預設值 */
export function readLimit(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}
