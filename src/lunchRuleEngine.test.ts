import {
  DIETARY_CONFLICT_REMINDER,
  VERIFIED_MEAL_CATALOG,
  calculateMealTotalPrice,
  detectDietaryConflicts,
  evaluateLunchRecommendation,
  generateLunchRecommendation,
  isIngredientFullyConfirmed,
  parseUserQuery,
  sanitizeExtractedMenuJson,
  type MealItem,
} from "./lunchRuleEngine.ts";
import {
  auditCatalogIntegrity,
  buildVerifiedMealCatalog,
  resolveTrustLevel,
  toMealItem,
} from "./data/catalogLoader.ts";
import { DRAFT_MEALS } from "./data/draftMeals.ts";
import { VERIFIED_MEALS } from "./data/meals.ts";
import { VERIFIED_STORES } from "./data/stores.ts";
import {
  canPromoteMealChecklist,
  canPromoteStoreVerification,
} from "./data/verificationRecords.ts";
import {
  auditStoreVerificationRecord,
  createEmptyMealChecklist,
  createEmptyStoreVerificationRecord,
  recordMealPriceUpdate,
} from "./data/verificationManager.ts";
import { createRateLimiter, readLimit } from "./rateLimit.ts";
import { DEMO_STORES } from "./demo/demoStores.ts";
import { DEMO_MEALS } from "./demo/demoMeals.ts";
import {
  DEMO_MEAL_CATALOG,
  buildDemoMealCatalog,
  toDemoMealItem,
} from "./demo/demoCatalogLoader.ts";
import type {
  MealVerificationChecklistItem,
  MenuMealRecord,
  StoreRecord,
  StoreVerificationRecord,
} from "./menuCatalogTypes.ts";

/** 尚未聯絡、所有欄位皆未知的虛構店家 */
const UNCONTACTED_STORE = createEmptyStoreVerificationRecord("mock-uncontacted-store");

/**
 * 【MOCK 測試資料】
 * 以下資料僅供本測試檔驗證規則引擎使用，絕對不會匯入正式推薦流程。
 */
