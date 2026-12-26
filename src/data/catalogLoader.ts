import type { MealComponent, MealItem, TriStateBoolean } from "../lunchRuleEngine.ts";
import type {
  CatalogAuditReport,
  DataTrustLevel,
  MeatConfirmationStatus,
  MenuMealRecord,
  StoreRecord,
} from "../menuCatalogTypes.ts";
import { VERIFIED_MEALS } from "./meals.ts";
import { VERIFIED_STORES } from "./stores.ts";

/** 若店家未明確填寫 validUntil，預設超過 90 天即視為資料過期 */
export const DEFAULT_VERIFICATION_VALIDITY_DAYS = 90;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MOCK_MARKER_PATTERN = /\[MOCK\]/i;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseIsoDateUtcMs(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isMockRecord(record: { id?: string; name?: string; isMock?: boolean }): boolean {
  if (record.isMock === true) return true;
  if (typeof record.name === "string" && MOCK_MARKER_PATTERN.test(record.name)) return true;
  if (typeof record.id === "string" && MOCK_MARKER_PATTERN.test(record.id)) return true;
  return false;
}

function isExpiredOrInvalidDate(
  store: StoreRecord,
  meal: MenuMealRecord,
  todayIso: string,
): boolean {
  const todayMs = parseIsoDateUtcMs(todayIso);
  const storeConfirmedMs = parseIsoDateUtcMs(store.lastConfirmedAt);
  const mealConfirmedMs = parseIsoDateUtcMs(meal.verification?.confirmedAt);

  if (todayMs === null || storeConfirmedMs === null || mealConfirmedMs === null) {
    return true;
  }

  // 未來日期視為異常，不得採信
  if (storeConfirmedMs > todayMs || mealConfirmedMs > todayMs) {
    return true;
  }

  if (store.validUntil !== null) {
    const validUntilMs = parseIsoDateUtcMs(store.validUntil);
    if (validUntilMs === null || todayMs > validUntilMs) {
      return true;
    }
    return false;
  }

  // 未填 validUntil 時，取較舊的確認日期檢查是否超過預設有效期
  const oldestConfirmedMs = Math.min(storeConfirmedMs, mealConfirmedMs);
  const ageDays = (todayMs - oldestConfirmedMs) / 86_400_000;
  return ageDays > DEFAULT_VERIFICATION_VALIDITY_DAYS;
}

function hasCompleteVerificationEvidence(meal: MenuMealRecord): boolean {
  const v = meal.verification;
  if (!v) return false;
  if (v.fullIngredientsConfirmed !== true) return false;
  if (!isNonEmptyString(v.brothInfo)) return false;
  if (!isNonEmptyString(v.sauceInfo)) return false;
  if (!isNonEmptyString(v.seasoningInfo)) return false;
  if (!isNonEmptyString(v.confirmedAt)) return false;
  if (!isNonEmptyString(v.verificationMethod)) return false;
  if (!isNonEmptyString(v.verificationBasis)) return false;
  if (!v.meatConfirmation) return false;
  return true;
}

/**
 * 依據實際欄位重新計算資料可信度分級（絕不採信手動填寫的標籤）：
 * - A_store_verified：店家確認、未過期、且湯底/醬料/調味料/確認日期/確認依據皆完整。
 * - B_manual_unverified：人工整理但尚未經店家確認。
 * - C_ai_candidate：使用者上傳圖片與 AI 辨識候選。
 * - D_unknown_or_expired：孤兒店家、非有效狀態、過期、缺必要確認依據或異常資料。
 */
export function resolveTrustLevel(
  meal: MenuMealRecord,
  store: StoreRecord | null | undefined,
  todayIso: string = getTodayIsoDate(),
): DataTrustLevel {
  const rawMealSource = (meal as { source?: string }).source;
  const rawStoreSource = (store as { source?: string } | null | undefined)?.source;

  if (rawMealSource === "ai_image_candidate" || rawStoreSource === "ai_image_candidate") {
    return "C_ai_candidate";
  }

  if (!store || meal.storeId !== store.id) {
    return "D_unknown_or_expired";
  }

  if (rawMealSource === "manual_draft" || rawStoreSource === "manual_draft") {
    return "B_manual_unverified";
  }

  if (store.status !== "active") {
    return "D_unknown_or_expired";
  }

  if (rawMealSource !== "store_confirmed" || rawStoreSource !== "store_confirmed") {
    return "D_unknown_or_expired";
  }

  if (!hasCompleteVerificationEvidence(meal)) {
    return "D_unknown_or_expired";
  }

  if (isExpiredOrInvalidDate(store, meal, todayIso)) {
    return "D_unknown_or_expired";
  }

  return "A_store_verified";
}

function sanitizeCatalogPrice(
  value: number | null | undefined,
  isExplicitlyFree: boolean | undefined,
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  // 沒有明確免費證據時，0 一律視為未知價格
  if (value === 0 && isExplicitlyFree !== true) {
    return null;
  }
  return value;
}

function sanitizeCatalogComponents(
  components: MealComponent[] | undefined,
  isExplicitlyFree: boolean | undefined,
): MealComponent[] | undefined {
  if (!Array.isArray(components) || components.length === 0) {
    return undefined;
  }
  return components.map((part) => ({
    name: part.name,
    price: sanitizeCatalogPrice(part.price, isExplicitlyFree),
  }));
}

function resolveIndependentMeat(
  rawFlag: TriStateBoolean,
  meatStatus: MeatConfirmationStatus | undefined,
  isVerifiedStoreItem: boolean,
): TriStateBoolean {
  // 明確含肉類一律保留 true，確保忌口者能正確排除
  if (rawFlag === true) return true;
  // 只有通過 A_store_verified 且該肉類獨立狀態為 confirmed，才允許保留 false
  if (isVerifiedStoreItem && rawFlag === false && meatStatus === "confirmed") {
    return false;
  }
  return "unknown";
}

/**
 * 將正式菜單資料單向轉換成規則引擎現有的 MealItem 結構。
 * - 不改變規則引擎介面與既有推薦邏輯。
 * - 任一湯底／醬料／調味料缺失或未達 A_store_verified 時，一律降級為未確認。
 * - 沒有可靠時間來源的 estimatedMinutes 一律強制為 null。
 */
export function toMealItem(
  meal: MenuMealRecord,
  store: StoreRecord | null | undefined,
  todayIso: string = getTodayIsoDate(),
): MealItem {
  const trustLevel = resolveTrustLevel(meal, store, todayIso);
  const isVerifiedStoreItem = trustLevel === "A_store_verified";

  const v = meal.verification;
  const brothInfo = isNonEmptyString(v?.brothInfo) ? v.brothInfo.trim() : null;
  const sauceRaw = isNonEmptyString(v?.sauceInfo) ? v.sauceInfo.trim() : null;
  const seasoningRaw = isNonEmptyString(v?.seasoningInfo) ? v.seasoningInfo.trim() : null;

  // 將醬料與調味料合併進 MealItem.sauceInfo；任一缺失時設為 null 以強制規則引擎擋下未確認項目
  const combinedSauceAndSeasoning =
    sauceRaw !== null && seasoningRaw !== null
      ? `醬料：${sauceRaw}；調味料：${seasoningRaw}`
      : null;

  const hasPork = resolveIndependentMeat(
    meal.hasPork,
    v?.meatConfirmation?.pork,
    isVerifiedStoreItem,
  );
  const hasBeef = resolveIndependentMeat(
    meal.hasBeef,
    v?.meatConfirmation?.beef,
    isVerifiedStoreItem,
  );
  const hasLamb = resolveIndependentMeat(
    meal.hasLamb,
    v?.meatConfirmation?.lamb,
    isVerifiedStoreItem,
  );

  const hasSpicy: TriStateBoolean =
    meal.hasSpicy === true
      ? true
      : isVerifiedStoreItem && meal.hasSpicy === false
        ? false
        : "unknown";

  const isVegetarian: TriStateBoolean =
    meal.isVegetarian === false || hasPork === true || hasBeef === true || hasLamb === true
      ? false
      : isVerifiedStoreItem && meal.isVegetarian === true
        ? true
        : "unknown";

  // 只有具備可靠數值與來源說明時才保留 estimatedMinutes，否則一律 null
  const estimatedMinutes =
    typeof meal.estimatedMinutes === "number" &&
    Number.isFinite(meal.estimatedMinutes) &&
    meal.estimatedMinutes >= 0 &&
    isNonEmptyString(meal.estimatedMinutesSource)
      ? meal.estimatedMinutes
      : null;

  const price = sanitizeCatalogPrice(meal.price, meal.isExplicitlyFree);
  const components = sanitizeCatalogComponents(meal.components, meal.isExplicitlyFree);

  return {
    id: meal.id,
    name: meal.name,
    price,
    ...(meal.isExplicitlyFree === true ? { isExplicitlyFree: true } : {}),
    ...(components ? { components } : {}),
    ingredients: Array.isArray(meal.visibleIngredients) ? meal.visibleIngredients : [],
    brothInfo,
    sauceInfo: combinedSauceAndSeasoning,
    fullIngredientsListed: isVerifiedStoreItem,
    hasPork,
    hasBeef,
    hasLamb,
    hasSpicy,
    starchType: meal.starchType,
    isVegetarian,
    ingredientsConfirmed: isVerifiedStoreItem,
    estimatedMinutes,
    storeCategory: store?.category || "未分類店家",
    isMock: false,
  };
}

/**
 * 稽核正式店家與餐點清單，檢查孤兒 storeId、MOCK 資料、AI 候選、草稿、過期或無免費依據的 0 元價格。
 */
export function auditCatalogIntegrity(
  meals: readonly MenuMealRecord[] = VERIFIED_MEALS,
  stores: readonly StoreRecord[] = VERIFIED_STORES,
  todayIso: string = getTodayIsoDate(),
): CatalogAuditReport {
  const storeMap = new Map<string, StoreRecord>();
  for (const store of stores) {
    storeMap.set(store.id, store);
  }

  const orphanStoreIds: string[] = [];
  const mockMealIds: string[] = [];
  const aiCandidateMealIds: string[] = [];
  const draftMealIds: string[] = [];
  const expiredOrInvalidMealIds: string[] = [];
  const zeroPriceWithoutFreeIds: string[] = [];

  for (const meal of meals) {
    const store = storeMap.get(meal.storeId);
    if (!store) {
      orphanStoreIds.push(meal.id);
    }
    if (isMockRecord(meal as { id?: string; name?: string; isMock?: boolean })) {
      mockMealIds.push(meal.id);
    }
    if (meal.price === 0 && meal.isExplicitlyFree !== true) {
      zeroPriceWithoutFreeIds.push(meal.id);
    }

    const level = resolveTrustLevel(meal, store, todayIso);
    if (level === "C_ai_candidate") {
      aiCandidateMealIds.push(meal.id);
    } else if (level === "B_manual_unverified") {
      draftMealIds.push(meal.id);
    } else if (level === "D_unknown_or_expired") {
      expiredOrInvalidMealIds.push(meal.id);
    }
  }

  return {
    orphanStoreIds,
    mockMealIds,
    aiCandidateMealIds,
    draftMealIds,
    expiredOrInvalidMealIds,
    zeroPriceWithoutFreeIds,
  };
}

/**
 * 建立可供規則引擎使用的正式 VERIFIED_MEAL_CATALOG。
 * 僅允許 resolveTrustLevel === "A_store_verified" 且非 MOCK 的餐點進入。
 */
export function buildVerifiedMealCatalog(
  meals: readonly MenuMealRecord[] = VERIFIED_MEALS,
  stores: readonly StoreRecord[] = VERIFIED_STORES,
  todayIso: string = getTodayIsoDate(),
): readonly MealItem[] {
  const storeMap = new Map<string, StoreRecord>();
  for (const store of stores) {
    if ((store as { source?: string }).source === "ai_image_candidate") continue;
    if (isMockRecord(store as { id?: string; name?: string; isMock?: boolean })) continue;
    storeMap.set(store.id, store);
  }

  const verifiedItems: MealItem[] = [];
  for (const meal of meals) {
    if (isMockRecord(meal as { id?: string; name?: string; isMock?: boolean })) continue;
    const store = storeMap.get(meal.storeId);
    if (!store) continue;
    if (resolveTrustLevel(meal, store, todayIso) !== "A_store_verified") continue;
    verifiedItems.push(toMealItem(meal, store, todayIso));
  }

  return verifiedItems;
}
