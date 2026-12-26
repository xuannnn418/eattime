import type { StoreRecord } from "../menuCatalogTypes.ts";

/**
 * 正式環境已確認的店家清單。
 * 目前尚未完成真實店家訪查與確認，保持為空陣列。
 * 不得加入虛構店家或 [MOCK] 測試資料。
 */
export const VERIFIED_STORES: readonly StoreRecord[] = [];