const MOCK_CATALOG: MealItem[] = [
  {
    id: "mock-combo-110",
    name: "[MOCK] 鮮蝦餛飩湯加燙青菜組合",
    price: 110,
    components: [
      { name: "鮮蝦餛飩湯", price: 75 },
      { name: "燙青菜", price: 35 },
    ],
    ingredients: ["蝦", "餛飩", "青菜", "高湯"],
    brothInfo: "[MOCK] 豬骨高湯",
    sauceInfo: "[MOCK] 食鹽與香油",
    fullIngredientsListed: true,
    hasPork: true,
    hasBeef: false,
    hasSpicy: false,
    starchType: "other",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 8,
    storeCategory: "[MOCK] 湯品小吃",
    isMock: true,
  },
  {
    id: "mock-pork-bento",
    name: "[MOCK] 滷排骨便當",
    price: 90,
    ingredients: ["白飯", "排骨", "配菜"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 滷汁",
    fullIngredientsListed: true,
    hasPork: true,
    hasBeef: false,
    hasSpicy: false,
    starchType: "rice",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 5,
    storeCategory: "[MOCK] 便當店",
    isMock: true,
  },
  {
    id: "mock-braised-pork-rice",
    name: "[MOCK] 滷肉飯",
    price: 65,
    ingredients: ["白飯", "滷肉"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 滷肉醬汁",
    fullIngredientsListed: true,
    hasPork: true,
    hasBeef: false,
    hasSpicy: false,
    starchType: "rice",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 3,
    storeCategory: "[MOCK] 飯食小吃",
    isMock: true,
  },
  {
    id: "mock-chicken-bento",
    name: "[MOCK] 照燒雞腿便當",
    price: 95,
    ingredients: ["白飯", "雞腿", "配菜"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 照燒醬（不含豬油）",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "rice",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 6,
    storeCategory: "[MOCK] 便當店",
    isMock: true,
  },
  {
    id: "mock-congee-chicken",
    name: "[MOCK] 雞肉粥",
    price: 75,
    ingredients: ["米", "雞肉"],
    brothInfo: "[MOCK] 雞骨清湯（不含豬肉）",
    sauceInfo: "[MOCK] 食鹽與薑絲",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "rice",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 4,
    storeCategory: "[MOCK] 粥品店",
    isMock: true,
  },
  {
    id: "mock-veg-noodle",
    name: "[MOCK] 素麻醬乾麵",
    price: 60,
    ingredients: ["麵條", "芝麻醬", "青菜"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 純素芝麻醬與素醬油",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "noodle",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 3,
    storeCategory: "[MOCK] 麵攤",
    isMock: true,
  },
  {
    id: "mock-chicken-soup-5m",
    name: "[MOCK] 鮮菇雞湯",
    price: 70,
    ingredients: ["雞肉", "香菇", "清湯"],
    brothInfo: "[MOCK] 純雞骨香菇湯（不含豬肉）",
    sauceInfo: "[MOCK] 食鹽",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "none",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 5,
    storeCategory: "[MOCK] 湯品店",
    isMock: true,
  },
  {
    id: "mock-tofu-2m",
    name: "[MOCK] 滷豆腐",
    price: 40,
    ingredients: ["豆腐", "素醬油"],
    brothInfo: "[MOCK] 素昆布滷汁",
    sauceInfo: "[MOCK] 純素醬油",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "none",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 2,
    storeCategory: "[MOCK] 小菜攤",
    isMock: true,
  },
  {
    id: "mock-unknown-pork",
    name: "[MOCK] 招牌湯麵",
    price: 70,
    ingredients: ["麵條", "高湯"],
    brothInfo: null,
    sauceInfo: null,
    fullIngredientsListed: false,
    hasPork: "unknown",
    hasBeef: false,
    hasSpicy: false,
    starchType: "noodle",
    isVegetarian: false,
    ingredientsConfirmed: false,
    estimatedMinutes: 4,
    storeCategory: "[MOCK] 麵攤",
    isMock: true,
  },
  {
    id: "mock-unconfirmed-false-pork",
    name: "[MOCK] 特製雞絲拌麵",
    price: 70,
    ingredients: ["麵條", "雞絲", "醬汁"],
    brothInfo: null,
    sauceInfo: null,
    fullIngredientsListed: false,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "noodle",
    isVegetarian: false,
    ingredientsConfirmed: false,
    estimatedMinutes: 4,
    storeCategory: "[MOCK] 麵攤",
    isMock: true,
  },
  {
    id: "mock-unknown-price",
    name: "[MOCK] 每日主廚蔬菜捲",
    price: null,
    ingredients: ["蔬菜", "餅皮"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 純素油醋醬",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "other",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 2,
    storeCategory: "[MOCK] 輕食店",
    isMock: true,
  },
  {
    id: "mock-unknown-time",
    name: "[MOCK] 現煮蔬菜湯",
    price: 50,
    ingredients: ["青菜", "昆布高湯"],
    brothInfo: "[MOCK] 純素昆布湯",
    sauceInfo: "[MOCK] 食鹽",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "none",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: null,
    storeCategory: "[MOCK] 湯品店",
    isMock: true,
  },
  {
    id: "mock-hidden-pork-name",
    name: "[MOCK] 傳統風味特餐",
    price: 70,
    ingredients: ["豬油", "青菜", "蛋"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 豬油醬油",
    fullIngredientsListed: true,
    hasPork: true,
    hasBeef: false,
    hasSpicy: false,
    starchType: "other",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 3,
    storeCategory: "[MOCK] 小吃店",
    isMock: true,
  },
  {
    id: "mock-mislabelled-bento",
    name: "[MOCK] 蔬菜便當",
    price: 60,
    ingredients: ["白飯", "蔬菜"],
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 純素鹽調味",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "other",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 3,
    storeCategory: "[MOCK] 便當店",
    isMock: true,
  },
  {
    id: "mock-unknown-combo-price",
    name: "[MOCK] 湯＋小菜組合（子項缺價）",
    price: 50,
    components: [
      { name: "蔬菜湯", price: 50 },
      { name: "今日小菜", price: null },
    ],
    ingredients: ["蔬菜", "小菜"],
    brothInfo: "[MOCK] 純素蔬菜湯",
    sauceInfo: "[MOCK] 純素醬油",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasSpicy: false,
    starchType: "none",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 2,
    storeCategory: "[MOCK] 湯品店",
    isMock: true,
  },
];

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

interface TestResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

function runTest(id: string, name: string, fn: () => string): void {
  try {
    const detail = fn();
    results.push({ id, name, passed: true, detail });
    console.log(`[PASS] ${id} - ${name}: ${detail}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ id, name, passed: false, detail });
    console.error(`[FAIL] ${id} - ${name}: ${detail}`);
  }
}

// A. 預算 85 元，不可推薦總價 110 元的組合餐點，也不得偷改售價
runTest("A", "預算 85 元不得推薦總價 110 元組合或偷改價格", () => {
  const comboPrice = calculateMealTotalPrice(MOCK_CATALOG[0]);
  assert(comboPrice === 110, `expected combo totalPrice 110, got ${comboPrice}`);

  const evalRes = evaluateLunchRecommendation("預算85元，想喝熱湯", MOCK_CATALOG);
  const matchedIds = evalRes.matches.map((m) => m.meal.id);
  assert(!matchedIds.includes("mock-combo-110"), "110元組合不得出現在推薦名單");
  assert(
    !evalRes.recommendation.推薦餐點.includes("鮮蝦餛飩湯加燙青菜組合"),
    "推薦文案不得出現 110 元組合",
  );
  for (const m of evalRes.matches) {
    assert(m.totalPrice !== null && m.totalPrice <= 85, `餐點 ${m.meal.name} 超過 85 元`);
    assert(m.totalPrice === calculateMealTotalPrice(m.meal), "不得偷改原始售價");
  }
  return `matches=${evalRes.matches.length}, 110元組合已排除且所有推薦總價 <= 85`;
});

// B. 不吃豬肉，不可推薦豬肉餐點（含多種說法與非名稱線索）
runTest("B", "不吃豬肉（含常見說法）不得推薦含豬肉餐點", () => {
  const phrases = [
    "不吃豬肉",
    "不要豬肉",
    "戒豬",
    "不要排骨",
    "不要控肉",
    "不要滷肉",
  ];
  for (const phrase of phrases) {
    const parsed = parseUserQuery(phrase);
    assert(parsed.avoidPork === true, `應辨識「${phrase}」為 avoidPork=true`);

    const evalRes = evaluateLunchRecommendation(`${phrase}，預算100元`, MOCK_CATALOG);
    for (const m of evalRes.matches) {
      assert(m.meal.hasPork === false, `「${phrase}」不可推薦 hasPork=${String(m.meal.hasPork)} 的 ${m.meal.name}`);
      assert(m.meal.ingredientsConfirmed === true, "通過忌口者必須為 ingredientsConfirmed=true");
    }
    const ids = evalRes.matches.map((m) => m.meal.id);
    assert(!ids.includes("mock-pork-bento"), "不可推薦滷排骨便當");
    assert(!ids.includes("mock-braised-pork-rice"), "不可推薦滷肉飯");
    assert(!ids.includes("mock-hidden-pork-name"), "不可推薦名稱無「豬」字但 hasPork=true 的特餐");
  }
  return `6 種豬肉忌口說法皆正確排除 hasPork=true 餐點`;
});

// C. 不想吃飯，不可推薦便當或飯類；想吃麵時優先保留符合條件的麵食
runTest("C", "不想吃飯不得推薦便當／飯類／粥，且偏好麵食優先", () => {
  const evalRes = evaluateLunchRecommendation("不想吃飯，想吃麵，預算100元", MOCK_CATALOG);
  assert(evalRes.status === "success", `expected success, got ${evalRes.status}`);
  for (const m of evalRes.matches) {
    assert(m.meal.starchType !== "rice", `不可推薦 rice: ${m.meal.name}`);
    assert(!/便當|飯|粥/.test(m.meal.name), `不可推薦名稱含便當/飯/粥的餐點: ${m.meal.name}`);
  }
  assert(
    evalRes.matches[0]?.meal.id === "mock-veg-noodle",
    `想吃麵時應優先推薦符合條件的麵食，實際為 ${evalRes.matches[0]?.meal.id}`,
  );
  return `首選=${evalRes.matches[0].meal.name}, 已排除便當/滷肉飯/雞肉粥/誤標便當`;
});

// D. 空堂 3 分鐘，不得推薦需要 5 分鐘的餐點
runTest("D", "空堂 3 分鐘不得推薦需要 5 分鐘以上的餐點", () => {
  const evalRes = evaluateLunchRecommendation("空堂只有3分鐘，預算100元", MOCK_CATALOG);
  assert(evalRes.status === "success", `expected success, got ${evalRes.status}`);
  for (const m of evalRes.matches) {
    assert(
      m.estimatedMinutes !== null && m.estimatedMinutes <= 3,
      `餐點 ${m.meal.name} 耗時 ${m.estimatedMinutes} 分鐘超過 3 分鐘`,
    );
  }
  const ids = evalRes.matches.map((m) => m.meal.id);
  assert(!ids.includes("mock-chicken-soup-5m"), "5 分鐘的鮮菇雞湯不可被推薦");
  assert(!ids.includes("mock-pork-bento"), "5 分鐘的滷排骨便當不可被推薦");
  assert(!ids.includes("mock-unknown-time"), "時間未知的餐點不可宣稱在 3 分鐘內完成");
  return `符合 3 分鐘內品項=${evalRes.matches.map((m) => `${m.meal.name}(${m.estimatedMinutes}分)`).join(", ")}`;
});

// E. 空堂 1 分鐘、預算 35 元、不吃飯、不吃麵、吃素 -> 回傳無符合條件或資料不足
runTest("E", "極嚴格條件（1分/35元/不飯/不麵/素）回傳無符合或資料不足", () => {
  const noMatchRes = evaluateLunchRecommendation(
    "空堂1分鐘，預算35元，不吃飯，不吃麵，吃素",
    MOCK_CATALOG,
  );
  assert(noMatchRes.status === "no_match", `expected no_match, got ${noMatchRes.status}`);
  assert(noMatchRes.matches.length === 0, "不可硬塞其他餐點");
  assert(noMatchRes.recommendation.推薦餐點.includes("沒有符合條件"), "需明確顯示沒有符合條件");

  const unknownOnlyCatalog: MealItem[] = [
    {
      id: "mock-e-unknown",
      name: "[MOCK] 未知價格與時間素食小點",
      price: null,
      ingredients: ["蔬菜"],
      hasPork: false,
      starchType: "none",
      isVegetarian: true,
      ingredientsConfirmed: true,
      estimatedMinutes: null,
      isMock: true,
    },
  ];
  const insufficientRes = evaluateLunchRecommendation(
    "空堂1分鐘，預算35元，不吃飯，不吃麵，吃素",
    unknownOnlyCatalog,
  );
  assert(
    insufficientRes.status === "insufficient_data",
    `expected insufficient_data, got ${insufficientRes.status}`,
  );
  assert(insufficientRes.matches.length === 0, "不可把未確認品項當安全推薦");
  return `全部可證偽排除=${noMatchRes.status}, 含未知價格/時間候選=${insufficientRes.status}`;
});

// F. 沒有真實店家資料時，不可編造店名、售價、校門位置、12:15/12:20 或精確等待時間
runTest("F", "正式空資料庫不得編造店名、售價、位置與固定時間", () => {
  assert(VERIFIED_MEAL_CATALOG.length === 0, "正式 VERIFIED_MEAL_CATALOG 必須為空");
  const evalRes = evaluateLunchRecommendation("12:10下課，13:00有課，預算100元內，不想吃麵");
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  const combined = Object.values(evalRes.recommendation).join(" ");
  assert(!/90元|85元|55元|110元|115元/.test(combined), "不得出現虛構固定售價");
  assert(!/校門側巷|校門旁|12:15|12:20|滷排骨|控肉便當/.test(combined), "不得出現虛構校門位置、12:15/12:20 或虛構餐點");

  // 同時驗證 App.tsx 所需介面欄位完整
  const legacy = generateLunchRecommendation("只有25分鐘、100元內");
  assert(
    typeof legacy.推薦店家類型 === "string" &&
      typeof legacy.預估等待時間 === "string" &&
      typeof legacy.推薦餐點 === "string" &&
      typeof legacy.一鍵點餐話術 === "string",
    "generateLunchRecommendation 回傳介面必須包含原有 4 個字串欄位",
  );
  return `status=${evalRes.status}, 未編造店名/售價/位置/固定時間，且保留原有 4 欄位介面`;
});

// G. 成分未知時，不可當成符合忌口條件
runTest("G", "成分未知不得當作符合忌口條件", () => {
  const evalRes = evaluateLunchRecommendation("不吃豬肉，預算100元", MOCK_CATALOG);
  const matchedIds = evalRes.matches.map((m) => m.meal.id);
  const pendingIds = evalRes.unconfirmedCandidates.map((m) => m.meal.id);

  assert(!matchedIds.includes("mock-unknown-pork"), "hasPork='unknown' 不得進入 matches");
  assert(pendingIds.includes("mock-unknown-pork"), "hasPork='unknown' 應標示於待確認名單");
  assert(!matchedIds.includes("mock-unconfirmed-false-pork"), "ingredientsConfirmed=false 不得當安全推薦");
  assert(
    pendingIds.includes("mock-unconfirmed-false-pork"),
    "ingredientsConfirmed=false 應進入待確認名單",
  );
  return `待確認名單包含未知豬肉與未確認成分品項 (${pendingIds.join(", ")})`;
});

// H. 價格未知時，不可宣稱符合預算
runTest("H", "價格未知（含組合子項缺價）不得宣稱符合預算", () => {
  assert(calculateMealTotalPrice(MOCK_CATALOG[10]) === null, "price=null 時 totalPrice 應為 null");
  assert(
    calculateMealTotalPrice(MOCK_CATALOG[14]) === null,
    "組合子項任一缺價時 totalPrice 應為 null",
  );

  const evalRes = evaluateLunchRecommendation("吃素，預算80元", MOCK_CATALOG);
  const matchedIds = evalRes.matches.map((m) => m.meal.id);
  const pendingIds = evalRes.unconfirmedCandidates.map((m) => m.meal.id);

  assert(!matchedIds.includes("mock-unknown-price"), "價格未知餐點不得進入 matches");
  assert(!matchedIds.includes("mock-unknown-combo-price"), "子項缺價組合不得進入 matches");
  assert(pendingIds.includes("mock-unknown-price"), "價格未知餐點應列為待確認");
  assert(pendingIds.includes("mock-unknown-combo-price"), "子項缺價組合應列為待確認");

  const noBudgetOnlyUnknown = evaluateLunchRecommendation("吃素", [MOCK_CATALOG[10]]);
  assert(
    !noBudgetOnlyUnknown.recommendation.推薦餐點.includes("符合預算"),
    "即使未填預算，價格未知時也不得宣稱符合預算",
  );
  return `價格未知與子項缺價組合皆未宣稱符合預算`;
});

// Phase 2D - 1. 不吃豬肉，餐點明確含豬肉，必須排除
runTest("D1", "不吃豬肉，明確含豬肉（含豬油/豬骨/肉燥）必須排除", () => {
  const catalog: MealItem[] = [
    {
      id: "d1-lard",
      name: "[MOCK] 古早味拌麵",
      price: 55,
      ingredients: ["麵條", "豬油", "蔥花"],
      brothInfo: "無湯底",
      sauceInfo: "豬油醬油",
      fullIngredientsListed: true,
      hasPork: false, // 刻意設錯以驗證關鍵字仍會強制排除
      hasBeef: false,
      hasLamb: false,
      starchType: "noodle",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 3,
      isMock: true,
    },
    {
      id: "d1-pork-bone",
      name: "[MOCK] 蒜香拉麵",
      price: 120,
      ingredients: ["麵條", "蛋"],
      brothInfo: "豬骨高湯",
      sauceInfo: "蒜泥醬油",
      fullIngredientsListed: true,
      hasPork: "unknown",
      hasBeef: false,
      hasLamb: false,
      starchType: "noodle",
      isVegetarian: false,
      ingredientsConfirmed: false,
      estimatedMinutes: 5,
      isMock: true,
    },
  ];
  const res = evaluateLunchRecommendation("不吃豬肉", catalog);
  assert(res.status === "no_match", `expected no_match, got ${res.status}`);
  assert(res.matches.length === 0, "明確含豬油/豬骨高湯必須排除");
  assert(res.rejectedCount === 2, `expected 2 rejected, got ${res.rejectedCount}`);
  assert(
    res.ingredientDetails.some((d) => d.explicitlyRestrictedMatches.includes("豬肉相關成分")),
    "ingredientDetails 應明確標示命中豬肉相關成分",
  );
  return `rejected=${res.rejectedCount}, status=${res.status}`;
});

// Phase 2D - 2. 不吃豬肉，只有雞肉與麵條資訊，不能宣稱完整成分已確認
runTest("D2", "只有雞肉與麵條資訊，不可宣稱完整成分已確認或不含豬肉", () => {
  const extracted = sanitizeExtractedMenuJson(
    JSON.stringify({
      storeName: "[MOCK] 測試麵店",
      items: [
        {
          name: "雞肉麵",
          price: 80,
          ingredients: ["雞肉", "麵條"],
          brothInfo: null,
          sauceInfo: null,
          fullIngredientsListed: true,
          ingredientsConfirmed: true,
          hasPork: false,
          hasBeef: false,
          hasLamb: false,
          starchType: "noodle",
          isVegetarian: false,
          estimatedMinutes: 4,
        },
      ],
    }),
  );
  const item = extracted.items[0];
  assert(item !== undefined, "應保留雞肉麵品項");
  assert(item.ingredientsConfirmed === false, "缺少湯底與醬料時不得為 ingredientsConfirmed=true");
  assert(item.fullIngredientsListed === false, "缺少湯底與醬料時不得為 fullIngredientsListed=true");
  assert(item.hasPork === "unknown", "雞肉麵未確認完整配方時 hasPork 必須降級為 unknown");
  const evalRes = evaluateLunchRecommendation("不吃豬肉", extracted.items);
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  assert(evalRes.matches.length === 0, "不得列入安全推薦");
  return `ingredientsConfirmed=${item.ingredientsConfirmed}, hasPork=${item.hasPork}, status=${evalRes.status}`;
});

// Phase 2D - 3. 不吃豬肉，湯底資訊未知，必須待確認
runTest("D3", "不吃豬肉，湯底資訊未知必須待確認", () => {
  const catalog: MealItem[] = [
    {
      id: "d3-unknown-broth",
      name: "[MOCK] 雞肉清湯麵",
      price: 75,
      ingredients: ["雞肉", "麵條", "青菜"],
      brothInfo: null,
      sauceInfo: "僅加食鹽",
      fullIngredientsListed: false,
      hasPork: false,
      hasBeef: false,
      hasLamb: false,
      starchType: "noodle",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 4,
      isMock: true,
    },
  ];
  const evalRes = evaluateLunchRecommendation("不吃豬肉", catalog);
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  assert(evalRes.matches.length === 0, "湯底未知不得安全推薦");
  assert(evalRes.unconfirmedCandidates.length === 1, "應進入待確認名單");
  assert(evalRes.ingredientDetails[0]?.brothStatus === "成分待確認", "brothStatus 應為成分待確認");
  return `brothStatus=${evalRes.ingredientDetails[0]?.brothStatus}, status=${evalRes.status}`;
});

// Phase 2D - 4. 不吃牛肉，明確含牛肉，必須排除
runTest("D4", "不吃牛肉，明確含牛肉（含牛油/牛骨）必須排除", () => {
  const catalog: MealItem[] = [
    {
      id: "d4-beef-noodle",
      name: "[MOCK] 紅燒牛肉麵",
      price: 130,
      ingredients: ["牛肉", "麵條"],
      brothInfo: "牛骨高湯",
      sauceInfo: "豆瓣醬",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: true,
      hasLamb: false,
      starchType: "noodle",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 6,
      isMock: true,
    },
    {
      id: "d4-beef-tallow",
      name: "[MOCK] 秘製乾拌麵",
      price: 65,
      ingredients: ["麵條", "牛油"],
      brothInfo: "無湯底",
      sauceInfo: "牛油辣醬",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false, // 刻意設錯以驗證關鍵字仍排除
      hasLamb: false,
      starchType: "noodle",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 4,
      isMock: true,
    },
  ];
  const res = evaluateLunchRecommendation("不吃牛肉", catalog);
  assert(res.status === "no_match", `expected no_match, got ${res.status}`);
  assert(res.rejectedCount === 2, "牛骨與牛油餐點皆應排除");
  assert(
    res.ingredientDetails.some((d) => d.explicitlyRestrictedMatches.includes("牛肉相關成分")),
    "ingredientDetails 應標示牛肉相關成分",
  );
  return `rejected=${res.rejectedCount}, status=${res.status}`;
});

// Phase 2D - 5. 不吃羊肉，明確含羊肉，必須排除
runTest("D5", "不吃羊肉，明確含羊肉（含羊油/羊骨）必須排除", () => {
  const catalog: MealItem[] = [
    {
      id: "d5-lamb-fried-rice",
      name: "[MOCK] 沙茶羊肉炒飯",
      price: 100,
      ingredients: ["羊肉", "白飯", "空心菜"],
      brothInfo: "無湯底",
      sauceInfo: "沙茶醬",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: true,
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 6,
      isMock: true,
    },
    {
      id: "d5-lamb-broth",
      name: "[MOCK] 當歸麵線",
      price: 90,
      ingredients: ["麵線"],
      brothInfo: "羊骨高湯",
      sauceInfo: "食鹽",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: false, // 刻意設錯以驗證關鍵字仍排除
      starchType: "noodle",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 5,
      isMock: true,
    },
  ];
  const res = evaluateLunchRecommendation("不吃羊肉", catalog);
  assert(res.status === "no_match", `expected no_match, got ${res.status}`);
  assert(res.rejectedCount === 2, "羊肉炒飯與羊骨高湯皆應排除");
  assert(
    res.ingredientDetails.some((d) => d.explicitlyRestrictedMatches.includes("羊肉相關成分")),
    "ingredientDetails 應標示羊肉相關成分",
  );
  return `rejected=${res.rejectedCount}, status=${res.status}`;
});

// Phase 2D - 6. 不吃豬肉，但已確認不含豬肉的牛肉餐點，不應因不吃豬肉而被排除
runTest("D6", "不吃豬肉時，已確認不含豬肉的牛肉餐點應通過", () => {
  const catalog: MealItem[] = [
    {
      id: "d6-confirmed-beef",
      name: "[MOCK] 清燉牛肉飯",
      price: 110,
      ingredients: ["牛肉", "白飯", "白蘿蔔"],
      brothInfo: "純牛骨與蔬菜清湯（不含豬肉）",
      sauceInfo: "純食鹽與胡椒（不含豬油）",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: true,
      hasLamb: false,
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 5,
      isMock: true,
    },
  ];
  const res = evaluateLunchRecommendation("不吃豬肉", catalog);
  assert(res.status === "success", `expected success, got ${res.status}`);
  assert(res.matches.length === 1 && res.matches[0].meal.id === "d6-confirmed-beef", "牛肉餐點不應被豬肉忌口排除");
  return `status=${res.status}, matched=${res.matches[0].meal.name}`;
});

// Phase 2D - 7. 不吃牛肉，但已確認不含牛肉的豬肉餐點，不應因不吃牛肉而被排除
runTest("D7", "不吃牛肉時，已確認不含牛肉的豬肉餐點應通過", () => {
  const catalog: MealItem[] = [
    {
      id: "d7-confirmed-pork",
      name: "[MOCK] 香煎里肌豬肉飯",
      price: 95,
      ingredients: ["豬里肌", "白飯", "高麗菜"],
      brothInfo: "無湯底",
      sauceInfo: "純釀造醬油與鹽（不含牛油）",
      fullIngredientsListed: true,
      hasPork: true,
      hasBeef: false,
      hasLamb: false,
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 5,
      isMock: true,
    },
  ];
  const res = evaluateLunchRecommendation("不吃牛肉", catalog);
  assert(res.status === "success", `expected success, got ${res.status}`);
  assert(res.matches.length === 1 && res.matches[0].meal.id === "d7-confirmed-pork", "豬肉餐點不應被牛肉忌口排除");
  return `status=${res.status}, matched=${res.matches[0].meal.name}`;
});

// Phase 2D - 8. 不吃羊肉，羊肉成分未知，必須待確認
runTest("D8", "不吃羊肉時，羊肉成分未知必須待確認", () => {
  const catalog: MealItem[] = [
    {
      id: "d8-unknown-lamb",
      name: "[MOCK] 孜然鐵板肉片飯",
      price: 95,
      ingredients: ["肉片", "白飯", "洋蔥"],
      brothInfo: "無湯底",
      sauceInfo: "孜然醬",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: "unknown",
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 5,
      isMock: true,
    },
  ];
  const res = evaluateLunchRecommendation("不吃羊肉", catalog);
  assert(res.status === "insufficient_data", `expected insufficient_data, got ${res.status}`);
  assert(res.matches.length === 0, "hasLamb='unknown' 不得列入推薦");
  assert(res.unconfirmedCandidates.length === 1, "應列為待確認");
  return `status=${res.status}, unconfirmed=${res.unconfirmedCandidates.length}`;
});

// Phase 2D - 9. 價格未知不可視為免費（含未明確標示免費的 0 / "0"）
runTest("D9", "價格未知或未明確標示免費的 0 不可視為免費或符合預算", () => {
  const extracted = sanitizeExtractedMenuJson(
    JSON.stringify({
      items: [
        { name: "未標價拌麵", price: 0, starchType: "noodle" },
        { name: "字串零元湯", price: "0", starchType: "none" },
        { name: "空值飯", price: null, starchType: "rice" },
        { name: "免費清湯", price: 0, isExplicitlyFree: true, starchType: "none" },
      ],
    }),
  );
  assert(extracted.items[0].price === null, "price: 0 未標免費必須轉為 null");
  assert(extracted.items[1].price === null, "price: '0' 未標免費必須轉為 null");
  assert(extracted.items[2].price === null, "price: null 必須維持 null");
  assert(extracted.items[3].price === 0, "isExplicitlyFree: true 且 price: 0 才允許為 0");

  const directZero: MealItem = {
    id: "d9-zero",
    name: "[MOCK] 價格誤填零",
    price: 0,
    ingredients: ["蔬菜"],
    hasPork: false,
    starchType: "none",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 2,
    isMock: true,
  };
  assert(calculateMealTotalPrice(directZero) === null, "直接傳入未標免費的 price=0 應回傳 null");
  const budgetRes = evaluateLunchRecommendation("預算10元", [directZero]);
  assert(budgetRes.status === "insufficient_data", "未標免費的 0 元餐點不可宣稱符合 10 元預算");
  return `zero→null, "0"→null, explicitlyFree→0, budgetCheck=${budgetRes.status}`;
});

// Phase 2D - 10. 圖片辨識的 estimatedMinutes 必須強制為 null
runTest("D10", "圖片辨識的 estimatedMinutes 必須強制為 null", () => {
  const extracted = sanitizeExtractedMenuJson(
    JSON.stringify({
      items: [
        {
          name: "陽春麵",
          price: 50,
          estimatedMinutes: 5,
          starchType: "noodle",
        },
      ],
    }),
  );
  assert(extracted.items[0].estimatedMinutes === null, "圖片辨識不得保留模型回傳的 estimatedMinutes");
  const timeRes = evaluateLunchRecommendation("空堂15分鐘", extracted.items);
  assert(timeRes.status === "insufficient_data", "缺少可靠等待時間必須為 insufficient_data");
  return `estimatedMinutes=${String(extracted.items[0].estimatedMinutes)}, status=${timeRes.status}`;
});

// Phase 2D - 11. 部分成分資訊不得被當成完整成分
runTest("D11", "部分成分資訊不得被當成完整成分", () => {
  const extracted = sanitizeExtractedMenuJson(
    JSON.stringify({
      items: [
        {
          name: "缺少醬料資訊的麵",
          price: 70,
          ingredients: ["雞肉", "麵條", "青菜"],
          brothInfo: "純蔬菜清湯",
          sauceInfo: null,
          fullIngredientsListed: true,
          ingredientsConfirmed: true,
          hasPork: false,
          starchType: "noodle",
        },
        {
          name: "未標完整配方的麵",
          price: 70,
          ingredients: ["麵條", "青菜"],
          brothInfo: "蔬菜清湯",
          sauceInfo: "食鹽",
          fullIngredientsListed: false,
          ingredientsConfirmed: true,
          hasPork: false,
          starchType: "noodle",
        },
      ],
    }),
  );
  assert(extracted.items[0].ingredientsConfirmed === false, "缺 sauceInfo 不得確認完整成分");
  assert(extracted.items[1].ingredientsConfirmed === false, "fullIngredientsListed=false 不得確認完整成分");
  assert(extracted.items[0].hasPork === "unknown", "缺 sauceInfo 時 hasPork 必須降級為 unknown");
  assert(extracted.items[1].hasPork === "unknown", "fullIngredientsListed=false 時 hasPork 必須降級為 unknown");
  return `item0.confirmed=${extracted.items[0].ingredientsConfirmed}, item1.confirmed=${extracted.items[1].ingredientsConfirmed}`;
});

// Phase 2D - 12. 隱藏成分提醒文案依使用者選擇動態調整
runTest("D12", "隱藏成分提醒文案僅列出使用者選擇的肉類忌口，未選時顯示通用提醒", () => {
  const item: MealItem = {
    id: "d12-chicken-noodle",
    name: "[MOCK] 雞肉湯麵",
    price: 80,
    ingredients: ["雞肉", "麵條"],
    brothInfo: null,
    sauceInfo: null,
    fullIngredientsListed: false,
    hasPork: "unknown",
    hasBeef: "unknown",
    hasLamb: "unknown",
    starchType: "noodle",
    isVegetarian: "unknown",
    ingredientsConfirmed: false,
    estimatedMinutes: null,
    isMock: true,
  };

  const porkRes = evaluateLunchRecommendation("不吃豬肉", [item]);
  const porkReminder = porkRes.ingredientDetails[0]?.reminder ?? "";
  assert(porkReminder.includes("豬肉"), "只選不吃豬肉時提醒應包含豬肉");
  assert(!porkReminder.includes("牛肉") && !porkReminder.includes("羊肉"), "只選不吃豬肉時不得硬塞牛/羊肉");

  const lambRes = evaluateLunchRecommendation("不吃羊肉", [item]);
  const lambReminder = lambRes.ingredientDetails[0]?.reminder ?? "";
  assert(lambReminder.includes("羊肉"), "只選不吃羊肉時提醒應包含羊肉");
  assert(!lambReminder.includes("豬肉") && !lambReminder.includes("牛肉"), "只選不吃羊肉時不得硬塞豬/牛肉");

  const genericRes = evaluateLunchRecommendation("預算100元", [item]);
  const genericReminder = genericRes.ingredientDetails[0]?.reminder ?? "";
  assert(
    genericReminder === "湯底、醬料或調味料成分尚未確認，可能含有肉類高湯、動物油脂或肉類萃取物，建議向店家確認。",
    `未指定肉類忌口時應顯示標準通用提醒，實際：${genericReminder}`,
  );
  return `porkOnly/lambOnly/generic 提醒文字皆符合規範`;
});

// Phase 2D-1 - 1. Gemini 回傳所有確認旗標 true，但圖片模式無完整成分證據，最終仍為未確認
runTest("D13", "Gemini 回傳所有確認旗標 true 時，圖片模式仍強制未確認", () => {
  const extracted = sanitizeExtractedMenuJson(
    JSON.stringify({
      storeName: "[MOCK] 菜單圖",
      items: [
        {
          name: "雞肉麵",
          price: 80,
          ingredients: ["雞肉", "麵條"],
          brothInfo: null,
          sauceInfo: null,
          fullIngredientsListed: true,
          ingredientsConfirmed: true,
          hasPork: false,
          hasBeef: false,
          hasLamb: false,
          starchType: "noodle",
        },
      ],
    }),
  );
  const item = extracted.items[0];
  assert(item.ingredientsConfirmed === false, "ingredientsConfirmed 必須強制為 false");
  assert(item.fullIngredientsListed === false, "fullIngredientsListed 必須強制為 false");
  assert(item.hasPork === "unknown", "hasPork 不得保留模型自稱的 false");
  assert(item.hasBeef === "unknown", "hasBeef 不得保留模型自稱的 false");
  assert(item.hasLamb === "unknown", "hasLamb 不得保留模型自稱的 false");
  return `ingredientsConfirmed=${item.ingredientsConfirmed}, fullIngredientsListed=${item.fullIngredientsListed}`;
});

// Phase 2D-1 - 2. ingredients 有內容，但 brothInfo 缺失，仍為未確認
runTest("D14", "ingredients 有內容但 brothInfo 缺失時，仍為未確認", () => {
  const meal: MealItem = {
    id: "d14-no-broth",
    name: "[MOCK] 雞肉麵",
    price: 80,
    ingredients: ["雞肉", "麵條", "青菜"],
    sauceInfo: "食鹽",
    fullIngredientsListed: true,
    hasPork: false,
    starchType: "noodle",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 4,
    isMock: true,
  };
  assert(isIngredientFullyConfirmed(meal) === false, "缺少 brothInfo 不得判定完整成分已確認");
  const evalRes = evaluateLunchRecommendation("不吃豬肉", [meal]);
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  return `isConfirmed=${isIngredientFullyConfirmed(meal)}, status=${evalRes.status}`;
});

// Phase 2D-1 - 3. sauceInfo 缺失，仍為未確認
runTest("D15", "sauceInfo 缺失時，仍為未確認", () => {
  const meal: MealItem = {
    id: "d15-no-sauce",
    name: "[MOCK] 蔬菜清湯麵",
    price: 70,
    ingredients: ["麵條", "青菜"],
    brothInfo: "昆布清湯",
    fullIngredientsListed: true,
    hasPork: false,
    starchType: "noodle",
    isVegetarian: true,
    ingredientsConfirmed: true,
    estimatedMinutes: 4,
    isMock: true,
  };
  assert(isIngredientFullyConfirmed(meal) === false, "缺少 sauceInfo 不得判定完整成分已確認");
  const evalRes = evaluateLunchRecommendation("不吃豬肉", [meal]);
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  return `isConfirmed=${isIngredientFullyConfirmed(meal)}, status=${evalRes.status}`;
});

// Phase 2D-1 - 4. brothInfo、sauceInfo 有值，但圖片模式仍強制未確認
runTest("D16", "brothInfo 與 sauceInfo 皆有值時，圖片模式仍強制未確認並區分可見資訊", () => {
  const extracted = sanitizeExtractedMenuJson(
    JSON.stringify({
      storeName: "[MOCK] 麵店",
      items: [
        {
          name: "雞肉湯麵",
          price: 85,
          ingredients: ["雞肉", "麵條"],
          brothInfo: "雞骨清湯",
          sauceInfo: "食鹽與胡椒",
          fullIngredientsListed: true,
          ingredientsConfirmed: true,
          hasPork: false,
          hasBeef: false,
          hasLamb: false,
          hasSpicy: false,
          isVegetarian: false,
          starchType: "noodle",
        },
      ],
    }),
  );
  const item = extracted.items[0];
  assert(item.ingredientsConfirmed === false, "圖片模式即使 brothInfo/sauceInfo 皆有值仍須未確認");
  assert(item.fullIngredientsListed === false, "圖片模式 fullIngredientsListed 仍須為 false");
  assert(item.brothInfo === "雞骨清湯" && item.sauceInfo === "食鹽與胡椒", "應保留圖片可見的湯底與醬料資訊");
  assert(item.hasPork === "unknown", "圖片模式不可將 hasPork=false 當成已確認");

  const evalRes = evaluateLunchRecommendation("不吃豬肉", extracted.items);
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  assert(evalRes.matches.length === 0, "未確認圖片項目不得進入安全推薦");
  assert(
    evalRes.ingredientDetails[0]?.brothStatus.includes("尚未確認完整配方") &&
      evalRes.ingredientDetails[0]?.sauceStatus.includes("尚未確認完整配方"),
    "顯示時應區分圖片可見資訊與已確認完整配方",
  );
  return `confirmed=${item.ingredientsConfirmed}, status=${evalRes.status}, visiblePreserved=true`;
});

// Phase 2D-1 - 5. MealItem 省略 brothInfo、sauceInfo、fullIngredientsListed 不能通過確認
runTest("D17", "MealItem 省略 brothInfo/sauceInfo/fullIngredientsListed 時不可通過確認", () => {
  const omittedMeal: MealItem = {
    id: "d17-omitted",
    name: "[MOCK] 省略欄位測試餐點",
    price: 75,
    ingredients: ["雞肉", "麵條"],
    hasPork: false,
    hasBeef: false,
    hasLamb: false,
    starchType: "noodle",
    isVegetarian: false,
    ingredientsConfirmed: true,
    estimatedMinutes: 3,
    isMock: true,
  };
  assert(isIngredientFullyConfirmed(omittedMeal) === false, "省略欄位必須回傳 false");
  const evalRes = evaluateLunchRecommendation("不吃豬肉", [omittedMeal]);
  assert(evalRes.status === "insufficient_data", `expected insufficient_data, got ${evalRes.status}`);
  assert(evalRes.matches.length === 0, "省略欄位的 MealItem 不得通過忌口推薦");
  return `isConfirmed=${isIngredientFullyConfirmed(omittedMeal)}, status=${evalRes.status}`;
});

// Phase 2D-1 - 6. 三種肉類明確命中時仍正確排除且彼此獨立
runTest("D18", "豬/牛/羊三種肉類明確命中仍正確排除且彼此獨立", () => {
  const verifiedTrio: MealItem[] = [
    {
      id: "d18-pork",
      name: "[MOCK] 純豬肉飯",
      price: 80,
      ingredients: ["豬肉", "白飯"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 純醬油（不含牛油與羊油）",
      fullIngredientsListed: true,
      hasPork: true,
      hasBeef: false,
      hasLamb: false,
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 4,
      isMock: true,
    },
    {
      id: "d18-beef",
      name: "[MOCK] 純牛肉飯",
      price: 110,
      ingredients: ["牛肉", "白飯"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 純醬油（不含豬油與羊油）",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: true,
      hasLamb: false,
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 4,
      isMock: true,
    },
    {
      id: "d18-lamb",
      name: "[MOCK] 純羊肉飯",
      price: 120,
      ingredients: ["羊肉", "白飯"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 純醬油（不含豬油與牛油）",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: true,
      starchType: "rice",
      isVegetarian: false,
      ingredientsConfirmed: true,
      estimatedMinutes: 4,
      isMock: true,
    },
  ];

  const noPork = evaluateLunchRecommendation("不吃豬肉", verifiedTrio);
  const noPorkIds = noPork.matches.map((m) => m.meal.id);
  assert(!noPorkIds.includes("d18-pork"), "不吃豬肉必須排除豬肉");
  assert(noPorkIds.includes("d18-beef") && noPorkIds.includes("d18-lamb"), "不吃豬肉不得自動排除牛/羊");

  const noBeef = evaluateLunchRecommendation("不吃牛肉", verifiedTrio);
  const noBeefIds = noBeef.matches.map((m) => m.meal.id);
  assert(!noBeefIds.includes("d18-beef"), "不吃牛肉必須排除牛肉");
  assert(noBeefIds.includes("d18-pork") && noBeefIds.includes("d18-lamb"), "不吃牛肉不得自動排除豬/羊");

  const noLamb = evaluateLunchRecommendation("不吃羊肉", verifiedTrio);
  const noLambIds = noLamb.matches.map((m) => m.meal.id);
  assert(!noLambIds.includes("d18-lamb"), "不吃羊肉必須排除羊肉");
  assert(noLambIds.includes("d18-pork") && noLambIds.includes("d18-beef"), "不吃羊肉不得自動排除豬/牛");

  return `noPork=[${noPorkIds.join(",")}], noBeef=[${noBeefIds.join(",")}], noLamb=[${noLambIds.join(",")}]`;
});

// Phase 2D-1 - 7. 未知成分仍維持待確認
runTest("D19", "未知肉類成分在圖片與直傳模式下皆維持待確認", () => {
  const unknownImg = sanitizeExtractedMenuJson(
    JSON.stringify({
      items: [
        {
          name: "特製肉燥麵",
          price: 60,
          ingredients: ["麵條", "肉汁"],
          brothInfo: null,
          sauceInfo: null,
          fullIngredientsListed: false,
          ingredientsConfirmed: false,
          hasPork: "unknown",
          hasBeef: "unknown",
          hasLamb: "unknown",
          starchType: "noodle",
        },
      ],
    }),
  );
  const evalImg = evaluateLunchRecommendation("不吃羊肉", unknownImg.items);
  assert(evalImg.status === "insufficient_data", "未知羊肉成分圖片應維持 insufficient_data");
  assert(evalImg.unconfirmedCandidates.length === 1, "應列為待確認");
  return `status=${evalImg.status}, unconfirmed=${evalImg.unconfirmedCandidates.length}`;
});

// ===== Phase 3B: 正式菜單資料架構測試（C1-C10，全數使用 [MOCK] 測試資料） =====
const MOCK_TODAY = "2026-12-24";

const MOCK_STORE_VERIFIED: StoreRecord = {
  id: "mock-store-1",
  name: "[MOCK] 校園周邊測試店家",
  address: "[MOCK] 測試地址（佔位）",
  category: "[MOCK] 麵攤",
  source: "store_confirmed",
  lastConfirmedAt: "2026-12-01",
  validUntil: "2027-03-01",
  status: "active",
};

function createMockCatalogMeal(overrides: Partial<MenuMealRecord> = {}): MenuMealRecord {
  return {
    id: "mock-meal-1",
    storeId: MOCK_STORE_VERIFIED.id,
    name: "[MOCK] 測試雞肉乾麵",
    price: 75,
    visibleIngredients: ["雞肉", "麵條", "青菜"],
    hasPork: false,
    hasBeef: false,
    hasLamb: false,
    hasSpicy: false,
    starchType: "noodle",
    isVegetarian: false,
    estimatedMinutes: 5,
    estimatedMinutesSource: "[MOCK] 店家告知平均出餐時間",
    source: "store_confirmed",
    verification: {
      brothInfo: "無湯底",
      sauceInfo: "純釀造醬油（不含豬油、牛油與羊油）",
      seasoningInfo: "食鹽與白胡椒",
      fullIngredientsConfirmed: true,
      meatConfirmation: {
        pork: "confirmed",
        beef: "confirmed",
        lamb: "confirmed",
      },
      confirmedAt: "2026-12-01",
      verificationMethod: "in_person_inquiry",
      verificationBasis: "[MOCK] 現場詢問店長紀錄",
    },
    lastUpdatedAt: "2026-12-01",
    ...overrides,
  };
}

runTest("C1", "正式店家確認資料可通過 resolveTrustLevel 與 toMealItem 並進入推薦", () => {
  const meal = createMockCatalogMeal();
  const level = resolveTrustLevel(meal, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(level === "A_store_verified", `expected A_store_verified, got ${level}`);

  const converted = toMealItem(meal, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(converted.ingredientsConfirmed === true, "應保留已確認狀態");
  assert(converted.fullIngredientsListed === true, "應保留完整配方確認狀態");
  assert(converted.hasPork === false && converted.hasBeef === false && converted.hasLamb === false, "獨立確認後應保留 false");
  assert(converted.estimatedMinutes === 5, "有可靠來源的預估時間應保留");

  const evalRes = evaluateLunchRecommendation("不吃豬肉，預算80元，空堂10分鐘", [converted]);
  assert(evalRes.status === "success", `expected success, got ${evalRes.status}`);
  assert(evalRes.matches[0]?.meal.id === meal.id, "轉換後餐點應通過規則引擎");
  return `level=${level}, evalStatus=${evalRes.status}`;
});

runTest("C2", "未確認草稿（manual_draft）不可進入正式推薦", () => {
  const draft = createMockCatalogMeal({
    id: "mock-draft-1",
    source: "manual_draft",
  });
  const level = resolveTrustLevel(draft, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(level === "B_manual_unverified", `expected B_manual_unverified, got ${level}`);

  const converted = toMealItem(draft, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(converted.ingredientsConfirmed === false, "草稿不得標記為已確認");
  assert(converted.hasPork === "unknown", "草稿不得將 hasPork 視為不含豬肉");

  const built = buildVerifiedMealCatalog([draft], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(built.length === 0, "草稿不得進入 buildVerifiedMealCatalog");
  return `level=${level}, builtCount=${built.length}`;
});

runTest("C3", "AI 圖片辨識候選（ai_image_candidate）不可進入正式資料", () => {
  const aiCandidate = {
    ...createMockCatalogMeal({ id: "mock-ai-1" }),
    source: "ai_image_candidate",
  } as unknown as MenuMealRecord;

  const level = resolveTrustLevel(aiCandidate, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(level === "C_ai_candidate", `expected C_ai_candidate, got ${level}`);

  const converted = toMealItem(aiCandidate, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(converted.ingredientsConfirmed === false, "AI 候選不得標記為已確認");
  assert(converted.hasPork === "unknown", "AI 候選肉類不可視為安全");

  const built = buildVerifiedMealCatalog([aiCandidate], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(built.length === 0, "AI 候選不得進入正式推薦清單");
  const audit = auditCatalogIntegrity([aiCandidate], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(audit.aiCandidateMealIds.includes("mock-ai-1"), "稽核應標記出 AI 候選");
  return `level=${level}, builtCount=${built.length}`;
});

runTest("C4", "過期資料（逾期 validUntil、超過 90 天、paused、未來日期）不可進入正式推薦", () => {
  const validMeal = createMockCatalogMeal();

  const expiredStore: StoreRecord = {
    ...MOCK_STORE_VERIFIED,
    validUntil: "2026-12-23",
  };
  assert(
    resolveTrustLevel(validMeal, expiredStore, MOCK_TODAY) === "D_unknown_or_expired",
    "超過 validUntil 必須為 D_unknown_or_expired",
  );

  const staleNoValidUntilStore: StoreRecord = {
    ...MOCK_STORE_VERIFIED,
    lastConfirmedAt: "2026-08-01",
    validUntil: null,
  };
  const staleMeal = createMockCatalogMeal({
    verification: {
      ...validMeal.verification,
      confirmedAt: "2026-08-01",
    },
  });
  assert(
    resolveTrustLevel(staleMeal, staleNoValidUntilStore, MOCK_TODAY) === "D_unknown_or_expired",
    "未填 validUntil 且超過 90 天必須為 D_unknown_or_expired",
  );

  const pausedStore: StoreRecord = { ...MOCK_STORE_VERIFIED, status: "paused" };
  assert(
    resolveTrustLevel(validMeal, pausedStore, MOCK_TODAY) === "D_unknown_or_expired",
    "paused 店家必須為 D_unknown_or_expired",
  );

  const futureMeal = createMockCatalogMeal({
    verification: { ...validMeal.verification, confirmedAt: "2027-01-01" },
  });
  assert(
    resolveTrustLevel(futureMeal, MOCK_STORE_VERIFIED, MOCK_TODAY) === "D_unknown_or_expired",
    "未來確認日期必須為 D_unknown_or_expired",
  );

  const built = buildVerifiedMealCatalog([validMeal], [expiredStore], MOCK_TODAY);
  assert(built.length === 0, "過期店家餐點不得進入正式推薦清單");
  return `4 種過期／失效情境皆正確判定為 D_unknown_or_expired`;
});

runTest("C5", "豬、牛、羊必須各自獨立確認，不得互相推測", () => {
  const partialMeatMeal = createMockCatalogMeal({
    hasPork: false,
    hasBeef: false,
    hasLamb: false,
    verification: {
      ...createMockCatalogMeal().verification,
      meatConfirmation: {
        pork: "confirmed",
        beef: "unconfirmed",
        lamb: "unknown",
      },
    },
  });

  const converted = toMealItem(partialMeatMeal, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(converted.hasPork === false, "pork=confirmed 應保留 false");
  assert(converted.hasBeef === "unknown", "beef=unconfirmed 必須降級為 unknown");
  assert(converted.hasLamb === "unknown", "lamb=unknown 必須維持 unknown");

  const porkRes = evaluateLunchRecommendation("不吃豬肉", [converted]);
  assert(porkRes.status === "success", "只選不吃豬肉時應通過");

  const beefRes = evaluateLunchRecommendation("不吃牛肉", [converted]);
  assert(beefRes.status === "insufficient_data", "不吃牛肉但 beef 未確認應待確認");

  const lambRes = evaluateLunchRecommendation("不吃羊肉", [converted]);
  assert(lambRes.status === "insufficient_data", "不吃羊肉但 lamb 未知應待確認");
  return `pork=${porkRes.status}, beef=${beefRes.status}, lamb=${lambRes.status}`;
});

runTest("C6", "湯底、醬料、調味料缺少任一確認時不可通過", () => {
  const base = createMockCatalogMeal().verification;

  const missingBroth = createMockCatalogMeal({
    verification: { ...base, brothInfo: null },
  });
  const missingSauce = createMockCatalogMeal({
    verification: { ...base, sauceInfo: null },
  });
  const missingSeasoning = createMockCatalogMeal({
    verification: { ...base, seasoningInfo: null },
  });

  for (const [label, meal] of [
    ["缺湯底", missingBroth],
    ["缺醬料", missingSauce],
    ["缺調味料", missingSeasoning],
  ] as const) {
    assert(
      resolveTrustLevel(meal, MOCK_STORE_VERIFIED, MOCK_TODAY) === "D_unknown_or_expired",
      `${label}必須為 D_unknown_or_expired`,
    );
    const converted = toMealItem(meal, MOCK_STORE_VERIFIED, MOCK_TODAY);
    assert(converted.ingredientsConfirmed === false, `${label}不得為 ingredientsConfirmed=true`);
    assert(isIngredientFullyConfirmed(converted) === false, `${label}不得通過 isIngredientFullyConfirmed`);
  }
  return `缺湯底/缺醬料/缺調味料皆被攔截`;
});

runTest("C7", "未知價格或未明標免費之 0 不可當成免費", () => {
  const unverifiedZero = createMockCatalogMeal({
    price: 0,
    isExplicitlyFree: false,
  });
  const convertedZero = toMealItem(unverifiedZero, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(convertedZero.price === null, "未明標免費的 0 必須轉為 null");

  const verifiedFree = createMockCatalogMeal({
    price: 0,
    isExplicitlyFree: true,
  });
  const convertedFree = toMealItem(verifiedFree, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(convertedFree.price === 0, "明確標示免費時才允許保留 0");

  const audit = auditCatalogIntegrity([unverifiedZero], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(audit.zeroPriceWithoutFreeIds.includes(unverifiedZero.id), "稽核應抓出未標免費的 0 元餐點");
  return `unverifiedZero→null, explicitlyFree→0`;
});

runTest("C8", "未知等待時間或缺少時間來源依據時 estimatedMinutes 必須維持 null", () => {
  const noSourceTime = createMockCatalogMeal({
    estimatedMinutes: 5,
    estimatedMinutesSource: null,
  });
  const convertedNoSource = toMealItem(noSourceTime, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(convertedNoSource.estimatedMinutes === null, "沒有來源依據的預估時間必須轉為 null");

  const nullTime = createMockCatalogMeal({
    estimatedMinutes: null,
    estimatedMinutesSource: null,
  });
  const convertedNull = toMealItem(nullTime, MOCK_STORE_VERIFIED, MOCK_TODAY);
  assert(convertedNull.estimatedMinutes === null, "null 時間必須維持 null");
  return `noSource→null, nullTime→null`;
});

runTest("C9", "不得存在孤兒 storeId", () => {
  const orphanMeal = createMockCatalogMeal({
    id: "mock-orphan-1",
    storeId: "non-existent-store-id",
  });
  assert(
    resolveTrustLevel(orphanMeal, undefined, MOCK_TODAY) === "D_unknown_or_expired",
    "孤兒 storeId 必須為 D_unknown_or_expired",
  );
  const built = buildVerifiedMealCatalog([orphanMeal], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(built.length === 0, "孤兒 storeId 不得進入正式清單");

  const audit = auditCatalogIntegrity([orphanMeal], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(audit.orphanStoreIds.includes("mock-orphan-1"), "稽核必須抓出孤兒 storeId");
  return `orphanStoreIds=[${audit.orphanStoreIds.join(",")}]`;
});

runTest("C10", "正式資料不得包含 MOCK 資料，且目前正式陣列與草稿陣列皆為空", () => {
  const mockMeal = createMockCatalogMeal({ id: "mock-leak-check" });
  const builtWithMock = buildVerifiedMealCatalog([mockMeal], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(builtWithMock.length === 0, "buildVerifiedMealCatalog 必須擋下 [MOCK] 測試資料");

  const auditMock = auditCatalogIntegrity([mockMeal], [MOCK_STORE_VERIFIED], MOCK_TODAY);
  assert(auditMock.mockMealIds.includes("mock-leak-check"), "稽核必須偵測 [MOCK] 資料");

  assert(VERIFIED_STORES.length === 0, "正式 VERIFIED_STORES 必須保持空陣列");
  assert(VERIFIED_MEALS.length === 0, "正式 VERIFIED_MEALS 必須保持空陣列");
  assert(DRAFT_MEALS.length === 0, "DRAFT_MEALS 目前應保持空陣列");
  assert(VERIFIED_MEAL_CATALOG.length === 0, "VERIFIED_MEAL_CATALOG 必須為空陣列");

  const realAudit = auditCatalogIntegrity(VERIFIED_MEALS, VERIFIED_STORES, MOCK_TODAY);
  assert(
    realAudit.orphanStoreIds.length === 0 &&
      realAudit.mockMealIds.length === 0 &&
      realAudit.aiCandidateMealIds.length === 0 &&
      realAudit.draftMealIds.length === 0 &&
      realAudit.expiredOrInvalidMealIds.length === 0 &&
      realAudit.zeroPriceWithoutFreeIds.length === 0,
    "正式資料稽核必須全數為 0 問題",
  );
  return `formalStores=0, formalMeals=0, catalog=0, mockBlocked=true`;
});

// ===== Phase 3C1: 候選店家隔離與欄位完整性測試（CS1-CS4） =====
// ===== Phase 3C2: 店家正式核實流程與升級門檻測試（VR1-VR4） =====
runTest("VR2", "僅憑網路搜尋一致或外送平台資訊，不可通過店家升級門檻", () => {
  const webOnlyRecord: StoreVerificationRecord = {
    candidateStoreId: "mock-uncontacted-store",
    progress: "in_progress",
    actualSignageName: "[MOCK] 網路推測招牌名",
    confirmedAddress: "[MOCK] 網路推測地址",
    isCurrentlyOperating: "unknown",
    confirmedAt: null,
    verificationMethod: null,
    verifiedByOrSourceNote: "三個網路來源一致、外送平台有菜單、搜尋結果顯示營業中",
    menuInfoConsent: "unknown",
    unconfirmedFields: ["isCurrentlyOperating", "menuInfoConsent"],
    nextReviewDate: null,
    mealChecklists: [],
  };
  const gate = canPromoteStoreVerification(webOnlyRecord, MOCK_TODAY);
  assert(gate.allowed === false, "網路來源一致不得自動通過店家升級門檻");
  assert(gate.blockingReasons.length >= 4, "應回報多項缺漏的直接確認條件");
  return `allowed=${gate.allowed}, blockers=${gate.blockingReasons.length}`;
});

runTest("VR3", "餐點核實表缺價、未明標免費的 0、缺湯底/醬料/調味料或店家未確認皆不可升級", () => {
  const mockConfirmedStore: StoreVerificationRecord = {
    candidateStoreId: "mock-vr-store",
    progress: "confirmed",
    actualSignageName: "[MOCK] 確認測試店家",
    confirmedAddress: "[MOCK] 測試地址",
    isCurrentlyOperating: true,
    phone: "[MOCK] 00-0000-0000",
    businessHours: "[MOCK] 11:00-14:00",
    contactVerification: {
      phone: {
        status: "confirmed",
        confirmedAt: "2026-12-20",
        nextReviewDate: "2027-03-20",
        method: "in_person_inquiry",
        basis: "[MOCK] 現場詢問店長確認電話",
      },
      businessHours: {
        status: "confirmed",
        confirmedAt: "2026-12-20",
        nextReviewDate: "2027-03-20",
        method: "in_person_inquiry",
        basis: "[MOCK] 現場詢問店長確認營業時間",
      },
    },
    confirmedAt: "2026-12-20",
    verificationMethod: "in_person_inquiry",
    verifiedByOrSourceNote: "[MOCK] 現場詢問店長",
    verifiedBy: "[MOCK] 核實人員A",
    sourceReferences: [
      {
        label: "[MOCK] 現場訪查紀錄單",
        sourceType: "store_confirmed",
        url: null,
        checkedAt: "2026-12-20",
      },
    ],
    menuInfoConsent: true,
    unconfirmedFields: [],
    nextReviewDate: "2027-03-20",
    mealChecklists: [],
  };
  const baseMeal: MealVerificationChecklistItem = {
    name: "[MOCK] 測試餐點",
    price: 90,
    isExplicitlyFree: false,
    visibleIngredients: ["青菜"],
    hasPork: false,
    hasBeef: false,
    hasLamb: false,
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 純素醬油",
    seasoningInfo: "[MOCK] 食鹽",
    fullIngredientsConfirmed: true,
    verificationBasis: "[MOCK] 店家紙本成分表",
    confirmedAt: "2026-12-20",
  };

  assert(
    canPromoteMealChecklist({ ...baseMeal, price: null }, mockConfirmedStore, MOCK_TODAY).allowed === false,
    "缺售價不可升級",
  );
  assert(
    canPromoteMealChecklist({ ...baseMeal, price: 0, isExplicitlyFree: "unknown" }, mockConfirmedStore, MOCK_TODAY).allowed === false,
    "未明標免費之 0 元不可升級",
  );
  assert(
    canPromoteMealChecklist({ ...baseMeal, brothInfo: null }, mockConfirmedStore, MOCK_TODAY).allowed === false,
    "缺湯底不可升級",
  );
  assert(
    canPromoteMealChecklist({ ...baseMeal, sauceInfo: null }, mockConfirmedStore, MOCK_TODAY).allowed === false,
    "缺醬料不可升級",
  );
  assert(
    canPromoteMealChecklist({ ...baseMeal, seasoningInfo: null }, mockConfirmedStore, MOCK_TODAY).allowed === false,
    "缺調味料不可升級",
  );
  assert(
    canPromoteMealChecklist(baseMeal, UNCONTACTED_STORE, MOCK_TODAY).allowed === false,
    "店家本身未確認時餐點不可升級",
  );
  assert(
    canPromoteMealChecklist(baseMeal, mockConfirmedStore, MOCK_TODAY).allowed === true,
    "完整確認之 [MOCK] 店家與餐點應可通過升級門檻",
  );
  return `missingChecksBlocked=6, completeMockAllowed=true`;
});

// ===== Phase 3C3: 核實資料填寫、價格異動與稽核流程測試（VM1-VM5） =====
runTest("VM1", "空白店家與餐點核實範本皆維持安全預設值（不假設營業、免費或成分）", () => {
  const emptyStore = createEmptyStoreVerificationRecord("mock-empty-store");
  assert(emptyStore.candidateStoreId === "mock-empty-store", "應保留 candidateStoreId");
  assert(emptyStore.progress === "pending_contact", "初始進度必須為 pending_contact");
  assert(emptyStore.actualSignageName === null, "招牌名稱應為 null");
  assert(emptyStore.confirmedAddress === null, "確認地址應為 null");
  assert(emptyStore.isCurrentlyOperating === "unknown", "營業狀態不得預設為 true");
  assert(emptyStore.confirmedAt === null, "確認日期應為 null");
  assert(emptyStore.verificationMethod === null, "確認方式應為 null");
  assert(emptyStore.verifiedByOrSourceNote === null, "確認人員／來源應為 null");
  assert(emptyStore.menuInfoConsent === "unknown", "菜單同意不得預設為 true");
  assert(emptyStore.nextReviewDate === null, "待複核日期應為 null");
  assert(emptyStore.mealChecklists.length === 0, "餐點核實表必須為空陣列");
  assert(emptyStore.unconfirmedFields.length >= 10, "應列出所有未確認欄位");

  const emptyMeal = createEmptyMealChecklist("[MOCK] 空白餐點");
  assert(emptyMeal.name === "[MOCK] 空白餐點", "應保留餐點名稱");
  assert(emptyMeal.price === null, "售價必須為 null");
  assert(emptyMeal.isExplicitlyFree === "unknown", "不得預設是否免費");
  assert(emptyMeal.visibleIngredients.length === 0, "不得推測可見配料");
  assert(emptyMeal.hasPork === "unknown", "豬肉狀態必須為 unknown");
  assert(emptyMeal.hasBeef === "unknown", "牛肉狀態必須為 unknown");
  assert(emptyMeal.hasLamb === "unknown", "羊肉狀態必須為 unknown");
  assert(emptyMeal.brothInfo === null, "湯底資訊必須為 null");
  assert(emptyMeal.sauceInfo === null, "醬料資訊必須為 null");
  assert(emptyMeal.seasoningInfo === null, "調味料資訊必須為 null");
  assert(emptyMeal.fullIngredientsConfirmed === false, "完整成分確認必須為 false");
  assert(emptyMeal.verificationBasis === null, "確認依據必須為 null");
  assert(emptyMeal.confirmedAt === null, "確認日期必須為 null");
  assert(emptyMeal.priceConfirmedAt === null, "價格確認日期必須為 null");
  assert(emptyMeal.ingredientsConfirmedAt === null, "成分確認日期必須為 null");
  assert((emptyMeal.priceHistory?.length ?? -1) === 0, "初始價格異動紀錄應為空陣列");
  assert(emptyMeal.meatVerification?.pork.status === "unknown", "豬肉獨立依據應為 unknown");
  assert(emptyMeal.meatVerification?.beef.status === "unknown", "牛肉獨立依據應為 unknown");
  assert(emptyMeal.meatVerification?.lamb.status === "unknown", "羊肉獨立依據應為 unknown");
  assert(emptyMeal.hiddenComponentVerification?.broth.method === null, "湯底確認方式應為 null");
  assert(emptyMeal.hiddenComponentVerification?.sauce.method === null, "醬料確認方式應為 null");
  assert(emptyMeal.hiddenComponentVerification?.seasoning.method === null, "調味料確認方式應為 null");
  assert(!("estimatedMinutes" in emptyMeal), "核實表不得預填推測等待時間");
  return `storeUnconfirmed=${emptyStore.unconfirmedFields.length}, mealDefaultsSafe=true`;
});

runTest("VM2", "價格異動保留歷史紀錄、僅更新 priceConfirmedAt，並阻擋未明標免費的 0 元", () => {
  const initial: MealVerificationChecklistItem = {
    ...createEmptyMealChecklist("[MOCK] 便當"),
    price: 100,
    isExplicitlyFree: false,
    priceConfirmedAt: "2026-12-01",
    ingredientsConfirmedAt: "2026-11-20",
  };

  const updated = recordMealPriceUpdate(
    initial,
    110,
    false,
    "2026-12-20",
    "[MOCK] 店家現場告知調整售價",
  );
  assert(updated.price === 110, "售價應更新為 110");
  assert(updated.priceConfirmedAt === "2026-12-20", "priceConfirmedAt 應更新為 2026-12-20");
  assert(
    updated.ingredientsConfirmedAt === "2026-11-20",
    "價格調整不得自動覆寫 ingredientsConfirmedAt",
  );
  const history1 = updated.priceHistory ?? [];
  assert(history1.length === 1, "應新增一筆價格異動紀錄");
  assert(history1[0].previousPrice === 100 && history1[0].nextPrice === 110, "異動紀錄應保留前後價格");
  assert(history1[0].changedAt === "2026-12-20", "異動紀錄應保留異動日期");
  assert(initial.price === 100 && (initial.priceHistory?.length ?? 0) === 0, "原物件不得被 mutate");

  const unverifiedZero = recordMealPriceUpdate(
    updated,
    0,
    "unknown",
    "2026-12-21",
    "[MOCK] 價格欄位留白暫填 0",
  );
  assert(unverifiedZero.price === null, "未明確免費的 0 元必須強制存為 null");
  const history2 = unverifiedZero.priceHistory ?? [];
  assert(history2.length === 2 && history2[1].nextPrice === null, "歷史紀錄應誠實反映 null");

  const explicitFree = recordMealPriceUpdate(
    updated,
    0,
    true,
    "2026-12-22",
    "[MOCK] 店家明示免費附贈",
  );
  assert(explicitFree.price === 0 && explicitFree.isExplicitlyFree === true, "明示免費才允許 0 元");
  return `historyLen=${history2.length}, unverifiedZero=null, explicitFree=0`;
});

runTest("VM3", "稽核報告可偵測價格與成分確認日期不一致及缺少獨立確認依據", () => {
  const mockStore: StoreVerificationRecord = {
    candidateStoreId: "mock-vm3-store",
    progress: "confirmed",
    actualSignageName: "[MOCK] 稽核測試店",
    confirmedAddress: "[MOCK] 測試路1號",
    isCurrentlyOperating: true,
    confirmedAt: "2026-12-20",
    verificationMethod: "in_person_inquiry",
    verifiedByOrSourceNote: "[MOCK] 現場詢問店主",
    menuInfoConsent: true,
    unconfirmedFields: [],
    nextReviewDate: "2027-03-20",
    mealChecklists: [],
  };

  const mismatchedMeal: MealVerificationChecklistItem = {
    ...createEmptyMealChecklist("[MOCK] 雞腿飯"),
    price: 120,
    isExplicitlyFree: false,
    hasPork: false,
    hasBeef: false,
    hasLamb: false,
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 醬油",
    seasoningInfo: "[MOCK] 食鹽",
    fullIngredientsConfirmed: true,
    verificationBasis: "[MOCK] 口頭詢問",
    confirmedAt: "2026-12-20",
    priceConfirmedAt: "2026-12-20",
    ingredientsConfirmedAt: "2026-11-10",
  };

  const onlyOneDateMeal: MealVerificationChecklistItem = {
    ...mismatchedMeal,
    name: "[MOCK] 僅有價格日期",
    priceConfirmedAt: "2026-12-20",
    ingredientsConfirmedAt: null,
  };

  const report = auditStoreVerificationRecord(
    { ...mockStore, mealChecklists: [mismatchedMeal, onlyOneDateMeal] },
    MOCK_TODAY,
  );
  assert(report.mealAudits.length === 2, "應稽核兩筆餐點");

  const audit1 = report.mealAudits[0];
  assert(audit1.dateMismatch === true, "不同日期必須標記 dateMismatch = true");
  assert(audit1.dateMismatchDetail !== null, "應附帶日期不一致說明");
  assert(
    audit1.missingBasis.includes("meatVerification.pork") &&
      audit1.missingBasis.includes("meatVerification.beef") &&
      audit1.missingBasis.includes("meatVerification.lamb"),
    "應偵測缺少三種肉類獨立確認依據",
  );
  assert(
    audit1.missingBasis.includes("hiddenComponentVerification.broth") &&
      audit1.missingBasis.includes("hiddenComponentVerification.sauce") &&
      audit1.missingBasis.includes("hiddenComponentVerification.seasoning"),
    "應偵測缺少湯底、醬料、調味料獨立確認依據",
  );

  const audit2 = report.mealAudits[1];
  assert(audit2.dateMismatch === true, "僅填寫其中一項日期亦應標記 dateMismatch = true");
  return `mismatched=true, onlyOneDate=true, missingBasisCount=${audit1.missingBasis.length}`;
});

runTest("VM4", "過期資料、暫停營業或已歇業店家皆會被稽核標記並禁止升級", () => {
  const expiredStore: StoreVerificationRecord = {
    candidateStoreId: "mock-vm4-expired",
    progress: "confirmed",
    actualSignageName: "[MOCK] 過期測試店",
    confirmedAddress: "[MOCK] 測試路2號",
    isCurrentlyOperating: true,
    confirmedAt: "2026-08-01",
    verificationMethod: "phone_inquiry",
    verifiedByOrSourceNote: "[MOCK] 電話確認",
    menuInfoConsent: true,
    unconfirmedFields: [],
    nextReviewDate: "2026-11-01",
    mealChecklists: [],
  };

  const expiredGate = canPromoteStoreVerification(expiredStore, MOCK_TODAY);
  assert(expiredGate.allowed === false, "超過待複核日期的店家不得通過 canPromoteStoreVerification");
  assert(
    expiredGate.blockingReasons.some((r) => r.includes("過期")),
    "升級阻擋原因應註明過期",
  );

  const expiredAudit = auditStoreVerificationRecord(expiredStore, MOCK_TODAY);
  assert(expiredAudit.isStoreExpired === true, "稽核應標記 isStoreExpired = true");
  assert(expiredAudit.promotionAllowed === false, "過期店家 promotionAllowed 必須為 false");

  const pausedAudit = auditStoreVerificationRecord(
    {
      ...expiredStore,
      candidateStoreId: "mock-vm4-paused",
      progress: "paused",
      nextReviewDate: "2027-03-20",
    },
    MOCK_TODAY,
  );
  assert(pausedAudit.isStorePausedOrInactive === true, "paused 狀態應標記 isStorePausedOrInactive = true");
  assert(pausedAudit.promotionAllowed === false, "paused 店家 promotionAllowed 必須為 false");

  const inactiveAudit = auditStoreVerificationRecord(
    {
      ...expiredStore,
      candidateStoreId: "mock-vm4-inactive",
      isCurrentlyOperating: false,
      nextReviewDate: "2027-03-20",
    },
    MOCK_TODAY,
  );
  assert(
    inactiveAudit.isStorePausedOrInactive === true,
    "未營業店家應標記 isStorePausedOrInactive = true",
  );
  assert(inactiveAudit.promotionAllowed === false, "未營業店家 promotionAllowed 必須為 false");
  return `expiredBlocked=true, pausedBlocked=true, inactiveBlocked=true`;
});

runTest("VM5", "未聯絡店家目前稽核結果為禁止升級且正式資料集保持空陣列", () => {
  const uncontacted: StoreVerificationRecord | undefined = UNCONTACTED_STORE;
  assert(uncontacted !== undefined, "應存在 mock-uncontacted-store 核實紀錄");

  const report = auditStoreVerificationRecord(uncontacted!, MOCK_TODAY);
  assert(report.candidateStoreId === "mock-uncontacted-store", "應對應未聯絡店家候選 ID");
  assert(report.progress === "pending_contact", "目前進度必須為 pending_contact");
  assert(report.promotionAllowed === false, "尚未聯絡之店家不得允許升級");
  assert(report.isStoreExpired === false, "尚未設定日期之待聯絡紀錄不應誤判為已過期");
  assert(report.missingStoreFields.length >= 10, "應列出所有缺少的店家欄位");
  assert(
    report.missingVerificationBasis.includes("store.verificationMethod") &&
      report.missingVerificationBasis.includes("store.verifiedByOrSourceNote"),
    "應列出缺少的店家確認依據",
  );
  assert(report.mealAudits.length === 0, "目前不得有任何虛構餐點稽核項目");
  assert(report.blockingReasons.length >= 8, "應列出所有阻止升級的原因");

  assert(VERIFIED_STORES.length === 0, "VERIFIED_STORES 必須保持空陣列");
  assert(VERIFIED_MEALS.length === 0, "VERIFIED_MEALS 必須保持空陣列");
  assert(VERIFIED_MEAL_CATALOG.length === 0, "VERIFIED_MEAL_CATALOG 必須保持空陣列");
  return `missingFields=${report.missingStoreFields.length}, missingBasis=${report.missingVerificationBasis.length}, blockers=${report.blockingReasons.length}, allowed=${report.promotionAllowed}`;
});

// ===== Phase 4D1: 店家核實資料型別補強測試（D1-1 ~ D1-6） =====
function createMockBaseD1Store(): StoreVerificationRecord {
  return {
    candidateStoreId: "mock-d1-store",
    progress: "confirmed",
    actualSignageName: "[MOCK] 型別補強測試店",
    confirmedAddress: "[MOCK] 測試路99號",
    isCurrentlyOperating: true,
    phone: "[MOCK] 00-0000-0000",
    businessHours: "[MOCK] 11:00-14:00",
    contactVerification: {
      phone: {
        status: "confirmed",
        confirmedAt: "2026-12-20",
        nextReviewDate: "2027-03-20",
        method: "in_person_inquiry",
        basis: "[MOCK] 現場詢問店主確認電話",
      },
      businessHours: {
        status: "confirmed",
        confirmedAt: "2026-12-20",
        nextReviewDate: "2027-03-20",
        method: "in_person_inquiry",
        basis: "[MOCK] 現場招牌與店主確認營業時間",
      },
    },
    confirmedAt: "2026-12-20",
    verificationMethod: "in_person_inquiry",
    verifiedByOrSourceNote: "[MOCK] 現場詢問店主",
    verifiedBy: "[MOCK] 核實人員A",
    sourceReferences: [
      {
        label: "[MOCK] 現場訪查紀錄單",
        sourceType: "store_confirmed",
        url: null,
        checkedAt: "2026-12-20",
      },
    ],
    menuInfoConsent: true,
    unconfirmedFields: [],
    nextReviewDate: "2027-03-20",
    mealChecklists: [],
  };
}

runTest("D1-1", "空白核實紀錄的電話、營業時間、確認人員與來源清單皆保持未知", () => {
  const empty = createEmptyStoreVerificationRecord("mock-d1-empty");
  assert(empty.phone === null, "電話預設必須為 null");
  assert(empty.businessHours === null, "營業時間預設必須為 null");
  assert(empty.verifiedBy === null, "確認人員預設必須為 null");
  assert(Array.isArray(empty.sourceReferences) && empty.sourceReferences.length === 0, "來源清單預設必須為空陣列");
  assert(empty.contactVerification?.phone.status === "unknown", "電話確認狀態預設必須為 unknown");
  assert(empty.contactVerification?.phone.confirmedAt === null, "電話確認日期預設必須為 null");
  assert(empty.contactVerification?.phone.nextReviewDate === null, "電話複核日期預設必須為 null");
  assert(empty.contactVerification?.phone.method === null, "電話確認方式預設必須為 null");
  assert(empty.contactVerification?.phone.basis === null, "電話確認依據預設必須為 null");
  assert(empty.contactVerification?.businessHours.status === "unknown", "營業時間確認狀態預設必須為 unknown");
  assert(empty.contactVerification?.businessHours.confirmedAt === null, "營業時間確認日期預設必須為 null");
  assert(empty.contactVerification?.businessHours.nextReviewDate === null, "營業時間複核日期預設必須為 null");
  assert(empty.contactVerification?.businessHours.method === null, "營業時間確認方式預設必須為 null");
  assert(empty.contactVerification?.businessHours.basis === null, "營業時間確認依據預設必須為 null");

  const uncontacted: StoreVerificationRecord | undefined = UNCONTACTED_STORE;
  assert(uncontacted?.phone === null && uncontacted?.businessHours === null, "未聯絡店家電話與營業時間必須保持 null");
  assert(uncontacted?.verifiedBy === null, "未聯絡店家 verifiedBy 必須保持 null");
  assert((uncontacted?.sourceReferences?.length ?? -1) === 0, "未聯絡店家 sourceReferences 必須保持空陣列");
  return `emptySafe=true, uncontactedSafe=true`;
});

runTest("D1-2", "只有電話確認（含地址已確認）時，不代表營業時間已確認", () => {
  const base = createMockBaseD1Store();
  const phoneOnly: StoreVerificationRecord = {
    ...base,
    businessHours: null,
    contactVerification: {
      phone: base.contactVerification!.phone,
      businessHours: {
        status: "unknown",
        confirmedAt: null,
        nextReviewDate: null,
        method: null,
        basis: null,
      },
    },
  };
  const report = auditStoreVerificationRecord(phoneOnly, MOCK_TODAY);
  assert(report.contactAudits.phone.isConfirmed === true, "電話本身應為已確認");
  assert(report.contactAudits.businessHours.isConfirmed === false, "營業時間不得因地址或電話已確認就被推定已確認");
  assert(report.missingStoreFields.includes("businessHours"), "missingStoreFields 應包含 businessHours");
  return `phoneConfirmed=${report.contactAudits.phone.isConfirmed}, hoursConfirmed=${report.contactAudits.businessHours.isConfirmed}`;
});

runTest("D1-3", "只有營業時間確認（含地址已確認）時，不代表電話已確認", () => {
  const base = createMockBaseD1Store();
  const hoursOnly: StoreVerificationRecord = {
    ...base,
    phone: null,
    contactVerification: {
      phone: {
        status: "unknown",
        confirmedAt: null,
        nextReviewDate: null,
        method: null,
        basis: null,
      },
      businessHours: base.contactVerification!.businessHours,
    },
  };
  const report = auditStoreVerificationRecord(hoursOnly, MOCK_TODAY);
  assert(report.contactAudits.businessHours.isConfirmed === true, "營業時間本身應為已確認");
  assert(report.contactAudits.phone.isConfirmed === false, "電話不得因地址或營業時間已確認就被推定已確認");
  assert(report.missingStoreFields.includes("phone"), "missingStoreFields 應包含 phone");
  return `phoneConfirmed=${report.contactAudits.phone.isConfirmed}, hoursConfirmed=${report.contactAudits.businessHours.isConfirmed}`;
});

runTest("D1-4", "電話或營業時間確認過期時，即使其他欄位完整也必須提醒並阻擋升級", () => {
  const base = createMockBaseD1Store();
  const expiredPhone: StoreVerificationRecord = {
    ...base,
    contactVerification: {
      phone: {
        status: "confirmed",
        confirmedAt: "2026-08-01",
        nextReviewDate: "2026-11-01",
        method: "phone_inquiry",
        basis: "[MOCK] 舊電話確認紀錄",
      },
      businessHours: base.contactVerification!.businessHours,
    },
  };
  const phoneReport = auditStoreVerificationRecord(expiredPhone, MOCK_TODAY);
  const phoneGate = canPromoteStoreVerification(expiredPhone, MOCK_TODAY);
  assert(phoneReport.contactAudits.phone.isExpired === true, "電話應被標記為已過期");
  assert(phoneReport.contactAudits.phone.isConfirmed === false, "過期電話不得視為有效確認");
  assert(phoneReport.contactWarnings.some((w) => w.includes("電話") && w.includes("過期")), "應提出電話過期提醒");
  assert(phoneReport.promotionAllowed === false && phoneGate.allowed === false, "電話過期必須阻擋升級");

  const expiredHoursNoReview: StoreVerificationRecord = {
    ...base,
    contactVerification: {
      phone: base.contactVerification!.phone,
      businessHours: {
        status: "confirmed",
        confirmedAt: "2026-09-01",
        nextReviewDate: null,
        method: "in_person_inquiry",
        basis: "[MOCK] 超過 90 天之營業時間確認",
      },
    },
  };
  const hoursReport = auditStoreVerificationRecord(expiredHoursNoReview, MOCK_TODAY);
  const hoursGate = canPromoteStoreVerification(expiredHoursNoReview, MOCK_TODAY);
  assert(hoursReport.contactAudits.businessHours.isExpired === true, "超過 90 天之營業時間應標記過期");
  assert(hoursReport.promotionAllowed === false && hoursGate.allowed === false, "營業時間過期必須阻擋升級");
  return `expiredPhoneBlocked=true, expiredHours90dBlocked=true`;
});

runTest("D1-5", "缺少確認依據或可追溯來源（sourceReferences）時不得視為已確認", () => {
  const base = createMockBaseD1Store();
  const missingBasis: StoreVerificationRecord = {
    ...base,
    contactVerification: {
      phone: {
        ...base.contactVerification!.phone,
        basis: null,
      },
      businessHours: base.contactVerification!.businessHours,
    },
  };
  const basisReport = auditStoreVerificationRecord(missingBasis, MOCK_TODAY);
  const basisGate = canPromoteStoreVerification(missingBasis, MOCK_TODAY);
  assert(basisReport.contactAudits.phone.isConfirmed === false, "缺少 basis 不得視為已確認");
  assert(basisGate.allowed === false, "缺少電話 basis 必須阻擋升級");

  const missingSources: StoreVerificationRecord = {
    ...base,
    sourceReferences: [],
  };
  const sourceReport = auditStoreVerificationRecord(missingSources, MOCK_TODAY);
  const sourceGate = canPromoteStoreVerification(missingSources, MOCK_TODAY);
  assert(
    sourceReport.contactAudits.phone.isConfirmed === false &&
      sourceReport.contactAudits.businessHours.isConfirmed === false,
    "缺少 sourceReferences 時電話與營業時間皆不得視為已確認",
  );
  assert(
    sourceReport.missingVerificationBasis.includes("store.sourceReferences"),
    "稽核報告應列出缺少 store.sourceReferences",
  );
  assert(sourceGate.allowed === false, "缺少 sourceReferences 必須阻擋升級");
  return `missingBasisBlocked=true, missingSourcesBlocked=true`;
});

runTest("D1-6", "既有 C3 核實與升級檢查與正式空陣列維持一致", () => {
  assert(VERIFIED_STORES.length === 0, "VERIFIED_STORES 必須保持空陣列");
  assert(VERIFIED_MEALS.length === 0, "VERIFIED_MEALS 必須保持空陣列");
  assert(DRAFT_MEALS.length === 0, "DRAFT_MEALS 必須保持空陣列");
  assert(VERIFIED_MEAL_CATALOG.length === 0, "VERIFIED_MEAL_CATALOG 必須保持空陣列");
  const report0 = auditStoreVerificationRecord(UNCONTACTED_STORE, MOCK_TODAY);
  assert(report0.promotionAllowed === false, "未聯絡店家仍不得允許升級");
  assert(report0.contactAudits.phone.isConfirmed === false, "未聯絡店家電話維持未確認");
  assert(report0.contactAudits.businessHours.isConfirmed === false, "未聯絡店家營業時間維持未確認");
  return `formalEmpty=true, uncontactedAllowed=${report0.promotionAllowed}`;
});

// ===== Phase 4D1.1: 店家聯絡資訊升級安全門檻補強測試（D1.1-1 ~ D1.1-6） =====
function createLegacyStoreWithoutContactVerification(): StoreVerificationRecord {
  return {
    candidateStoreId: "mock-legacy-store",
    progress: "confirmed",
    actualSignageName: "[MOCK] 舊版核實測試店",
    confirmedAddress: "[MOCK] 舊版測試路1號",
    isCurrentlyOperating: true,
    confirmedAt: "2026-12-20",
    verificationMethod: "in_person_inquiry",
    verifiedByOrSourceNote: "[MOCK] 現場詢問店長",
    menuInfoConsent: true,
    unconfirmedFields: [],
    nextReviewDate: "2027-03-20",
    mealChecklists: [],
  };
}

runTest("D1.1-1", "舊版紀錄缺少 contactVerification，仍可正常執行稽核且不發生例外", () => {
  const legacy = createLegacyStoreWithoutContactVerification();
  const report = auditStoreVerificationRecord(legacy, MOCK_TODAY);
  assert(report.contactAudits.phone.isConfirmed === false, "缺少 contactVerification 時電話必須視為未確認");
  assert(
    report.contactAudits.businessHours.isConfirmed === false,
    "缺少 contactVerification 時營業時間必須視為未確認",
  );
  assert(
    report.missingVerificationBasis.includes("contactVerification.phone") &&
      report.missingVerificationBasis.includes("contactVerification.businessHours"),
    "稽核報告必須列出缺少兩項獨立確認紀錄",
  );
  assert(report.contactWarnings.length >= 2, "應提出電話與營業時間缺少獨立確認紀錄之提醒");
  return `noThrow=true, phoneConfirmed=false, hoursConfirmed=false, warnings=${report.contactWarnings.length}`;
});

runTest("D1.1-2", "舊版紀錄即使其他店家資料全部符合條件，缺少 contactVerification 仍不得升級", () => {
  const legacy = createLegacyStoreWithoutContactVerification();
  const gate = canPromoteStoreVerification(legacy, MOCK_TODAY);
  const report = auditStoreVerificationRecord(legacy, MOCK_TODAY);
  assert(gate.allowed === false, "缺少 contactVerification 時 canPromoteStoreVerification 不得放行");
  assert(
    gate.blockingReasons.some((r) => r.includes("contactVerification")),
    "blockingReasons 必須明確包含 contactVerification",
  );
  assert(report.promotionAllowed === false, "auditStoreVerificationRecord.promotionAllowed 必須為 false");
  assert(
    report.blockingReasons.some((r) => r.includes("contactVerification")),
    "auditStoreVerificationRecord 必須呈現相同的 contactVerification 阻擋原因",
  );
  return `gateAllowed=${gate.allowed}, auditAllowed=${report.promotionAllowed}, blockers=${gate.blockingReasons.length}`;
});

runTest("D1.1-3", "缺少電話確認紀錄時，不得升級", () => {
  const base = createMockBaseD1Store();
  const missingPhoneRecord = {
    ...base,
    contactVerification: {
      phone: undefined as unknown as NonNullable<StoreVerificationRecord["contactVerification"]>["phone"],
      businessHours: base.contactVerification!.businessHours,
    },
  };
  const missingPhoneGate = canPromoteStoreVerification(missingPhoneRecord, MOCK_TODAY);
  const missingPhoneAudit = auditStoreVerificationRecord(missingPhoneRecord, MOCK_TODAY);
  assert(missingPhoneGate.allowed === false, "缺少電話確認物件不得升級");
  assert(missingPhoneAudit.contactAudits.phone.isConfirmed === false, "缺少電話確認物件不得視為已確認");
  assert(missingPhoneAudit.promotionAllowed === false, "稽核結果必須禁止升級");

  const unknownPhoneRecord: StoreVerificationRecord = {
    ...base,
    contactVerification: {
      phone: {
        status: "unknown",
        confirmedAt: null,
        nextReviewDate: null,
        method: null,
        basis: null,
      },
      businessHours: base.contactVerification!.businessHours,
    },
  };
  const unknownPhoneGate = canPromoteStoreVerification(unknownPhoneRecord, MOCK_TODAY);
  assert(unknownPhoneGate.allowed === false, "電話狀態為 unknown 時不得升級");
  assert(
    unknownPhoneGate.blockingReasons.some((r) => r.includes("電話")),
    "阻擋原因應指出電話未確認",
  );
  return `missingPhoneBlocked=true, unknownPhoneBlocked=true`;
});

runTest("D1.1-4", "缺少營業時間確認紀錄時，不得升級", () => {
  const base = createMockBaseD1Store();
  const missingHoursRecord = {
    ...base,
    contactVerification: {
      phone: base.contactVerification!.phone,
      businessHours: undefined as unknown as NonNullable<StoreVerificationRecord["contactVerification"]>["businessHours"],
    },
  };
  const missingHoursGate = canPromoteStoreVerification(missingHoursRecord, MOCK_TODAY);
  const missingHoursAudit = auditStoreVerificationRecord(missingHoursRecord, MOCK_TODAY);
  assert(missingHoursGate.allowed === false, "缺少營業時間確認物件不得升級");
  assert(missingHoursAudit.contactAudits.businessHours.isConfirmed === false, "缺少營業時間確認物件不得視為已確認");
  assert(missingHoursAudit.promotionAllowed === false, "稽核結果必須禁止升級");

  const unknownHoursRecord: StoreVerificationRecord = {
    ...base,
    contactVerification: {
      phone: base.contactVerification!.phone,
      businessHours: {
        status: "unknown",
        confirmedAt: null,
        nextReviewDate: null,
        method: null,
        basis: null,
      },
    },
  };
  const unknownHoursGate = canPromoteStoreVerification(unknownHoursRecord, MOCK_TODAY);
  assert(unknownHoursGate.allowed === false, "營業時間狀態為 unknown 時不得升級");
  assert(
    unknownHoursGate.blockingReasons.some((r) => r.includes("營業時間")),
    "阻擋原因應指出營業時間未確認",
  );
  return `missingHoursBlocked=true, unknownHoursBlocked=true`;
});

runTest("D1.1-5", "電話與營業時間皆確認且證據完整時，不應額外阻擋升級", () => {
  const complete = createMockBaseD1Store();
  const gate = canPromoteStoreVerification(complete, MOCK_TODAY);
  const report = auditStoreVerificationRecord(complete, MOCK_TODAY);
  assert(gate.allowed === true, "完整確認之 [MOCK] 店家應可通過 canPromoteStoreVerification");
  assert(gate.blockingReasons.length === 0, "完整確認之 [MOCK] 店家不應有任何阻擋原因");
  assert(report.promotionAllowed === true, "完整確認之 [MOCK] 店家 audit promotionAllowed 應為 true");
  assert(
    report.contactAudits.phone.isConfirmed === true &&
      report.contactAudits.businessHours.isConfirmed === true,
    "電話與營業時間皆應判定為已確認",
  );
  return `gateAllowed=${gate.allowed}, auditAllowed=${report.promotionAllowed}, blockers=${gate.blockingReasons.length}`;
});

runTest("D1.1-6", "原本 C3 與 D1 核實標準及正式空陣列維持完整", () => {
  assert(VERIFIED_STORES.length === 0, "VERIFIED_STORES 必須保持空陣列");
  assert(VERIFIED_MEALS.length === 0, "VERIFIED_MEALS 必須保持空陣列");
  assert(DRAFT_MEALS.length === 0, "DRAFT_MEALS 必須保持空陣列");
  assert(VERIFIED_MEAL_CATALOG.length === 0, "VERIFIED_MEAL_CATALOG 必須保持空陣列");
  const gate0 = canPromoteStoreVerification(UNCONTACTED_STORE, MOCK_TODAY);
  const audit0 = auditStoreVerificationRecord(UNCONTACTED_STORE, MOCK_TODAY);
  assert(gate0.allowed === false && audit0.promotionAllowed === false, "未聯絡店家不得升級");
  return `formalEmpty=true, uncontactedBlocked=true`;
});

// ===== Phase E3: 雙資料庫隔離與推薦測試（DM1 ~ DM6） =====
runTest("DM1", "DEMO_STORES 與 DEMO_MEALS 具完整 DEMO 標記、前綴與有效關聯", () => {
  assert(DEMO_STORES.length >= 8 && DEMO_STORES.length <= 12, "DEMO 店家數應介於 8~12 家");
  assert(DEMO_MEALS.length >= 30 && DEMO_MEALS.length <= 50, "DEMO 餐點數應介於 30~50 道");

  const storeIds = new Set<string>();
  const mealIds = new Set<string>();

  for (const store of DEMO_STORES) {
    assert(store.isDemo === true, `${store.id} isDemo 必須為 true`);
    assert(store.dataOrigin === "DEMO_SIMULATION", `${store.id} dataOrigin 必須為 DEMO_SIMULATION`);
    assert(store.id.startsWith("demo-store-"), `${store.id} 必須以 demo-store- 開頭`);
    assert(store.name.includes("DEMO 模擬"), `${store.id} 店名必須標示 DEMO 模擬`);
    assert(!storeIds.has(store.id), `DEMO 店家 ID 重複：${store.id}`);
    storeIds.add(store.id);
  }

  for (const meal of DEMO_MEALS) {
    assert(meal.isDemo === true, `${meal.id} isDemo 必須為 true`);
    assert(meal.isMock === true, `${meal.id} isMock 必須為 true`);
    assert(meal.dataOrigin === "DEMO_SIMULATION", `${meal.id} dataOrigin 必須為 DEMO_SIMULATION`);
    assert(meal.id.startsWith("demo-meal-"), `${meal.id} 必須以 demo-meal- 開頭`);
    assert(storeIds.has(meal.demoStoreId), `${meal.id} 的 demoStoreId ${meal.demoStoreId} 不存在`);
    assert(!mealIds.has(meal.id), `DEMO 餐點 ID 重複：${meal.id}`);
    mealIds.add(meal.id);
  }

  return `stores=${DEMO_STORES.length}, meals=${DEMO_MEALS.length}, uniqueAndIsolated=true`;
});

runTest("DM2", "DEMO_MEAL_CATALOG 全數通過驗證、強制 isMock: true 且阻擋孤兒與非 DEMO 資料", () => {
  assert(DEMO_MEAL_CATALOG.length === DEMO_MEALS.length, "DEMO_MEAL_CATALOG 數量應與有效 DEMO_MEALS 一致");
  const validMealIds: Set<string> = new Set(DEMO_MEALS.map((m) => m.id));

  for (const item of DEMO_MEAL_CATALOG) {
    assert(item.isMock === true, `${item.id} 轉換後必須強制 isMock === true`);
    assert(
      typeof item.storeCategory === "string" && item.storeCategory.includes("【DEMO 模擬】"),
      `${item.id} storeCategory 必須含【DEMO 模擬】`,
    );
    assert(validMealIds.has(item.id), `${item.id} 必須來自有效 DEMO_MEALS`);
  }

  const orphanResult = buildDemoMealCatalog(
    [{ ...DEMO_MEALS[0], demoStoreId: "demo-store-nonexistent" }],
    DEMO_STORES,
  );
  assert(orphanResult.length === 0, "孤兒 demoStoreId 餐點必須被阻擋");

  const nonDemoMeal = {
    ...DEMO_MEALS[0],
    isDemo: false,
  } as unknown as (typeof DEMO_MEALS)[number];
  assert(buildDemoMealCatalog([nonDemoMeal], DEMO_STORES).length === 0, "isDemo !== true 的餐點必須被阻擋");

  const wrongOriginStore = {
    ...DEMO_STORES[0],
    dataOrigin: "STORE_CONFIRMED",
  } as unknown as (typeof DEMO_STORES)[number];
  assert(toDemoMealItem(DEMO_MEALS[0], wrongOriginStore) === null, "非 DEMO_SIMULATION 店家必須被阻擋");

  return `catalog=${DEMO_MEAL_CATALOG.length}, allMock=true, invalidBlocked=true`;
});

runTest("DM3", "正式資料庫保持空陣列且正式載入器拒絕任何強制轉型傳入之 DEMO 資料", () => {
  assert(VERIFIED_STORES.length === 0, "VERIFIED_STORES 必須保持空陣列");
  assert(VERIFIED_MEALS.length === 0, "VERIFIED_MEALS 必須保持空陣列");
  assert(DRAFT_MEALS.length === 0, "DRAFT_MEALS 必須保持空陣列");
  assert(VERIFIED_MEAL_CATALOG.length === 0, "VERIFIED_MEAL_CATALOG 必須保持空陣列");

  // 僅於測試中強制轉型模擬誤傳情境，不修改正式載入器
  const forcedStores = DEMO_STORES.map((s) => ({
    ...s,
    address: "mock",
    source: "store_confirmed",
    lastConfirmedAt: "2026-12-20",
    validUntil: "2027-03-20",
    status: "active",
  })) as unknown as StoreRecord[];

  const forcedMealsFromDemo = DEMO_MEALS.map((m) => ({
    ...m,
    storeId: m.demoStoreId,
    visibleIngredients: m.ingredients,
    estimatedMinutesSource: "mock",
    source: "store_confirmed",
    verification: {
      brothInfo: m.brothInfo,
      sauceInfo: m.sauceInfo,
      seasoningInfo: m.seasoningInfo,
      fullIngredientsConfirmed: m.fullIngredientsListed,
      meatConfirmation: {
        pork: "confirmed",
        beef: "confirmed",
        lamb: "confirmed",
      },
      confirmedAt: "2026-12-20",
      verificationMethod: "in_person_inquiry",
      verificationBasis: "mock",
    },
    lastUpdatedAt: "2026-12-20",
  })) as unknown as MenuMealRecord[];

  const forcedCatalogFromDemo = buildVerifiedMealCatalog(forcedMealsFromDemo, forcedStores, MOCK_TODAY);
  assert(forcedCatalogFromDemo.length === 0, "正式載入器必須拒絕所有 DEMO 餐點");

  const forcedFromMealItems = buildVerifiedMealCatalog(
    DEMO_MEAL_CATALOG as unknown as MenuMealRecord[],
    forcedStores,
    MOCK_TODAY,
  );
  assert(forcedFromMealItems.length === 0, "正式載入器必須拒絕所有 DEMO_MEAL_CATALOG 項目");

  const realModeEval = evaluateLunchRecommendation("想吃飯 120元 15分鐘", VERIFIED_MEAL_CATALOG);
  assert(realModeEval.status === "insufficient_data", "REAL 模式空庫不得落回 DEMO 資料");
  return `formalEmpty=true, forcedRejected=true, realEval=${realModeEval.status}`;
});

runTest("DM4", "DEMO_MEAL_CATALOG 可依飯/麵/忌口/素食/預算/空堂時間正確篩選", () => {
  const riceEval = evaluateLunchRecommendation("想吃飯 120元以內 15分鐘", DEMO_MEAL_CATALOG);
  assert(riceEval.status === "success", "飯類查詢應回傳 success");
  assert(riceEval.matches.length > 0, "飯類查詢應有符合結果");
  assert(riceEval.matches[0].meal.starchType === "rice", "偏好飯類時首選應為飯類");
  assert(
    riceEval.matches.every((m) => (m.totalPrice ?? 9999) <= 120 && (m.estimatedMinutes ?? 9999) <= 15),
    "所有飯類推薦皆須符合預算與時間上限",
  );

  const noodleEval = evaluateLunchRecommendation("想吃麵 100元以內 10分鐘", DEMO_MEAL_CATALOG);
  assert(noodleEval.status === "success", "麵類查詢應回傳 success");
  assert(noodleEval.matches[0].meal.starchType === "noodle", "偏好麵類時首選應為麵類");

  const noRiceEval = evaluateLunchRecommendation("不吃飯 100元以內 10分鐘", DEMO_MEAL_CATALOG);
  assert(noRiceEval.status === "success", "不吃飯查詢應回傳 success");
  assert(
    noRiceEval.matches.every((m) => m.meal.starchType !== "rice"),
    "不吃飯結果不得包含飯類餐點",
  );

  const noPorkEval = evaluateLunchRecommendation("不吃豬肉 150元以內 15分鐘", DEMO_MEAL_CATALOG);
  assert(noPorkEval.status === "success", "不吃豬肉查詢應回傳 success");
  assert(
    noPorkEval.matches.every((m) => m.meal.hasPork === false && isIngredientFullyConfirmed(m.meal)),
    "不吃豬肉結果必須為 hasPork===false 且完整成分已確認",
  );

  const noBeefEval = evaluateLunchRecommendation("不吃牛肉 150元以內 15分鐘", DEMO_MEAL_CATALOG);
  assert(noBeefEval.status === "success", "不吃牛肉查詢應回傳 success");
  assert(
    noBeefEval.matches.every((m) => m.meal.hasBeef === false && isIngredientFullyConfirmed(m.meal)),
    "不吃牛肉結果必須為 hasBeef===false 且完整成分已確認",
  );

  const noLambEval = evaluateLunchRecommendation("不吃羊肉 150元以內 15分鐘", DEMO_MEAL_CATALOG);
  assert(noLambEval.status === "success", "不吃羊肉查詢應回傳 success");
  assert(
    noLambEval.matches.every((m) => m.meal.hasLamb === false && isIngredientFullyConfirmed(m.meal)),
    "不吃羊肉結果必須為 hasLamb===false 且完整成分已確認",
  );

  const vegNoSpicyEval = evaluateLunchRecommendation("吃素 不吃辣 90元以內 10分鐘", DEMO_MEAL_CATALOG);
  assert(vegNoSpicyEval.status === "success", "素食不吃辣查詢應回傳 success");
  assert(
    vegNoSpicyEval.matches.every(
      (m) =>
        m.meal.isVegetarian === true &&
        m.meal.hasSpicy === false &&
        (m.totalPrice ?? 9999) <= 90 &&
        (m.estimatedMinutes ?? 9999) <= 10,
    ),
    "素食不吃辣結果皆須符合素食、無辣、預算與空堂時間條件",
  );

  return `rice=${riceEval.matches.length}, noodle=${noodleEval.matches.length}, noRice=${noRiceEval.matches.length}, vegNoSpicy=${vegNoSpicyEval.matches.length}`;
});

runTest("DM5", "DEMO 推薦引擎可正確回傳 success、no_match 與 insufficient_data 三種狀態", () => {
  const successEval = evaluateLunchRecommendation("想吃麵 不吃辣 80元以內 10分鐘", DEMO_MEAL_CATALOG);
  assert(successEval.status === "success", "一般可滿足條件應回傳 success");

  // 使用已確認且皆為飯類或超過 10 元的 DEMO 子集測試確定排除之 no_match
  const confirmedOnlySubset = DEMO_MEAL_CATALOG.filter((m) =>
    ["demo-meal-01", "demo-meal-02", "demo-meal-06", "demo-meal-11"].includes(m.id),
  );
  const noMatchEval = evaluateLunchRecommendation(
    "預算 20元 不吃飯 不吃麵 5分鐘內",
    confirmedOnlySubset,
  );
  assert(noMatchEval.status === "no_match", "全部可確定排除時應回傳 no_match");
  assert(noMatchEval.matches.length === 0 && noMatchEval.rejectedCount === 4, "應全部計入排除");

  const insufficientEval = evaluateLunchRecommendation("不吃豬肉 100元以內 10分鐘", [
    DEMO_MEAL_CATALOG.find((m) => m.id === "demo-meal-38")!,
  ]);
  assert(insufficientEval.status === "insufficient_data", "資料缺漏時應回傳 insufficient_data");
  return `statuses=[${successEval.status}, ${noMatchEval.status}, ${insufficientEval.status}]`;
});

runTest("DM6", "DEMO 未確認成分、未知價格、未標免費 0 元、組合缺價、未知時間與豬牛羊獨立性皆符合安全規則", () => {
  const byId = (id: string) => {
    const found = DEMO_MEAL_CATALOG.find((m) => m.id === id);
    assert(found !== undefined, `找不到 DEMO 餐點 ${id}`);
    return found!;
  };

  // 1. 成分未確認不得當成已確認推薦
  const unconfirmed28 = byId("demo-meal-28");
  const unconfirmed39 = byId("demo-meal-39");
  assert(
    evaluateLunchRecommendation("不吃豬肉", [unconfirmed28, unconfirmed39]).status ===
      "insufficient_data",
    "成分未確認餐點在忌口條件下必須回傳 insufficient_data",
  );

  // 2. 未知價格不得宣稱符合預算
  const unknownPrice24 = byId("demo-meal-24");
  assert(calculateMealTotalPrice(unknownPrice24) === null, "demo-meal-24 價格必須為 null");
  assert(
    evaluateLunchRecommendation("預算 150元", [unknownPrice24]).status === "insufficient_data",
    "未知價格餐點不得宣稱符合預算",
  );

  // 3. 未明確免費的 0 元必須視為 null（與明確免費品項對照）
  const unverifiedZero40 = byId("demo-meal-40");
  const explicitFree22 = byId("demo-meal-22");
  assert(calculateMealTotalPrice(unverifiedZero40) === null, "未標免費之 0 元必須轉為 null");
  assert(
    evaluateLunchRecommendation("預算 50元", [unverifiedZero40]).status === "insufficient_data",
    "未標免費之 0 元不得宣稱符合預算",
  );
  assert(calculateMealTotalPrice(explicitFree22) === 0, "明確免費之 0 元應保留為 0");
  assert(
    evaluateLunchRecommendation("預算 50元", [explicitFree22]).status === "success",
    "明確免費且已確認之品項應可符合預算",
  );

  // 4. 組合餐點任一子項缺價時，總價必須為 null 且不得宣稱符合預算
  const comboMissingSub23 = byId("demo-meal-23");
  assert(calculateMealTotalPrice(comboMissingSub23) === null, "子項缺價之組合總價必須為 null");
  assert(
    evaluateLunchRecommendation("預算 200元", [comboMissingSub23]).status === "insufficient_data",
    "子項缺價組合不得宣稱符合預算",
  );

  // 5. 製作時間未知時，不得宣稱符合有限空堂時間
  const unknownTime36 = byId("demo-meal-36");
  assert(unknownTime36.estimatedMinutes === null, "demo-meal-36 製作時間應為 null");
  assert(
    evaluateLunchRecommendation("空堂 20分鐘", [unknownTime36]).status === "insufficient_data",
    "製作時間未知餐點不得宣稱符合有限空堂時間",
  );

  // 6. 豬、牛、羊忌口彼此獨立，不可互相混淆
  const meatTrio = [byId("demo-meal-02"), byId("demo-meal-29"), byId("demo-meal-31")];
  const noPorkIds = evaluateLunchRecommendation("不吃豬肉", meatTrio).matches.map((m) => m.meal.id);
  const noBeefIds = evaluateLunchRecommendation("不吃牛肉", meatTrio).matches.map((m) => m.meal.id);
  const noLambIds = evaluateLunchRecommendation("不吃羊肉", meatTrio).matches.map((m) => m.meal.id);

  assert(
    !noPorkIds.includes("demo-meal-02") &&
      noPorkIds.includes("demo-meal-29") &&
      noPorkIds.includes("demo-meal-31"),
    "不吃豬肉只排除豬肉餐，不應誤排牛/羊",
  );
  assert(
    noBeefIds.includes("demo-meal-02") &&
      !noBeefIds.includes("demo-meal-29") &&
      noBeefIds.includes("demo-meal-31"),
    "不吃牛肉只排除牛肉餐，不應誤排豬/羊",
  );
  assert(
    noLambIds.includes("demo-meal-02") &&
      noLambIds.includes("demo-meal-29") &&
      !noLambIds.includes("demo-meal-31"),
    "不吃羊肉只排除羊肉餐，不應誤排豬/牛",
  );

  return `allSafetyGuards=true, independentMeats=[pork,beef,lamb]`;
});

// ===== Phase E7.1: DEMO 主餐／附餐分類與推薦排序測試 =====
runTest("E71-1", "40 筆 DEMO 餐點皆具合法 mealCategory，demo-meal-22 為 side 且 demo-meal-38 為 unknown", () => {
  const validCategories = new Set(["main", "side", "snack", "drink", "unknown"]);
  const counts: Record<string, number> = { main: 0, side: 0, snack: 0, drink: 0, unknown: 0 };

  assert(DEMO_MEALS.length === 40, `DEMO_MEALS 應為 40 筆，實際為 ${DEMO_MEALS.length}`);
  assert(DEMO_MEAL_CATALOG.length === 40, "DEMO_MEAL_CATALOG 應為 40 筆");

  for (const meal of DEMO_MEALS) {
    assert(validCategories.has(meal.mealCategory), `${meal.id} mealCategory 非法：${String(meal.mealCategory)}`);
    counts[meal.mealCategory] += 1;
    const loaded = DEMO_MEAL_CATALOG.find((item) => item.id === meal.id);
    assert(loaded !== undefined, `DEMO_MEAL_CATALOG 缺少 ${meal.id}`);
    assert(
      loaded!.mealCategory === meal.mealCategory,
      `${meal.id} 載入後 mealCategory 不一致（期望 ${meal.mealCategory}，實際 ${String(loaded!.mealCategory)}）`,
    );
  }

  const freeSoup = DEMO_MEAL_CATALOG.find((item) => item.id === "demo-meal-22")!;
  assert(freeSoup.mealCategory === "side", "demo-meal-22 免費附湯必須分類為 side");
  assert(freeSoup.price === 0 && freeSoup.isExplicitlyFree === true, "不得修改 demo-meal-22 原有價格");

  const dailySpecial = DEMO_MEAL_CATALOG.find((item) => item.id === "demo-meal-38")!;
  assert(dailySpecial.mealCategory === "unknown", "內容變動之每日主廚特餐應分類為 unknown");

  // 模擬誤傳非法 mealCategory 時，demoCatalogLoader 應回落為 unknown 而非 main
  const invalidCategoryMeal = {
    ...DEMO_MEALS[0],
    mealCategory: "invalid_cat",
  } as unknown as (typeof DEMO_MEALS)[number];
  const converted = toDemoMealItem(invalidCategoryMeal, DEMO_STORES[0]);
  assert(converted?.mealCategory === "unknown", "非法 mealCategory 必須正規化為 unknown");

  return `counts=${JSON.stringify(counts)}, soup=side, dailySpecial=unknown`;
});

runTest("E71-2", "有符合條件的主餐時，免費附湯與附餐／點心不得排在主餐之前", () => {
  const queries = [
    "不吃豬肉",
    "不吃牛肉",
    "不吃羊肉",
    "吃素",
    "不吃辣",
    "預算80元",
    "空堂5分鐘",
    "不吃飯，預算100元，空堂10分鐘",
  ];
  const orderRank: Record<string, number> = {
    main: 0,
    side: 1,
    snack: 2,
    drink: 3,
    unknown: 4,
  };

  for (const query of queries) {
    const evalRes = evaluateLunchRecommendation(query, DEMO_MEAL_CATALOG);
    assert(evalRes.status === "success", `「${query}」應回傳 success`);
    assert(evalRes.matches.length > 0, `「${query}」應有符合餐點`);
    assert(
      evalRes.matches[0].meal.mealCategory === "main",
      `「${query}」首選必須為主餐，實際為 ${evalRes.matches[0].meal.name} (${String(evalRes.matches[0].meal.mealCategory)})`,
    );
    assert(
      evalRes.matches[0].meal.id !== "demo-meal-22",
      `「${query}」有主餐時不得由免費附湯排第一`,
    );

    // 確認整個排序名單皆嚴格遵循 main -> side -> snack -> drink -> unknown
    for (let i = 1; i < evalRes.matches.length; i += 1) {
      const prevRank = orderRank[evalRes.matches[i - 1].meal.mealCategory ?? "unknown"];
      const currRank = orderRank[evalRes.matches[i].meal.mealCategory ?? "unknown"];
      assert(
        prevRank <= currRank,
        `「${query}」類別排序錯誤：${evalRes.matches[i - 1].meal.name}(${prevRank}) 排在 ${evalRes.matches[i].meal.name}(${currRank}) 前面`,
      );
    }
  }
  return `checkedQueries=${queries.length}, allMainFirst=true, strictCategoryOrder=true`;
});

runTest("E71-3", "想吃飯與想吃麵時，符合條件的對應主餐仍正常優先排序", () => {
  const riceEval = evaluateLunchRecommendation("想吃飯，預算120元，空堂15分鐘", DEMO_MEAL_CATALOG);
  assert(riceEval.status === "success", "想吃飯應回傳 success");
  assert(
    riceEval.matches[0].meal.mealCategory === "main" && riceEval.matches[0].meal.starchType === "rice",
    `想吃飯首選應為飯類主餐，實際為 ${riceEval.matches[0].meal.name}`,
  );
  assert(
    riceEval.matches[1].meal.mealCategory === "main" && riceEval.matches[1].meal.starchType === "rice",
    `想吃飯次選應為飯類主餐，實際為 ${riceEval.matches[1].meal.name}`,
  );

  const noodleEval = evaluateLunchRecommendation("想吃麵，預算100元，空堂10分鐘", DEMO_MEAL_CATALOG);
  assert(noodleEval.status === "success", "想吃麵應回傳 success");
  assert(
    noodleEval.matches[0].meal.mealCategory === "main" && noodleEval.matches[0].meal.starchType === "noodle",
    `想吃麵首選應為麵類主餐，實際為 ${noodleEval.matches[0].meal.name}`,
  );
  assert(
    noodleEval.matches[1].meal.mealCategory === "main" && noodleEval.matches[1].meal.starchType === "noodle",
    `想吃麵次選應為麵類主餐，實際為 ${noodleEval.matches[1].meal.name}`,
  );

  return `riceTop=${riceEval.matches[0].meal.name}, noodleTop=${noodleEval.matches[0].meal.name}`;
});

runTest("E71-4", "主餐不足或無主餐時，可使用合法附餐補足且不會被排除", () => {
  // 1. 僅有 1 道符合主餐 + 1 道免費附湯時，第 1 為主餐、第 2 由附湯補足
  const oneMainOneSide = DEMO_MEAL_CATALOG.filter((m) =>
    ["demo-meal-01", "demo-meal-22"].includes(m.id),
  );
  const mixedRes = evaluateLunchRecommendation("預算120元，空堂10分鐘", oneMainOneSide);
  assert(mixedRes.status === "success", "1 主餐 + 1 附湯應回傳 success");
  assert(mixedRes.matches.length === 2, "合法附餐不得被主餐優先排除");
  assert(mixedRes.matches[0].meal.id === "demo-meal-01", "第 1 名應為主餐 demo-meal-01");
  assert(mixedRes.matches[1].meal.id === "demo-meal-22", "第 2 名應由合法附湯 demo-meal-22 補足");

  // 2. 完全無符合主餐，預算 1 元僅有免費附湯符合時，仍應保留該合法附餐
  const sideOnlyRes = evaluateLunchRecommendation("預算1元", DEMO_MEAL_CATALOG);
  assert(sideOnlyRes.status === "success", "僅有免費附湯符合 1 元預算時應可推薦");
  assert(sideOnlyRes.matches.length === 1 && sideOnlyRes.matches[0].meal.id === "demo-meal-22", "應保留合法免費附湯");

  return `mixed=[${mixedRes.matches.map((m) => m.meal.id).join(",")}], sideOnly=${sideOnlyRes.matches[0].meal.id}`;
});

runTest("E71-5", "unknown 與缺漏類別不得被當成 main，且 REAL 缺欄位舊資料維持原排序", () => {
  const mockItems: MealItem[] = [
    {
      id: "mock-e71-unknown",
      name: "[MOCK] 未知類別超快免費項",
      price: 0,
      isExplicitlyFree: true,
      ingredients: ["蔬菜"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 食鹽",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: false,
      hasSpicy: false,
      starchType: "none",
      mealCategory: "unknown",
      isVegetarian: true,
      ingredientsConfirmed: true,
      estimatedMinutes: 1,
      isMock: true,
    },
    {
      id: "mock-e71-omitted",
      name: "[MOCK] 省略類別超快項",
      price: 10,
      ingredients: ["蔬菜"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 食鹽",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: false,
      hasSpicy: false,
      starchType: "none",
      isVegetarian: true,
      ingredientsConfirmed: true,
      estimatedMinutes: 2,
      isMock: true,
    },
    {
      id: "mock-e71-side",
      name: "[MOCK] 附餐小菜",
      price: 30,
      ingredients: ["青菜"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 食鹽",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: false,
      hasSpicy: false,
      starchType: "none",
      mealCategory: "side",
      isVegetarian: true,
      ingredientsConfirmed: true,
      estimatedMinutes: 4,
      isMock: true,
    },
    {
      id: "mock-e71-main",
      name: "[MOCK] 蔬菜主餐飯",
      price: 90,
      ingredients: ["白米飯", "青菜"],
      brothInfo: "[MOCK] 無湯底",
      sauceInfo: "[MOCK] 食鹽",
      fullIngredientsListed: true,
      hasPork: false,
      hasBeef: false,
      hasLamb: false,
      hasSpicy: false,
      starchType: "rice",
      mealCategory: "main",
      isVegetarian: true,
      ingredientsConfirmed: true,
      estimatedMinutes: 8,
      isMock: true,
    },
  ];

  const evalRes = evaluateLunchRecommendation("預算100元，空堂15分鐘", mockItems);
  assert(evalRes.status === "success", "mock 排序測試應回傳 success");
  const ids = evalRes.matches.map((m) => m.meal.id);
  assert(ids[0] === "mock-e71-main", "main 必須排第 1");
  assert(ids[1] === "mock-e71-side", "side 必須排在 unknown 與省略類別前");
  assert(ids[2] === "mock-e71-unknown" && ids[3] === "mock-e71-omitted", "unknown 與缺漏類別同級，依時間遞增排序");

  // 模擬舊版皆省略 mealCategory 的正式資料：維持原有時間／價格排序
  const legacyNoCategory = mockItems.map(({ mealCategory: _cat, ...rest }) => rest);
  const legacyRes = evaluateLunchRecommendation("預算100元，空堂15分鐘", legacyNoCategory);
  assert(
    legacyRes.matches[0].meal.id === "mock-e71-unknown",
    "全部缺少 mealCategory 時應維持原有最短時間優先行為",
  );

  return `order=[${ids.join(",")}], legacyFirst=${legacyRes.matches[0].meal.id}`;
});

runTest("E71-6", "main 類別不得繞過未確認成分/未知價格/未知時間門檻且 REAL 空庫嚴格隔離", () => {
  const unconfirmedMain: MealItem = {
    id: "mock-e71-unconfirmed-main",
    name: "[MOCK] 未確認成分主餐",
    price: 80,
    ingredients: ["雞肉", "白飯"],
    brothInfo: null,
    sauceInfo: null,
    fullIngredientsListed: false,
    hasPork: "unknown",
    hasBeef: "unknown",
    hasLamb: "unknown",
    hasSpicy: false,
    starchType: "rice",
    mealCategory: "main",
    isVegetarian: false,
    ingredientsConfirmed: false,
    estimatedMinutes: 5,
    isMock: true,
  };
  const unknownPriceMain: MealItem = {
    ...unconfirmedMain,
    id: "mock-e71-unknown-price-main",
    name: "[MOCK] 未知價格主餐",
    price: null,
    brothInfo: "[MOCK] 無湯底",
    sauceInfo: "[MOCK] 食鹽",
    fullIngredientsListed: true,
    hasPork: false,
    hasBeef: false,
    hasLamb: false,
    ingredientsConfirmed: true,
  };
  const unknownTimeMain: MealItem = {
    ...unknownPriceMain,
    id: "mock-e71-unknown-time-main",
    name: "[MOCK] 未知時間主餐",
    price: 80,
    estimatedMinutes: null,
  };

  assert(
    evaluateLunchRecommendation("不吃豬肉", [unconfirmedMain]).status === "insufficient_data",
    "即使為 main，未確認成分在忌口條件下仍須為 insufficient_data",
  );
  assert(
    evaluateLunchRecommendation("預算100元", [unknownPriceMain]).status === "insufficient_data",
    "即使為 main，未知價格在預算條件下仍須為 insufficient_data",
  );
  assert(
    evaluateLunchRecommendation("空堂15分鐘", [unknownTimeMain]).status === "insufficient_data",
    "即使為 main，未知時間在空堂條件下仍須為 insufficient_data",
  );

  assert(VERIFIED_STORES.length === 0, "VERIFIED_STORES 必須保持空陣列");
  assert(VERIFIED_MEALS.length === 0, "VERIFIED_MEALS 必須保持空陣列");
  assert(DRAFT_MEALS.length === 0, "DRAFT_MEALS 必須保持空陣列");
  assert(VERIFIED_MEAL_CATALOG.length === 0, "VERIFIED_MEAL_CATALOG 必須保持空陣列");
  assert(
    evaluateLunchRecommendation("想吃飯 120元 15分鐘", VERIFIED_MEAL_CATALOG).status ===
      "insufficient_data",
    "REAL 空資料庫必須回傳 insufficient_data",
  );

  return `mainSafetyGuards=true, realIsolatedAndEmpty=true`;
});

// ===== Phase E7.3: 飲食條件衝突偵測與提醒測試（A ~ I） =====
runTest("E73-A", "「吃素，但想吃牛肉」應辨識衝突並回傳 insufficient_data", () => {
  const res = evaluateLunchRecommendation("吃素，但想吃牛肉", DEMO_MEAL_CATALOG);
  assert(res.status === "insufficient_data", `expected insufficient_data, got ${res.status}`);
  assert((res.conflicts?.length ?? 0) > 0, "應偵測到飲食條件衝突");
  assert(
    res.conflicts!.some((c) => c.code === "vegetarian_vs_beef"),
    "應回報 vegetarian_vs_beef 衝突代碼",
  );
  assert(res.matches.length === 0, "衝突時不得回傳推薦餐點");
  assert(res.recommendation.推薦餐點.includes(DIETARY_CONFLICT_REMINDER), "應包含衝突提醒文案");
  return `status=${res.status}, conflicts=[${res.conflicts!.map((c) => c.code).join(",")}]`;
});

runTest("E73-B", "「不吃豬肉，但想吃滷肉飯」應辨識衝突並支援不能吃/避免否定詞", () => {
  const queries = [
    "不吃豬肉，但想吃滷肉飯",
    "不能吃豬肉，但想吃滷肉飯",
    "避免豬肉，但想吃滷肉飯",
  ];
  for (const q of queries) {
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert(res.status === "insufficient_data", `「${q}」expected insufficient_data, got ${res.status}`);
    assert(
      res.conflicts?.some((c) => c.code === "avoid_pork_vs_want_pork") === true,
      `「${q}」應偵測 avoid_pork_vs_want_pork`,
    );
    assert(res.matches.length === 0, `「${q}」衝突時不得提供推薦`);
  }
  return `checked=${queries.length}, allDetected=avoid_pork_vs_want_pork`;
});

runTest("E73-C", "「不吃辣，但想吃麻辣鍋」應辨識衝突", () => {
  const res = evaluateLunchRecommendation("不吃辣，但想吃麻辣鍋", DEMO_MEAL_CATALOG);
  assert(res.status === "insufficient_data", `expected insufficient_data, got ${res.status}`);
  assert(
    res.conflicts?.some((c) => c.code === "avoid_spicy_vs_want_spicy") === true,
    "應偵測 avoid_spicy_vs_want_spicy",
  );
  assert(res.matches.length === 0, "衝突時不得提供推薦");
  return `status=${res.status}, conflicts=[${res.conflicts!.map((c) => c.code).join(",")}]`;
});

runTest("E73-D", "「不吃牛肉，想吃素」不得誤判衝突", () => {
  const conflicts = detectDietaryConflicts("不吃牛肉，想吃素");
  assert(conflicts.length === 0, `不應誤判衝突，實際：${JSON.stringify(conflicts)}`);
  const res = evaluateLunchRecommendation("不吃牛肉，想吃素", DEMO_MEAL_CATALOG);
  assert(res.status === "success", `expected success, got ${res.status}`);
  assert(
    res.matches.every((m) => m.meal.isVegetarian === true && m.meal.hasBeef === false),
    "仍須嚴格遵守素食與不吃牛肉條件",
  );
  return `conflicts=0, status=${res.status}, matches=${res.matches.length}`;
});

runTest("E73-E", "「不吃辣，想吃雞肉飯」與「不吃辣，想吃不辣的雞肉飯」不得誤判衝突", () => {
  for (const q of ["不吃辣，想吃雞肉飯", "不吃辣，想吃不辣的雞肉飯"]) {
    const conflicts = detectDietaryConflicts(q);
    assert(conflicts.length === 0, `「${q}」不應誤判衝突`);
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert(res.status === "success", `「${q}」expected success, got ${res.status}`);
    assert(res.matches.every((m) => m.meal.hasSpicy === false), "仍須遵守不吃辣安全門檻");
  }
  return `conflicts=0, spicySafetyPreserved=true`;
});

runTest("E73-F", "「想吃牛肉麵」不得誤判衝突", () => {
  const conflicts = detectDietaryConflicts("想吃牛肉麵");
  assert(conflicts.length === 0, "想吃牛肉麵不應誤判衝突");
  const res = evaluateLunchRecommendation("想吃牛肉麵", DEMO_MEAL_CATALOG);
  assert(res.status === "success", `expected success, got ${res.status}`);
  return `conflicts=0, status=${res.status}, matches=${res.matches.length}`;
});

runTest("E73-G", "「不吃豬肉，也不吃牛肉」與多重否定／非肯定語句不得誤判衝突", () => {
  const safeQueries = [
    "不吃豬肉，也不吃牛肉",
    "不能吃豬肉，避免滷肉飯",
    "不吃辣",
    "吃素，想問牛肉麵店有沒有素食",
    "不想吃素，想吃牛肉",
  ];
  for (const q of safeQueries) {
    const conflicts = detectDietaryConflicts(q);
    assert(conflicts.length === 0, `「${q}」不應誤判衝突，實際：${JSON.stringify(conflicts)}`);
  }
  const res = evaluateLunchRecommendation("不吃豬肉，也不吃牛肉", DEMO_MEAL_CATALOG);
  assert(res.status === "success", "多重否定查詢應正常回傳 success");
  assert(
    res.matches.every((m) => m.meal.hasPork === false && m.meal.hasBeef === false),
    "仍須同時排除豬肉與牛肉",
  );
  return `safeQueries=${safeQueries.length}, allNoConflict=true`;
});

runTest("E73-H", "明確衝突時不得回傳 success、不得產生推薦或點餐話術且優先攔截空 REAL 庫", () => {
  const demoConflict = evaluateLunchRecommendation("我吃素，但想吃牛肉。", DEMO_MEAL_CATALOG);
  assert(demoConflict.status !== "success", "衝突時不得回傳 success");
  assert(demoConflict.status === "insufficient_data", "衝突時應回傳 insufficient_data");
  assert(demoConflict.matches.length === 0, "衝突時 matches 必須為空");
  assert(demoConflict.reasons.length > 0, "衝突時 reasons 必須說明原因");
  assert(demoConflict.recommendation.推薦店家類型.includes("飲食條件衝突"), "標題應清楚標示飲食條件衝突");
  assert(demoConflict.recommendation.一鍵點餐話術.includes("暫不產生點餐話術"), "衝突時不得產生點餐話術");

  const realConflict = evaluateLunchRecommendation("我吃素，但想吃牛肉。", VERIFIED_MEAL_CATALOG);
  assert(realConflict.status === "insufficient_data", "REAL 空庫遇衝突亦須回傳 insufficient_data");
  assert((realConflict.conflicts?.length ?? 0) > 0, "REAL 空庫遇衝突亦應回報衝突原因");
  return `demoStatus=${demoConflict.status}, realConflictCaught=true, noScript=true`;
});

runTest("E73-I", "沒有衝突時原有 DEMO 主餐優先與 REAL 空庫行為維持正常", () => {
  const riceEval = evaluateLunchRecommendation("想吃飯，預算120元，空堂15分鐘", DEMO_MEAL_CATALOG);
  assert(riceEval.status === "success", "無衝突飯類查詢應回傳 success");
  assert((riceEval.conflicts?.length ?? 0) === 0, "無衝突查詢 conflicts 應為空");
  assert(riceEval.matches[0]?.meal.mealCategory === "main", "仍維持主餐優先排序");

  const realEmpty = evaluateLunchRecommendation("想吃飯，預算120元，空堂15分鐘", VERIFIED_MEAL_CATALOG);
  assert(realEmpty.status === "insufficient_data", "無衝突 REAL 空庫仍應回傳 insufficient_data");
  assert((realEmpty.conflicts?.length ?? 0) === 0, "無衝突 REAL 空庫不應誤報衝突");
  return `demoTop=${riceEval.matches[0].meal.name}, realEmptyStatus=${realEmpty.status}`;
});

/* === E7.3 補強：真實說法的飲食限制不得被默默忽略 === */

runTest("E73-J", "並列忌口（不吃豬肉和牛肉、不吃豬牛羊、不吃牛、羊）必須全部生效", () => {
  const cases: Array<[string, Array<"hasPork" | "hasBeef" | "hasLamb">]> = [
    ["不吃豬肉和牛肉", ["hasPork", "hasBeef"]],
    ["不吃豬牛羊", ["hasPork", "hasBeef", "hasLamb"]],
    ["不吃牛、羊", ["hasBeef", "hasLamb"]],
    ["不吃豬肉，牛肉，羊肉", ["hasPork", "hasBeef", "hasLamb"]],
    ["牛肉不行", ["hasBeef"]],
    ["除了牛肉都可以", ["hasBeef"]],
    ["我不能吃的是豬肉", ["hasPork"]],
  ];
  for (const [q, flags] of cases) {
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert(res.status === "success", `「${q}」應為 success，實際 ${res.status}`);
    for (const f of flags) {
      assert(res.matches.every((m) => m.meal[f] === false), `「${q}」未排除 ${f}`);
    }
  }
  return `cases=${cases.length}`;
});

runTest("E73-K", "過敏一律不得列為安全推薦，且明確含過敏原者必須排除", () => {
  const cases: Array<[string, string]> = [
    ["我對花生過敏", "毛豆堅果溫沙拉"],
    ["海鮮過敏", "當季鮮魚湯"],
    ["對蝦過敏", "鮮蝦雲吞湯加燙青菜組合"],
    ["對牛肉過敏", "清燉牛肉湯麵"],
    ["過敏原是蛋", "地瓜嫩蛋能量碗"],
  ];
  for (const [q, bad] of cases) {
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert(res.status === "insufficient_data", `「${q}」不得推薦，實際 ${res.status}`);
    assert(res.matches.length === 0, `「${q}」matches 應為空`);
    assert(res.rejectedMeals?.some((r) => r.name === bad) === true, `「${q}」應排除 ${bad}`);
    assert(!res.unconfirmedCandidates.some((c) => c.meal.name === bad), `「${q}」不得把 ${bad} 列為待確認`);
  }
  for (const q of ["芒果過敏", "我會過敏", "乳糖不耐", "清真"]) {
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert(res.status === "insufficient_data", `「${q}」不得直接推薦，實際 ${res.status}`);
  }
  const none = evaluateLunchRecommendation("我沒有過敏，想吃麵", DEMO_MEAL_CATALOG);
  assert(none.status === "success", "「沒有過敏」不應被當成過敏");
  return `cases=${cases.length + 5}`;
});

runTest("E73-L", "海鮮、雞肉、蛋、內臟與全素等限制必須真正排除", () => {
  const cases: Array<[string, RegExp]> = [
    ["不吃海鮮", /魚|蝦|蛤/],
    ["不吃雞肉", /雞(?!蛋)/],
    ["不吃蛋", /蛋/],
    ["全素", /蛋|蔥|蒜|豬|牛肉|雞/],
    ["純素", /蛋|蔥|蒜|豬|牛肉|雞/],
    ["不吃肉", /豬|牛肉|羊|雞(?!蛋)|魚|蝦/],
    ["不要香菇", /香菇/],
  ];
  for (const [q, bad] of cases) {
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert(res.matches.length > 0, `「${q}」應仍有可推薦餐點`);
    const leaked = res.matches.find((m) => bad.test([m.meal.name, ...m.meal.ingredients].join(" ")));
    assert(!leaked, `「${q}」漏放 ${leaked?.meal.name}`);
  }
  return `cases=${cases.length}`;
});

runTest("E73-M", "擴充限制的衝突要攔截，素料與否定句不得誤判", () => {
  for (const q of ["我吃素但想吃雞腿飯", "吃素，想吃魚", "不吃雞肉但想吃雞腿飯", "對蝦過敏但想吃鮮蝦麵"]) {
    const res = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    assert((res.conflicts?.length ?? 0) > 0, `「${q}」應辨識衝突`);
  }
  for (const q of [
    "吃素，想吃素滷肉飯",
    "不吃豬肉和牛肉，想吃麵",
    "想吃沒有牛肉的麵",
    "不喝牛奶，想吃牛肉麵",
    "不吃蛋，想吃雞腿飯",
    "不吃太多，想吃飯",
  ]) {
    const conflicts = detectDietaryConflicts(q);
    assert(conflicts.length === 0, `「${q}」誤判：${JSON.stringify(conflicts)}`);
  }
  assert(!parseUserQuery("不要牛奶").avoidBeef, "「不要牛奶」不是不吃牛肉");
  assert(!parseUserQuery("我不是吃素的").isVegetarian, "「不是吃素」不應視為素食");
  return "conflict/no-conflict ok";
});

runTest("E73-N", "中文數字的預算與時間、跨 12 點的空堂必須讀懂", () => {
  const budgets: Array<[string, number]> = [
    ["一百元以內", 100], ["預算一百五", 150], ["一百二十塊", 120], ["兩百以內", 200], ["100元", 100],
  ];
  for (const [q, n] of budgets) {
    const got = parseUserQuery(q).budget;
    assert(got === n, `「${q}」預算應為 ${n}，實際 ${got}`);
  }
  const gaps: Array<[string, number]> = [
    ["只有十分鐘", 10], ["二十五分鐘", 25], ["空堂一小時", 60], ["一個半小時", 90],
    ["12:10到1:00", 50], ["十二點到一點", 60], ["十二點半到一點", 30], ["12:10-13:00", 50],
  ];
  for (const [q, n] of gaps) {
    const got = parseUserQuery(q).gapMinutes;
    assert(got === n, `「${q}」空堂應為 ${n}，實際 ${got}`);
  }
  return `budgets=${budgets.length}, gaps=${gaps.length}`;
});

runTest("E73-O", "成功時說明符合原因，點名想吃的優先，找不到時要明講", () => {
  const beef = evaluateLunchRecommendation("想吃牛肉麵，150元內，30分鐘", DEMO_MEAL_CATALOG);
  assert(beef.matches[0]?.meal.name === "清燉牛肉湯麵", `首選應為牛肉麵，實際 ${beef.matches[0]?.meal.name}`);
  assert((beef.matchReasons?.length ?? 0) >= 3, "應列出價格、時間與偏好原因");
  const cheap = evaluateLunchRecommendation("想吃飯，預算20元", DEMO_MEAL_CATALOG);
  assert(cheap.notices?.some((n) => n.includes("飯類")) === true, "找不到飯類時應提示");
  const vague = evaluateLunchRecommendation("asdf", DEMO_MEAL_CATALOG);
  assert(vague.notices?.some((n) => n.includes("沒有讀到明確條件")) === true, "讀不懂時應提示");
  return `top=${beef.matches[0].meal.name}`;
});

runTest("E73-P", "三類餐點互斥且加總等於全部餐點", () => {
  for (const q of ["不吃豬肉，100元，20分鐘", "全素", "對花生過敏", "想吃麵"]) {
    const r = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG);
    const sum = r.matches.length + r.unconfirmedCandidates.length + (r.rejectedMeals?.length ?? 0);
    assert(sum === DEMO_MEAL_CATALOG.length, `「${q}」三類加總 ${sum} ≠ ${DEMO_MEAL_CATALOG.length}`);
  }
  return "sum=40";
});

/* === 幫我問店家 === */
runTest("Q-1", "待確認餐點要產生對得上使用者條件的提問", () => {
  const ask = (q: string) => {
    const r = evaluateLunchRecommendation(q, menuFromPhoto);
    assert(r.status === "insufficient_data", `「${q}」應為待確認，實際 ${r.status}`);
    const first = r.storeQuestions?.[0]?.question ?? "";
    assert(first.length > 0, `「${q}」應產生提問`);
    return first;
  };
  const menuFromPhoto = sanitizeExtractedMenuJson(
    JSON.stringify({ items: [{ name: "雞肉飯", price: 50 }, { name: "滷肉飯", price: 40 }] }),
  ).items;
  const pork = ask("不吃豬肉，25分鐘");
  assert(pork.includes("雞肉飯") && pork.includes("豬油") && pork.includes("25 分鐘"), pork);
  assert(!pork.includes("多少錢"), "價格已知不必問");
  const nut = ask("對花生過敏");
  assert(nut.includes("過敏") && nut.includes("共用"), nut);
  assert(ask("全素").includes("素") && ask("清真").includes("清真認證"), "素食與清真提問");
  assert(ask("芒果過敏").includes("芒果"), "自訂過敏原");
  assert(ask("不吃辣").includes("會辣嗎"), "辣度提問");
  return pork;
});

runTest("Q-2", "已排除的餐點與條件衝突時不得產生提問，最多三則", () => {
  const nut = evaluateLunchRecommendation("對花生過敏", DEMO_MEAL_CATALOG);
  assert(nut.storeQuestions?.length === 3, `應為 3 則，實際 ${nut.storeQuestions?.length}`);
  const rejected = new Set(nut.rejectedMeals?.map((m) => m.name));
  assert((nut.storeQuestions ?? []).every((q) => !rejected.has(q.mealName)), "已排除餐點不得建議去問");
  const conflict = evaluateLunchRecommendation("吃素但想吃牛肉", DEMO_MEAL_CATALOG);
  assert((conflict.storeQuestions?.length ?? 0) === 0, "衝突時不得產生提問");
  return "max=3";
});

/* === 圖片辨識次數限制 === */
runTest("RL-1", "單一來源與每日總量都會限制，時間過後恢復", () => {
  const check = createRateLimiter(
    { limit: 2, windowMs: 1000, message: "client" },
    { limit: 3, windowMs: 5000, message: "global" },
  );
  assert(check("a", 0).allowed && check("a", 1).allowed, "前兩次應通過");
  const third = check("a", 2);
  assert(third.allowed === false && third.message === "client", "第三次應被單一來源限制擋下");
  assert(check("b", 3).allowed, "其他人不受影響");
  const over = check("c", 4);
  assert(over.allowed === false && over.message === "global", "總量用完應擋下所有人");
  assert(check("a", 6000).allowed, "時間過後應恢復");
  assert(readLimit("abc", 9) === 9 && readLimit("-1", 9) === 9 && readLimit("5", 9) === 5, "環境變數防呆");
  return "ok";
});

/* === 推薦多樣性 === */
runTest("DV-1", "不同條件不應永遠推同一道，同樣輸入結果固定", () => {
  const queries = [
    "不吃豬肉，100元內，25分鐘", "想吃麵", "想吃麵，120元", "不吃牛肉", "150元內", "吃素，想吃麵",
    "不吃辣，想吃飯", "不吃豬肉和牛肉，一百元以內，想吃麵", "空堂一小時", "全素",
  ];
  const tops = queries.map((q) => {
    const a = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG).matches[0]?.meal.name;
    const b = evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG).matches[0]?.meal.name;
    assert(a !== undefined && a === b, `「${q}」同樣輸入應得到同樣結果`);
    return a;
  });
  const distinct = new Set(tops).size;
  assert(distinct >= 5, `10 種輸入至少應有 5 種首選，實際 ${distinct}：${tops.join("、")}`);
  return `distinct=${distinct}`;
});

runTest("DV-2", "趕時間時最快的優先，想省錢時最便宜的優先", () => {
  const mains = (q: string) =>
    evaluateLunchRecommendation(q, DEMO_MEAL_CATALOG).matches.filter((m) => m.meal.mealCategory === "main");
  const fast = mains("趕時間，想吃飯").filter((m) => m.meal.starchType === "rice");
  assert(
    fast.every((m) => (fast[0].estimatedMinutes ?? 999) <= (m.estimatedMinutes ?? 999)),
    "趕時間應推最快的飯類",
  );
  const cheap = mains("越便宜越好，想吃麵").filter((m) => m.meal.starchType === "noodle");
  assert(cheap.every((m) => (cheap[0].totalPrice ?? 9999) <= (m.totalPrice ?? 9999)), "想省錢應推最便宜的麵");
  return `fast=${fast[0].meal.name}, cheap=${cheap[0].meal.name}`;
});

runTest("DV-3", "已有推薦時，問店家只列出相關的餐點", () => {
  const r = evaluateLunchRecommendation("不吃豬肉和牛肉，一百元以內，想吃麵", DEMO_MEAL_CATALOG);
  assert((r.storeQuestions ?? []).every((q) => /麵|冬粉/.test(q.mealName)), JSON.stringify(r.storeQuestions));
  return `questions=${r.storeQuestions?.length}`;
});

const failed = results.filter((r) => !r.passed);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
if (failed.length > 0) {
  throw new Error(`${failed.length} test(s) failed.`);
}
