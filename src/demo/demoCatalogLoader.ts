import type {
  MealCategory,
  MealComponent,
  MealItem,
  TriStateBoolean,
} from "../lunchRuleEngine.ts";
import { DEMO_MEALS } from "./demoMeals.ts";
import { DEMO_STORES } from "./demoStores.ts";
import type { DemoMealRecord, DemoStoreRecord } from "./demoTypes.ts";

/**
 * 獨立虛擬模擬資料庫載入器（Phase E2）。
 *
 * 【嚴格隔離原則】
 * 1. 只接受 isDemo === true 且 dataOrigin === "DEMO_SIMULATION" 的 DEMO 店家與餐點。
 * 2. 檢查 demoStoreId 是否存在，阻擋孤兒餐點。
 * 3. 轉換後強制 isMock: true，且 storeCategory 強制包含「DEMO 模擬」標記。
 * 4. 絕不匯入或呼叫 buildVerifiedMealCatalog()，絕不觸碰任何正式資料庫。
 */

const VALID_DEMO_MEAL_CATEGORIES = new Set<MealCategory>([
  "main",
  "side",
  "snack",
  "drink",
  "unknown",
]);

function normalizeDemoMealCategory(value: unknown): MealCategory {
  if (typeof value === "string" && VALID_DEMO_MEAL_CATEGORIES.has(value as MealCategory)) {
    return value as MealCategory;
  }
  return "unknown";
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function sanitizeDemoPrice(
  value: number | null | undefined,
  isExplicitlyFree: boolean | undefined,
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  // 沒有明確免費標記時，0 一律轉為 null，維持與正式安全規則一致
  if (value === 0 && isExplicitlyFree !== true) {
    return null;
  }
  return value;
}

function sanitizeDemoComponents(
  components: MealComponent[] | undefined,
  isExplicitlyFree: boolean | undefined,
): MealComponent[] | undefined {
  if (!Array.isArray(components) || components.length === 0) {
    return undefined;
  }
  return components.map((part) => ({
    name: part.name,
    price: sanitizeDemoPrice(part.price, isExplicitlyFree),
  }));
}

function formatDemoStoreCategory(rawCategory: string | undefined, store: DemoStoreRecord): string {
  const base = isNonEmptyString(rawCategory)
    ? rawCategory.trim()
    : isNonEmptyString(store.category)
      ? store.category.trim()
      : store.name;
  return /DEMO/i.test(base) && base.includes("模擬") ? base : `【DEMO 模擬】${base}`;
}

function isValidDemoStore(store: DemoStoreRecord | null | undefined): store is DemoStoreRecord {
  if (!store) return false;
  if (store.isDemo !== true) return false;
  if (store.dataOrigin !== "DEMO_SIMULATION") return false;
  if (!store.id.startsWith("demo-store-")) return false;
  return true;
}

function isValidDemoMeal(meal: DemoMealRecord | null | undefined): meal is DemoMealRecord {
  if (!meal) return false;
  if (meal.isDemo !== true) return false;
  if (meal.isMock !== true) return false;
  if (meal.dataOrigin !== "DEMO_SIMULATION") return false;
  if (!meal.id.startsWith("demo-meal-")) return false;
  if (!meal.demoStoreId.startsWith("demo-store-")) return false;
  return true;
}

function resolveDemoTriState(
  rawFlag: TriStateBoolean,
  isFullyConfirmed: boolean,
): TriStateBoolean {
  if (rawFlag === true) return true;
  if (rawFlag === false && isFullyConfirmed) return false;
  return "unknown";
}

/**
 * 將單筆 DemoMealRecord 與其所屬 DemoStoreRecord 轉換成規則引擎可用的 MealItem。
 * 若不符合 DEMO 驗證條件或為孤兒餐點，回傳 null。
 */
export function toDemoMealItem(
  meal: DemoMealRecord,
  store: DemoStoreRecord | null | undefined,
): MealItem | null {
  if (!isValidDemoMeal(meal) || !isValidDemoStore(store)) {
    return null;
  }
  if (meal.demoStoreId !== store.id) {
    return null;
  }

  const brothInfo = isNonEmptyString(meal.brothInfo) ? meal.brothInfo.trim() : null;
  const sauceRaw = isNonEmptyString(meal.sauceInfo) ? meal.sauceInfo.trim() : null;
  const seasoningRaw = isNonEmptyString(meal.seasoningInfo) ? meal.seasoningInfo.trim() : null;

  // 與正式 catalogLoader 採一致標準：醬料與調味料缺一則視為 null，強制規則引擎攔截未確認項目
  const combinedSauceAndSeasoning =
    sauceRaw !== null && seasoningRaw !== null
      ? `醬料：${sauceRaw}；調味料：${seasoningRaw}`
      : null;

  const isFullyConfirmed =
    meal.ingredientsConfirmed === true &&
    meal.fullIngredientsListed === true &&
    brothInfo !== null &&
    combinedSauceAndSeasoning !== null;

  const hasPork = resolveDemoTriState(meal.hasPork, isFullyConfirmed);
  const hasBeef = resolveDemoTriState(meal.hasBeef, isFullyConfirmed);
  const hasLamb = resolveDemoTriState(meal.hasLamb, isFullyConfirmed);
  const hasSpicy = resolveDemoTriState(meal.hasSpicy, isFullyConfirmed);

  const isVegetarian: TriStateBoolean =
    meal.isVegetarian === false || hasPork === true || hasBeef === true || hasLamb === true
      ? false
      : isFullyConfirmed && meal.isVegetarian === true
        ? true
        : "unknown";

  const price = sanitizeDemoPrice(meal.price, meal.isExplicitlyFree);
  const components = sanitizeDemoComponents(meal.components, meal.isExplicitlyFree);
  const estimatedMinutes =
    typeof meal.estimatedMinutes === "number" &&
    Number.isFinite(meal.estimatedMinutes) &&
    meal.estimatedMinutes >= 0
      ? meal.estimatedMinutes
      : null;

  return {
    id: meal.id,
    name: meal.name,
    price,
    ...(meal.isExplicitlyFree === true ? { isExplicitlyFree: true } : {}),
    ...(components ? { components } : {}),
    ingredients: Array.isArray(meal.ingredients) ? [...meal.ingredients] : [],
    brothInfo,
    sauceInfo: combinedSauceAndSeasoning,
    fullIngredientsListed: isFullyConfirmed,
    hasPork,
    hasBeef,
    hasLamb,
    hasSpicy,
    starchType: meal.starchType,
    mealCategory: normalizeDemoMealCategory(meal.mealCategory),
    isVegetarian,
    ingredientsConfirmed: isFullyConfirmed,
    estimatedMinutes,
    storeCategory: formatDemoStoreCategory(meal.storeCategory, store),
    isMock: true,
  };
}

/**
 * 建立唯讀 DEMO_MEAL_CATALOG。
 * 僅納入通過 isDemo === true、dataOrigin === "DEMO_SIMULATION" 且對應有效 demoStoreId 之餐點。
 */
export function buildDemoMealCatalog(
  meals: readonly DemoMealRecord[] = DEMO_MEALS,
  stores: readonly DemoStoreRecord[] = DEMO_STORES,
): readonly MealItem[] {
  const storeMap = new Map<string, DemoStoreRecord>();
  for (const store of stores) {
    if (!isValidDemoStore(store)) continue;
    storeMap.set(store.id, store);
  }

  const catalog: MealItem[] = [];
  for (const meal of meals) {
    if (!isValidDemoMeal(meal)) continue;
    const store = storeMap.get(meal.demoStoreId);
    if (!store) continue;
    const converted = toDemoMealItem(meal, store);
    if (converted) {
      catalog.push(converted);
    }
  }

  return catalog;
}

export const DEMO_MEAL_CATALOG: readonly MealItem[] = buildDemoMealCatalog();
