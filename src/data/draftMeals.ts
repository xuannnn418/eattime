import type { MenuMealRecord } from "../menuCatalogTypes.ts";

/**
 * 人工整理中、尚未向店家確認的草稿餐點清單。
 * 此檔案永遠不會被 catalogLoader 匯入正式 VERIFIED_MEAL_CATALOG。
 */
export const DRAFT_MEALS: readonly MenuMealRecord[] = [];
