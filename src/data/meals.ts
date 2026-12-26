import type { MenuMealRecord } from "../menuCatalogTypes.ts";

/**
 * 正式環境已向店家確認的餐點清單。
 * 目前尚未完成真實店家確認，保持為空陣列。
 * 不得加入未確認草稿、AI 辨識候選、虛構餐點或 [MOCK] 測試資料。
 */
export const VERIFIED_MEALS: readonly MenuMealRecord[] = [];
