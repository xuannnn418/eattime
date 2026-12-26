import { buildVerifiedMealCatalog } from "./data/catalogLoader.ts";
import {
  FOOD_GROUPS,
  canonicalizeFoodWords,
  convertChineseNumerals,
  describeRestrictions,
  mealTextContainsGroup,
  parseDietaryRestrictions,
  type DietaryRestrictions,
  type FoodGroupId,
} from "./dietaryRestrictions.ts";
import { buildStoreQuestion, type StoreQuestion } from "./storeQuestions.ts";

export interface LunchRecommendation {
  推薦店家類型: string;
  預估等待時間: string;
  推薦餐點: string;
  一鍵點餐話術: string;
}

export type TriStateBoolean = boolean | "unknown";
export type StarchType = "rice" | "noodle" | "other" | "none" | "unknown";
export type MealCategory = "main" | "side" | "snack" | "drink" | "unknown";
export type RecommendationStatus = "success" | "no_match" | "insufficient_data";

export interface MealComponent {
  name: string;
  price: number | null;
}

export interface MealItem {
  id: string;
  name: string;
  /** 已知售價（元）；未知或未明確標示免費的 0 必須視為 null，不得假設或改寫價格 */
  price: number | null;
  /** 僅在菜單明確標示「免費」或「$0」時為 true */
  isExplicitlyFree?: boolean;
  /** 組合餐點的子品項；若提供，會加總計算 totalPrice，任一子項價格未知則 totalPrice 為 null */
  components?: MealComponent[];
  /** 已知且明確列出的成分清單 */
  ingredients: string[];
  /** 湯底成分文字；未明確提供時為 null 或 undefined */
  brothInfo?: string | null;
  /** 醬料／滷汁／調味料文字；未明確提供時為 null 或 undefined */
  sauceInfo?: string | null;
  /** 是否明確涵蓋完整配方（含湯底、醬料、調味料）；部分成分不得為 true */
  fullIngredientsListed?: boolean;
  /** 是否含豬肉（含豬油、豬骨高湯、肉燥、排骨、控肉、滷肉、豬血等）；不確定時填 "unknown" */
  hasPork: TriStateBoolean;
  /** 是否含牛肉（含牛油、牛骨高湯等）；不確定時填 "unknown" */
  hasBeef?: TriStateBoolean;
  /** 是否含羊肉（含羊油、羊骨高湯等）；不確定時填 "unknown" */
  hasLamb?: TriStateBoolean;
  /** 是否為辣味；不確定時填 "unknown" */
  hasSpicy?: TriStateBoolean;
  /** 主食類型 */
  starchType: StarchType;
  /** 餐點類別（選填；缺少或 unknown 時不得視為主餐） */
  mealCategory?: MealCategory;
  /** 是否為素食；不確定時填 "unknown" */
  isVegetarian: TriStateBoolean;
  /** 完整成分是否已經過確認（部分成分不可為 true） */
  ingredientsConfirmed: boolean;
  /** 有可靠資料依據時才填入的預估等待＋出餐分鐘數；圖片辨識一律強制為 null */
  estimatedMinutes: number | null;
  /** 店家類型說明（不得編造真實店名或虛構校門位置） */
  storeCategory?: string;
  /** 是否為測試用模擬資料；正式資料不得標記為 true */
  isMock?: boolean;
}

export interface IngredientStatusDetail {
  mealName: string;
  visibleIngredients: string[];
  explicitlyRestrictedMatches: string[];
  brothStatus: string;
  sauceStatus: string;
  hasBroth: boolean;
  hasSauce: boolean;
  reminder: string | null;
}

export interface ParsedInput {
  gapMinutes: number | null;
  hasExplicitGap: boolean;
  startClockText: string | null;
  budget: number | null;
  avoidNoodles: boolean;
  avoidRice: boolean;
  avoidSpicy: boolean;
  avoidBeef: boolean;
  avoidPork: boolean;
  avoidLamb: boolean;
  isVegetarian: boolean;
  wantsRice: boolean;
  wantsNoodles: boolean;
  wantsSoupOrLight: boolean;
  wantsSpicyOrHeavy: boolean;
  wantsDumplingOrSnack: boolean;
  isUrgent: boolean;
  /** 豬牛羊辣以外的限制（過敏、海鮮、蛋、奶、全素、清真、自訂食材等） */
  restrictions: DietaryRestrictions;
}

export interface EvaluatedMeal {
  meal: MealItem;
  totalPrice: number | null;
  estimatedMinutes: number | null;
  unconfirmedReasons: string[];
  ingredientStatus: IngredientStatusDetail;
}

export interface DietaryConflict {
  code:
    | "vegetarian_vs_pork"
    | "vegetarian_vs_beef"
    | "vegetarian_vs_lamb"
    | "avoid_pork_vs_want_pork"
    | "avoid_beef_vs_want_beef"
    | "avoid_lamb_vs_want_lamb"
    | "avoid_spicy_vs_want_spicy"
    | "avoid_rice_vs_want_rice"
    | "avoid_noodles_vs_want_noodles"
    | "restriction_vs_want";
  message: string;
}

/** 可推薦餐點的摘要，已依推薦順序排列 */
export interface MatchedMeal {
  name: string;
  storeCategory: string;
  totalPrice: number | null;
  estimatedMinutes: number | null;
}

/** 已排除的餐點與原因，供介面區分「已確認／待確認／不符合」 */
export interface RejectedMeal {
  name: string;
  reasons: string[];
}

export interface RecommendationEvaluation {
  status: RecommendationStatus;
  parsed: ParsedInput;
  matches: EvaluatedMeal[];
  unconfirmedCandidates: EvaluatedMeal[];
  ingredientDetails: IngredientStatusDetail[];
  rejectedCount: number;
  reasons: string[];
  conflicts?: DietaryConflict[];
  rejectedMeals?: RejectedMeal[];
  matchedMeals?: MatchedMeal[];
  /** 首選餐點符合了哪些條件（僅 success 時有值） */
  matchReasons?: string[];
  /** 需要讓使用者知道的補充說明，例如「找不到你想吃的水餃」 */
  notices?: string[];
  /** 系統實際讀懂的條件，讓使用者檢查有沒有漏掉 */
  understoodConditions?: string[];
  /** 「幫我問店家」：最值得問的待確認餐點，最多三則 */
  storeQuestions?: StoreQuestion[];
  recommendation: LunchRecommendation;
}

export interface ExtractionResult {
  storeName: string | null;
  items: MealItem[];
  parseFailed: boolean;
}

/**
 * 正式環境已驗證的店家餐點資料庫。
 * 目前尚未串接真實校園店家資料，因此保持為空陣列。
 * 測試用模擬資料（MOCK）僅能存在於獨立測試檔中，不得混入此處。
 */
export const VERIFIED_MEAL_CATALOG: readonly MealItem[] = buildVerifiedMealCatalog();

const HIDDEN_INGREDIENT_REMINDER =
  "湯底、醬料或調味料成分尚未確認，可能含有肉類高湯、動物油脂或肉類萃取物，建議向店家確認。";

export const DIETARY_CONFLICT_REMINDER =
  "偵測到飲食條件可能互相衝突，請確認你希望優先遵守哪項條件。確認前暫不提供餐點推薦。";

const VALID_STARCH_TYPES = new Set<StarchType>(["rice", "noodle", "other", "none", "unknown"]);
const VALID_MEAL_CATEGORIES = new Set<MealCategory>(["main", "side", "snack", "drink", "unknown"]);
const MEAL_CATEGORY_PRIORITY: Record<MealCategory, number> = {
  main: 0,
  side: 1,
  snack: 2,
  drink: 3,
  unknown: 4,
};

function getMealCategoryPriority(meal: MealItem): number {
  const category = meal.mealCategory;
  if (!category || !VALID_MEAL_CATEGORIES.has(category)) {
    return MEAL_CATEGORY_PRIORITY.unknown;
  }
  return MEAL_CATEGORY_PRIORITY[category];
}

const RICE_KEYWORD_PATTERN =
  /(?:便當|滷肉飯|魯肉飯|肉燥飯|雞肉飯|雞絲飯|控肉飯|排骨飯|雙拼飯|蓋飯|丼飯|炒飯|燒臘|粥|白飯|紫米飯|飯糰|油飯|米糕)/;
const NOODLE_KEYWORD_PATTERN =
  /(?:乾麵|湯麵|陽春麵|意麵|拉麵|牛肉麵|烏龍麵|炒麵|涼麵|拌麵|冬粉|米粉|王子麵|板條|粄條|粿仔條|切仔麵)/;

const PORK_INGREDIENT_PATTERN =
  /(?:豬肉|豬油|豬骨|豬大骨|豬高湯|豬血|排骨|控肉|滷肉|魯肉|肉燥|叉燒|培根|火腿|臘肉|貢丸|五花|松阪|豬肉萃取|豬肉精)/;
const BEEF_INGREDIENT_PATTERN =
  /(?:牛肉|牛油|牛骨|牛大骨|牛高湯|牛腱|牛腩|牛雜|牛筋|肥牛|牛肉萃取|牛肉精)/;
const LAMB_INGREDIENT_PATTERN =
  /(?:羊肉|羊油|羊骨|羊大骨|羊高湯|羊排|羊腩|羊肉萃取|羊肉精)/;
const MEAT_TERM_SOURCE =
  "(?:豬肉|豬油|豬骨|豬大骨|豬高湯|豬血|排骨|控肉|滷肉|魯肉|肉燥|叉燒|培根|火腿|臘肉|貢丸|五花|松阪|豬肉萃取|豬肉精|牛肉|牛油|牛骨|牛大骨|牛高湯|牛腱|牛腩|牛雜|牛筋|肥牛|牛肉萃取|牛肉精|羊肉|羊油|羊骨|羊大骨|羊高湯|羊排|羊腩|羊肉萃取|羊肉精|豬|牛|羊)";
const NEGATED_MEAT_CLAUSE_PATTERN = new RegExp(
  `(?:不含|未含|不加|無添加|無使用|不使用|未使用|無)\\s*${MEAT_TERM_SOURCE}(?:\\s*(?:與|及|或|和|、|\\/)\\s*${MEAT_TERM_SOURCE})*`,
  "g",
);

function stripNegatedMeatClauses(text: string): string {
  return text.replace(NEGATED_MEAT_CLAUSE_PATTERN, "");
}

const BROTH_LIKELY_PATTERN =
  /(?:湯麵|高湯|湯底|湯品|熱湯|清湯|濃湯|雞湯|酸辣湯|魚湯|湯|拉麵|陽春麵|切仔麵|牛肉麵|羊肉爐|粥|鍋|羹|麵線|餛飩|麵)/;
const SAUCE_LIKELY_PATTERN =
  /(?:麵|滷|拌|炒|飯|便當|水餃|鍋貼|煎餃|肉燥|麻醬|沙茶|醬|乾麵|麻辣|紅油|咖哩|烤|燒臘|調味|滷汁)/;

function parseClockToMinutes(hourStr: string, minStr?: string): number {
  const hour = Number(hourStr);
  const min = minStr ? Number(minStr) : 0;
  if (Number.isNaN(hour) || Number.isNaN(min) || hour < 0 || hour > 23 || min < 0 || min > 59) {
    return -1;
  }
  return hour * 60 + min;
}

export function parseUserQuery(rawInput: string): ParsedInput {
  const text = rawInput.trim();
  const normalized = convertChineseNumerals(
    canonicalizeFoodWords(text.replace(/：/g, ":").replace(/～|~/g, "-")),
  );
  const restrictions = parseDietaryRestrictions(normalized);

  // 1. 解析空堂時間：不填寫預設值，僅在使用者明確提供時記錄
  let gapMinutes: number | null = null;
  let hasExplicitGap = false;
  let startClockText: string | null = null;

  const timeMatches = [
    ...normalized.matchAll(/(\d{1,2})\s*[:點]\s*(\d{1,2})?\s*分?/g),
  ].filter((m) => {
    const h = Number(m[1]);
    return h >= 0 && h <= 23;
  });

  if (timeMatches.length >= 2) {
    const first = parseClockToMinutes(timeMatches[0][1], timeMatches[0][2]);
    let second = parseClockToMinutes(timeMatches[1][1], timeMatches[1][2]);
    // 「12:10 到 1:00」：午餐時段的 1～5 點視為下午
    if (first >= 600 && second >= 60 && second < 360) second += 720;
    if (first >= 0 && second > first && second - first <= 360) {
      gapMinutes = second - first;
      hasExplicitGap = true;
      const startH = timeMatches[0][1].padStart(2, "0");
      const startM = (timeMatches[0][2] ?? "00").padStart(2, "0");
      startClockText = `${startH}:${startM}`;
    }
  }

  if (!hasExplicitGap) {
    const minMatch = normalized.match(/(\d{1,3})\s*分(?:鐘)?/);
    if (minMatch) {
      const parsedMin = Number(minMatch[1]);
      if (parsedMin > 0 && parsedMin <= 360) {
        gapMinutes = parsedMin;
        hasExplicitGap = true;
      }
    } else if (/半小時|半個小時/.test(normalized)) {
      gapMinutes = 30;
      hasExplicitGap = true;
    } else {
      const hourMatch = normalized.match(/(\d(?:\.\d)?)\s*(?:個)?小?時/);
      if (hourMatch) {
        const parsedHours = Number(hourMatch[1]);
        if (parsedHours > 0 && parsedHours <= 6) {
          gapMinutes = Math.round(parsedHours * 60);
          hasExplicitGap = true;
        }
      }
    }
  }

  // 2. 解析預算：不填寫預設值，保留真實解析到的上限數值
  let budget: number | null = null;
  const currencyMatch = normalized.match(/(\d{1,5})\s*(?:元|塊|ntd|nt)(?![分時點])/i);
  if (currencyMatch) {
    const val = Number(currencyMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 10000) {
      budget = val;
    }
  }

  if (budget === null) {
    const ntPrefixMatch = normalized.match(/(?:nt\$?|＄|\$)\s*(\d{1,5})(?!\s*[分時點:])/i);
    if (ntPrefixMatch) {
      const val = Number(ntPrefixMatch[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 10000) {
        budget = val;
      }
    }
  }

  if (budget === null) {
    const keywordBudgetMatch = normalized.match(
      /(?:預算|大概|大約|最多|不超過)\s*[約]?\s*(\d{1,5})(?!\s*[分時點:])/,
    );
    if (keywordBudgetMatch) {
      const val = Number(keywordBudgetMatch[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 10000) {
        budget = val;
      }
    }
  }

  if (budget === null) {
    const limitBudgetMatch = normalized.match(
      /(?<![:\d.])(\d{1,5})\s*(?:以內|以下|內|左右)(?!\s*[分時])/,
    );
    if (limitBudgetMatch) {
      const val = Number(limitBudgetMatch[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 10000) {
        budget = val;
      }
    }
  }

  // 3. 解析飲食忌口與偏好（豬肉、牛肉、羊肉各自獨立判斷）
  const avoidNoodles =
    /(?:不想吃麵|不能吃麵|避免吃麵|避免麵|不吃麵|不要麵|別吃麵|免麵|別推薦麵|非麵食|排除麵|無麵)/.test(
      normalized,
    );
  const avoidRice =
    /(?:不想吃飯|不能吃飯|避免吃飯|避免飯|不吃飯|不要飯|別吃飯|免飯|排除飯|別推薦飯|無飯|不想吃便當|不能吃便當|避免便當|不吃便當|不要便當|不吃粥|不要粥)/.test(
      normalized,
    );
  const avoidSpicy =
    restrictions.spicy ||
    /(?:不想吃辣|不能吃辣|避免吃辣|避免辣|不吃辣|不要辣|別吃辣|別太辣|怕辣|不辣|無辣|不加辣)/.test(
      normalized,
    );
  const avoidPork =
    restrictions.groups.has("pork") ||
    /(?:不能吃豬肉|不能吃豬|不想吃豬肉|不想吃豬|避免吃豬肉|避免吃豬|避免豬肉|避免豬|不吃豬肉|不吃豬|不要豬肉|不要豬|別吃豬肉|別吃豬|戒豬|禁豬|無豬|不含豬|排除豬|不能吃排骨|避免排骨|不要排骨|不吃排骨|不能吃控肉|避免控肉|不要控肉|不吃控肉|不能吃滷肉|避免滷肉|不要滷肉|不吃滷肉|不要魯肉|不吃魯肉|不要豬血|不吃豬血|不要叉燒|不吃叉燒|不要豬油|不吃豬油|不要豬骨|不吃豬骨|不能吃肉燥|避免肉燥|不要肉燥|不吃肉燥)/.test(
      normalized,
    );
  const avoidBeef =
    restrictions.groups.has("beef") ||
    /(?:不能吃牛肉|不能吃牛|不想吃牛肉|不想吃牛|避免吃牛肉|避免吃牛|避免牛肉|避免牛|不吃牛肉|不吃牛|不要牛肉|不要牛|別吃牛肉|別吃牛|戒牛|禁牛|無牛|不含牛|排除牛|不要牛油|不吃牛油|不要牛骨|不吃牛骨|不要牛腱|不吃牛腱|不要牛腩|不吃牛腩)/.test(
      normalized,
    );
  const avoidLamb =
    restrictions.groups.has("lamb") ||
    /(?:不能吃羊肉|不能吃羊|不想吃羊肉|不想吃羊|避免吃羊肉|避免吃羊|避免羊肉|避免羊|不吃羊肉|不吃羊|不要羊肉|不要羊|別吃羊肉|別吃羊|戒羊|禁羊|無羊|不含羊|排除羊|不要羊油|不吃羊油|不要羊骨|不吃羊骨)/.test(
      normalized,
    );
  const strippedVegNegations = normalized.replace(
    /(?:不能吃|不想吃|不是吃|沒有吃|沒吃|不吃|不要|別吃|避免|非|不是)\s*(?:素食|蔬食|全素|純素|蛋奶素|五辛素|素)/g,
    "",
  );
  const isVegetarian =
    restrictions.anyMeat ||
    /(?:吃素|茹素|素食|蔬食|全素|純素|蛋奶素|奶蛋素|蛋素|奶素|五辛素|vegan|vegetarian)/i.test(
      strippedVegNegations,
    );

  const wantsRice =
    !avoidRice &&
    /(?:想吃飯|吃飯|便當|排骨|雞腿|控肉|滷肉|肉燥|燒臘|自助餐|蓋飯|丼飯|咖哩|炒飯|粥)/.test(normalized);
  const wantsNoodles =
    !avoidNoodles &&
    /(?:想吃麵|吃麵|麵食|湯麵|乾麵|意麵|陽春麵|牛肉麵|拉麵|烏龍|涼麵|冬粉|米粉)/.test(normalized);
  const wantsSoupOrLight = /(?:熱湯|喝湯|湯品|清淡|粥|清湯|鍋燒|暖胃)/.test(normalized);
  const wantsSpicyOrHeavy =
    !avoidSpicy && /(?:吃辣|想吃辣|重口味|麻辣|滷味|重鹹|下飯|泰式|椒麻)/.test(normalized);
  const wantsDumplingOrSnack =
    /(?:水餃|鍋貼|煎餃|餛飩|飯糰|抓餅|蛋餅|肉圓|潤餅|刈包|包子|小籠包)/.test(normalized);
  const isUrgent =
    (gapMinutes !== null && gapMinutes <= 25) ||
    /(?:趕時間|來不及|怕排隊|馬上|超趕|快一點|免排隊)/.test(normalized);

  return {
    gapMinutes,
    hasExplicitGap,
    startClockText,
    budget,
    avoidNoodles,
    avoidRice,
    avoidSpicy,
    avoidBeef,
    avoidPork,
    avoidLamb,
    isVegetarian,
    wantsRice,
    wantsNoodles,
    wantsSoupOrLight,
    wantsSpicyOrHeavy,
    wantsDumplingOrSnack,
    isUrgent,
    restrictions,
  };
}

const CONFLICT_CLAUSE_SPLIT_PATTERN =
  /[，,、。；;！!？?\n]|(?:但(?:是)?|不過|可是|卻|而且|並且|又|也)/g;
const NEGATION_PREFIX_SOURCE =
  "(?:不能吃|不敢吃|不想吃|不吃|沒有|不要吃|不要點|不要加|不要|別吃|別加|別點|別太|避免吃|避免加|避免含|避免|怕吃|怕|不加|不含|未含|不使用|無使用|無添加|戒掉|戒吃|戒|禁止|禁吃|禁|排除|免加|免|無|不)";
const AFFIRMATIVE_WANT_VERB_SOURCE =
  "(?:很想吃|超想吃|好想吃|特別想吃|想吃|想要吃|要吃|想點|要點|想喝|要喝|來一份|來份|來一碗|來碗|點一份|點碗|吃個|吃點|吃)";

const PORK_DEMAND_SOURCE =
  "(?:豬肉|豬排|豬腳|排骨|控肉|滷肉|魯肉|肉燥|叉燒|培根|火腿|臘肉|貢丸|五花肉|松阪豬|豬血)";
const BEEF_DEMAND_SOURCE =
  "(?:牛肉|牛排|牛腩|牛腱|牛雜|牛筋|肥牛|牛丼)";
const LAMB_DEMAND_SOURCE =
  "(?:羊肉|羊排|羊腩|羊肉爐)";
const SPICY_DEMAND_SOURCE =
  "(?:麻辣|酸辣|椒麻|辣醬|辣味|辣椒|辣炒|香辣|韓式辣|辣)";
const RICE_DEMAND_SOURCE =
  "(?:便當|滷肉飯|魯肉飯|肉燥飯|雞肉飯|雞絲飯|控肉飯|排骨飯|雙拼飯|蓋飯|丼飯|炒飯|燒臘飯|白飯|紫米飯|飯糰|油飯|米糕|飯|粥)";
const NOODLE_DEMAND_SOURCE =
  "(?:乾麵|湯麵|陽春麵|意麵|拉麵|牛肉麵|烏龍麵|炒麵|涼麵|拌麵|冬粉|米粉|王子麵|板條|粄條|粿仔條|切仔麵|麵)";

function hasAffirmativeDemand(clause: string, targetSource: string): boolean {
  const negatedTargetPattern = new RegExp(
    `${NEGATION_PREFIX_SOURCE}\\s*(?:太|一點|點)?\\s*${targetSource}(?:湯底|高湯|醬汁|醬料|鍋|飯|麵|湯|便當)?`,
    "g",
  );
  // 「素滷肉飯」「素雞」是素料，不算想吃肉
  const withoutNegated = clause
    .replace(new RegExp(`素食?的?${targetSource}`, "g"), "")
    .replace(negatedTargetPattern, "");
  const affirmativePattern = new RegExp(
    `${AFFIRMATIVE_WANT_VERB_SOURCE}\\s*(?:一份|一碗|個|點|些)?\\s*[^，。；！？、]{0,6}?${targetSource}`,
  );
  return affirmativePattern.test(withoutNegated);
}

/**
 * 偵測使用者輸入中明確互相矛盾的飲食條件。
 * 僅在同時偵測到明確否定條件（或素食偏好）與明確肯定需求時才回報衝突，
 * 避免只因句子同時出現食材與素食關鍵字就誤判。
 */
export function detectDietaryConflicts(
  rawInput: string,
  parsed: ParsedInput = parseUserQuery(rawInput),
): DietaryConflict[] {
  // 先拿掉「不吃豬肉和牛肉」等限制語句，剩下的才用來判斷「想吃什麼」
  const normalized = parsed.restrictions.remainingText;
  if (!rawInput.trim()) return [];

  const clauses = normalized
    .split(CONFLICT_CLAUSE_SPLIT_PATTERN)
    .map((c) => c.trim())
    .filter(Boolean);

  let wantsPork = false;
  let wantsBeef = false;
  let wantsLamb = false;
  let wantsSpicy = false;
  let wantsRiceExplicit = false;
  let wantsNoodlesExplicit = false;

  for (const clause of clauses) {
    if (hasAffirmativeDemand(clause, PORK_DEMAND_SOURCE)) wantsPork = true;
    if (hasAffirmativeDemand(clause, BEEF_DEMAND_SOURCE)) wantsBeef = true;
    if (hasAffirmativeDemand(clause, LAMB_DEMAND_SOURCE)) wantsLamb = true;
    if (hasAffirmativeDemand(clause, SPICY_DEMAND_SOURCE)) wantsSpicy = true;
    if (hasAffirmativeDemand(clause, RICE_DEMAND_SOURCE)) wantsRiceExplicit = true;
    if (hasAffirmativeDemand(clause, NOODLE_DEMAND_SOURCE)) wantsNoodlesExplicit = true;
  }

  const conflicts: DietaryConflict[] = [];
  const wantsGroup = (id: FoodGroupId) =>
    clauses.some((clause) => hasAffirmativeDemand(clause, `(?:${FOOD_GROUPS[id].words})`));
  const alreadyCovered = new Set<FoodGroupId>(["pork", "beef", "lamb"]);

  for (const id of parsed.restrictions.groups) {
    if (alreadyCovered.has(id) || !wantsGroup(id)) continue;
    conflicts.push({
      code: "restriction_vs_want",
      message: `「${parsed.restrictions.allergies.has(id) ? "對" : "不吃"}${FOOD_GROUPS[id].label}${parsed.restrictions.allergies.has(id) ? "過敏" : ""}」與「想吃含${FOOD_GROUPS[id].label}的餐點」條件衝突`,
    });
  }
  if (parsed.isVegetarian) {
    for (const id of ["poultry", "fish", "shellfish", ...parsed.restrictions.vegetarianExtras] as FoodGroupId[]) {
      if (parsed.restrictions.groups.has(id) || !wantsGroup(id)) continue;
      conflicts.push({
        code: "restriction_vs_want",
        message: `「吃素／蔬食」與「想吃含${FOOD_GROUPS[id].label}的餐點」條件衝突`,
      });
    }
  }

  if (parsed.isVegetarian && wantsPork) {
    conflicts.push({
      code: "vegetarian_vs_pork",
      message: "「吃素／蔬食」與「想吃豬肉相關餐點」條件衝突",
    });
  }
  if (parsed.isVegetarian && wantsBeef) {
    conflicts.push({
      code: "vegetarian_vs_beef",
      message: "「吃素／蔬食」與「想吃牛肉相關餐點」條件衝突",
    });
  }
  if (parsed.isVegetarian && wantsLamb) {
    conflicts.push({
      code: "vegetarian_vs_lamb",
      message: "「吃素／蔬食」與「想吃羊肉相關餐點」條件衝突",
    });
  }
  if (parsed.avoidPork && wantsPork) {
    conflicts.push({
      code: "avoid_pork_vs_want_pork",
      message: "「不吃豬肉」與「想吃含豬肉相關餐點」條件衝突",
    });
  }
  if (parsed.avoidBeef && wantsBeef) {
    conflicts.push({
      code: "avoid_beef_vs_want_beef",
      message: "「不吃牛肉」與「想吃含牛肉相關餐點」條件衝突",
    });
  }
  if (parsed.avoidLamb && wantsLamb) {
    conflicts.push({
      code: "avoid_lamb_vs_want_lamb",
      message: "「不吃羊肉」與「想吃含羊肉相關餐點」條件衝突",
    });
  }
  if (parsed.avoidSpicy && wantsSpicy) {
    conflicts.push({
      code: "avoid_spicy_vs_want_spicy",
      message: "「不吃辣」與「想吃辣味／麻辣餐點」條件衝突",
    });
  }
  if (parsed.avoidRice && wantsRiceExplicit) {
    conflicts.push({
      code: "avoid_rice_vs_want_rice",
      message: "「不吃飯／便當」與「想吃飯類餐點」條件衝突",
    });
  }
  if (parsed.avoidNoodles && wantsNoodlesExplicit) {
    conflicts.push({
      code: "avoid_noodles_vs_want_noodles",
      message: "「不吃麵」與「想吃麵食餐點」條件衝突",
    });
  }

  return conflicts;
}

function parseNullablePrice(value: unknown, isExplicitlyFree = false): number | null {
  let num: number | null = null;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    num = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed >= 0) {
        num = parsed;
      }
    }
  }
  if (num === null) return null;
  // 未明確標示免費／$0 時，價格 0 一律視為未知，不可當成免費餐點
  if (num === 0 && !isExplicitlyFree) return null;
  return num;
}

function parseTriState(value: unknown): TriStateBoolean {
  if (value === true) return true;
  if (value === false) return false;
  return "unknown";
}

function sanitizeComponents(raw: unknown): MealComponent[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }
  const components: MealComponent[] = [];
  for (const part of raw) {
    if (!part || typeof part !== "object") continue;
    const obj = part as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (!name) continue;
    const explicitlyFree = obj.isExplicitlyFree === true;
    components.push({
      name,
      price: parseNullablePrice(obj.price, explicitlyFree),
    });
  }
  return components.length > 0 ? components : undefined;
}

function collectExplicitText(meal: {
  name?: string;
  ingredients: string[];
  brothInfo?: string | null;
  sauceInfo?: string | null;
}): string {
  return [
    meal.name ?? "",
    ...meal.ingredients,
    meal.brothInfo ?? "",
    meal.sauceInfo ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

function hasExplicitPork(meal: {
  name?: string;
  hasPork: TriStateBoolean;
  ingredients: string[];
  brothInfo?: string | null;
  sauceInfo?: string | null;
}): boolean {
  if (meal.hasPork === true) return true;
  return PORK_INGREDIENT_PATTERN.test(stripNegatedMeatClauses(collectExplicitText(meal)));
}

function hasExplicitBeef(meal: {
  name?: string;
  hasBeef?: TriStateBoolean;
  ingredients: string[];
  brothInfo?: string | null;
  sauceInfo?: string | null;
}): boolean {
  if (meal.hasBeef === true) return true;
  return BEEF_INGREDIENT_PATTERN.test(stripNegatedMeatClauses(collectExplicitText(meal)));
}

function hasExplicitLamb(meal: {
  name?: string;
  hasLamb?: TriStateBoolean;
  ingredients: string[];
  brothInfo?: string | null;
  sauceInfo?: string | null;
}): boolean {
  if (meal.hasLamb === true) return true;
  return LAMB_INGREDIENT_PATTERN.test(stripNegatedMeatClauses(collectExplicitText(meal)));
}

export function isIngredientFullyConfirmed(meal: {
  ingredients: string[];
  brothInfo?: string | null;
  sauceInfo?: string | null;
  fullIngredientsListed?: boolean;
  ingredientsConfirmed: boolean;
}): boolean {
  if (meal.ingredientsConfirmed !== true) return false;
  if (meal.fullIngredientsListed !== true) return false;
  if (typeof meal.brothInfo !== "string" || meal.brothInfo.trim().length === 0) return false;
  if (typeof meal.sauceInfo !== "string" || meal.sauceInfo.trim().length === 0) return false;
  return true;
}

/**
 * 清理與驗證從菜單圖片抽取的 JSON 資料。
 * - 一般菜單圖片無法證明完整配方，因此不論 Gemini 回傳什麼，
 *   ingredientsConfirmed 與 fullIngredientsListed 一律強制為 false。
 * - 保留圖片中可見的配料、湯底與醬料文字供參考，但不得當成已確認事實。
 * - 圖片辨識的 estimatedMinutes 一律強制為 null。
 * - 未明確標示免費或 $0 時，價格 0 一律視為 null（未知）。
 * - 任何無法確認的肉類成分一律維持 "unknown"，不把 unknown 當成 false。
 */
export function sanitizeExtractedMenuJson(rawText: string): ExtractionResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { storeName: null, items: [], parseFailed: true };
  }

  let parsed: unknown;
  try {
    const cleaned = trimmed
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return { storeName: null, items: [], parseFailed: true };
  }

  if (!parsed || typeof parsed !== "object") {
    return { storeName: null, items: [], parseFailed: true };
  }

  const root = parsed as Record<string, unknown>;
  const storeName =
    typeof root.storeName === "string" && root.storeName.trim().length > 0
      ? root.storeName.trim()
      : null;

  if (!Array.isArray(root.items)) {
    return { storeName, items: [], parseFailed: true };
  }

  const items: MealItem[] = [];
  root.items.forEach((rawItem, index) => {
    if (!rawItem || typeof rawItem !== "object") return;
    const obj = rawItem as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (!name) return;

    const ingredients = Array.isArray(obj.ingredients)
      ? obj.ingredients
          .filter((x): x is string => typeof x === "string")
          .map((x) => x.trim())
          .filter(Boolean)
      : [];

    const brothInfo =
      typeof obj.brothInfo === "string" && obj.brothInfo.trim().length > 0
        ? obj.brothInfo.trim()
        : null;
    const sauceInfo =
      typeof obj.sauceInfo === "string" && obj.sauceInfo.trim().length > 0
        ? obj.sauceInfo.trim()
        : null;

    // 一般菜單圖片無法獨立證明已涵蓋完整配方，
    // 不論 Gemini 回傳 true 或填入 ingredients/brothInfo/sauceInfo，圖片模式一律強制未確認。
    const fullIngredientsListed = false;
    const ingredientsConfirmed = false;

    const explicitText = stripNegatedMeatClauses(
      [name, ...ingredients, brothInfo ?? "", sauceInfo ?? ""].join(" "),
    );
    const rawHasPork = parseTriState(obj.hasPork);
    const detectedPork = PORK_INGREDIENT_PATTERN.test(explicitText);
    const hasPork: TriStateBoolean =
      rawHasPork === true || detectedPork
        ? true
        : rawHasPork === false && ingredientsConfirmed
          ? false
          : "unknown";

    const rawHasBeef = parseTriState(obj.hasBeef);
    const detectedBeef = BEEF_INGREDIENT_PATTERN.test(explicitText);
    const hasBeef: TriStateBoolean =
      rawHasBeef === true || detectedBeef
        ? true
        : rawHasBeef === false && ingredientsConfirmed
          ? false
          : "unknown";

    const rawHasLamb = parseTriState(obj.hasLamb);
    const detectedLamb = LAMB_INGREDIENT_PATTERN.test(explicitText);
    const hasLamb: TriStateBoolean =
      rawHasLamb === true || detectedLamb
        ? true
        : rawHasLamb === false && ingredientsConfirmed
          ? false
          : "unknown";

    const rawHasSpicy = parseTriState(obj.hasSpicy);
    const hasSpicy: TriStateBoolean =
      rawHasSpicy === true
        ? true
        : rawHasSpicy === false && ingredientsConfirmed
          ? false
          : "unknown";

    const rawIsVeg = parseTriState(obj.isVegetarian);
    const hasAnyMeat =
      hasPork === true ||
      hasBeef === true ||
      hasLamb === true ||
      PORK_INGREDIENT_PATTERN.test(explicitText) ||
      BEEF_INGREDIENT_PATTERN.test(explicitText) ||
      LAMB_INGREDIENT_PATTERN.test(explicitText);
    const isVegetarian: TriStateBoolean =
      rawIsVeg === false || hasAnyMeat
        ? false
        : rawIsVeg === true && ingredientsConfirmed
          ? true
          : "unknown";

    const rawStarch =
      typeof obj.starchType === "string" ? (obj.starchType.trim() as StarchType) : "unknown";
    const starchType: StarchType = VALID_STARCH_TYPES.has(rawStarch) ? rawStarch : "unknown";

    const isExplicitlyFree = obj.isExplicitlyFree === true;
    const components = sanitizeComponents(obj.components);
    const price = parseNullablePrice(obj.price, isExplicitlyFree);

    // 圖片辨識一律強制設為 null，不允許推估或採信模型回傳的分鐘數
    const estimatedMinutes = null;

    const rawCategory =
      typeof obj.storeCategory === "string" && obj.storeCategory.trim().length > 0
        ? obj.storeCategory.trim()
        : null;
    const storeCategory = storeName
      ? `菜單圖片店家：${storeName}`
      : rawCategory
        ? `上傳菜單圖片（${rawCategory}）`
        : "上傳菜單圖片（未標示店名）";

    items.push({
      id: `img-item-${index + 1}`,
      name,
      price,
      ...(isExplicitlyFree ? { isExplicitlyFree: true } : {}),
      ...(components ? { components } : {}),
      ingredients,
      brothInfo,
      sauceInfo,
      fullIngredientsListed,
      hasPork,
      hasBeef,
      hasLamb,
      hasSpicy,
      starchType,
      isVegetarian,
      ingredientsConfirmed,
      estimatedMinutes,
      storeCategory,
      isMock: false,
    });
  });

  return { storeName, items, parseFailed: false };
}

/**
 * 計算餐點實際總價。
 * - 若有 components（組合餐點），逐項加總；任一子項價格未知則回傳 null。
 * - 若只有 price，驗證為有限數值；未明確標示免費時，0 視為 null（未知）。
 * - 絕對不會使用 Math.min(budget, price) 修改售價。
 */
export function calculateMealTotalPrice(meal: MealItem): number | null {
  if (meal.components && meal.components.length > 0) {
    let total = 0;
    for (const part of meal.components) {
      if (typeof part.price !== "number" || !Number.isFinite(part.price) || part.price < 0) {
        return null;
      }
      if (part.price === 0 && !meal.isExplicitlyFree) {
        return null;
      }
      total += part.price;
    }
    return total;
  }

  if (typeof meal.price === "number" && Number.isFinite(meal.price) && meal.price >= 0) {
    if (meal.price === 0 && !meal.isExplicitlyFree) {
      return null;
    }
    return meal.price;
  }

  return null;
}

function getValidEstimatedMinutes(meal: MealItem): number | null {
  if (
    typeof meal.estimatedMinutes === "number" &&
    Number.isFinite(meal.estimatedMinutes) &&
    meal.estimatedMinutes >= 0
  ) {
    return meal.estimatedMinutes;
  }
  return null;
}

function isRiceDish(meal: MealItem): boolean {
  if (meal.starchType === "rice") return true;
  if (RICE_KEYWORD_PATTERN.test(meal.name)) return true;
  if (meal.ingredients.some((ing) => RICE_KEYWORD_PATTERN.test(ing))) return true;
  return false;
}

function isNoodleDish(meal: MealItem): boolean {
  if (meal.starchType === "noodle") return true;
  if (NOODLE_KEYWORD_PATTERN.test(meal.name)) return true;
  if (meal.ingredients.some((ing) => NOODLE_KEYWORD_PATTERN.test(ing))) return true;
  return false;
}

function getSelectedRestrictedMeatNames(parsed: ParsedInput): string[] {
  const names: string[] = [];
  if (parsed.avoidPork) names.push("豬肉");
  if (parsed.avoidBeef) names.push("牛肉");
  if (parsed.avoidLamb) names.push("羊肉");
  return names;
}

function buildIngredientStatusDetail(meal: MealItem, parsed: ParsedInput): IngredientStatusDetail {
  const combinedSource = [meal.name, ...meal.ingredients].join(" ");
  const hasBroth = Boolean(meal.brothInfo) || BROTH_LIKELY_PATTERN.test(combinedSource);
  const hasSauce = Boolean(meal.sauceInfo) || SAUCE_LIKELY_PATTERN.test(combinedSource);

  const fullyConfirmed = isIngredientFullyConfirmed(meal);

  const brothStatus = meal.brothInfo
    ? fullyConfirmed
      ? meal.brothInfo
      : `${meal.brothInfo}（圖片／文字可見，尚未確認完整配方）`
    : hasBroth
      ? "成分待確認"
      : fullyConfirmed
        ? "已確認無湯底"
        : "成分待確認";

  const sauceStatus = meal.sauceInfo
    ? fullyConfirmed
      ? meal.sauceInfo
      : `${meal.sauceInfo}（圖片／文字可見，尚未確認完整配方）`
    : hasSauce
      ? "成分待確認"
      : fullyConfirmed
        ? "已確認無額外醬料與調味料"
        : "成分待確認";

  const explicitlyRestrictedMatches: string[] = [];
  if (parsed.avoidPork && hasExplicitPork(meal)) explicitlyRestrictedMatches.push("豬肉相關成分");
  if (parsed.avoidBeef && hasExplicitBeef(meal)) explicitlyRestrictedMatches.push("牛肉相關成分");
  if (parsed.avoidLamb && hasExplicitLamb(meal)) explicitlyRestrictedMatches.push("羊肉相關成分");

  let reminder: string | null = null;
  const hiddenUnconfirmed =
    !fullyConfirmed ||
    (hasBroth && !meal.brothInfo) ||
    (hasSauce && !meal.sauceInfo);

  if (hiddenUnconfirmed) {
    const selectedMeats = getSelectedRestrictedMeatNames(parsed);
    if (selectedMeats.length > 0) {
      reminder = `無法確認湯底及醬料是否含有${selectedMeats.join("、")}相關成分，請向店家確認。`;
    } else if (hasBroth || hasSauce) {
      reminder = HIDDEN_INGREDIENT_REMINDER;
    } else {
      reminder = HIDDEN_INGREDIENT_REMINDER;
    }
  }

  return {
    mealName: meal.name,
    visibleIngredients: meal.ingredients,
    explicitlyRestrictedMatches,
    brothStatus,
    sauceStatus,
    hasBroth,
    hasSauce,
    reminder,
  };
}

function listConstraints(parsed: ParsedInput): string[] {
  const parts: string[] = [];
  if (parsed.gapMinutes !== null) parts.push(`空堂 ${parsed.gapMinutes} 分鐘`);
  if (parsed.budget !== null) parts.push(`預算 ${parsed.budget} 元以內`);
  if (parsed.avoidPork) parts.push("不吃豬肉");
  if (parsed.avoidBeef) parts.push("不吃牛肉");
  if (parsed.avoidLamb) parts.push("不吃羊肉");
  if (parsed.avoidRice) parts.push("不吃飯／便當／粥");
  if (parsed.avoidNoodles) parts.push("不吃麵");
  if (parsed.avoidSpicy) parts.push("不吃辣");
  if (parsed.isVegetarian) parts.push("素食");
  parts.push(...describeRestrictions(parsed.restrictions));
  if (parsed.wantsNoodles && !parsed.avoidNoodles) parts.push("偏好麵食");
  if (parsed.wantsRice && !parsed.avoidRice) parts.push("偏好飯類");
  return parts;
}

function formatConstraintSummary(parsed: ParsedInput): string {
  const parts = listConstraints(parsed);
  return parts.length > 0 ? parts.join("、") : "未指定明確條件";
}

interface FoodPreference {
  label: string;
  test: (meal: MealItem) => boolean;
}

/** 使用者點名想吃的東西（軟性偏好：影響排序與提示，不會放寬任何限制） */
function collectPreferences(parsed: ParsedInput): FoodPreference[] {
  const prefs: FoodPreference[] = [];
  const clauses = parsed.restrictions.remainingText
    .split(CONFLICT_CLAUSE_SPLIT_PATTERN)
    .filter(Boolean);
  for (const id of ["pork", "beef", "lamb", "poultry", "fish", "shellfish"] as FoodGroupId[]) {
    if (clauses.some((c) => hasAffirmativeDemand(c, `(?:${FOOD_GROUPS[id].words})`))) {
      prefs.push({
        label: FOOD_GROUPS[id].label,
        test: (meal) => mealTextContainsGroup(collectExplicitText(meal), id),
      });
    }
  }
  if (!parsed.avoidSpicy && clauses.some((c) => hasAffirmativeDemand(c, SPICY_DEMAND_SOURCE))) {
    prefs.push({ label: "辣味", test: (meal) => meal.hasSpicy === true });
  }
  if (/水餃|鍋貼|煎餃|蒸餃|餃子/.test(parsed.restrictions.remainingText)) {
    prefs.push({ label: "餃類", test: (meal) => /餃|鍋貼/.test(meal.name) });
  }
  if (/熱湯|喝湯|湯品|清湯|想喝[^，。]{0,4}湯/.test(parsed.restrictions.remainingText)) {
    prefs.push({ label: "湯品", test: (meal) => /湯/.test(meal.name) });
  }
  if (parsed.wantsRice) prefs.push({ label: "飯類", test: isRiceDish });
  if (parsed.wantsNoodles) prefs.push({ label: "麵食", test: isNoodleDish });
  return prefs;
}

/** null 與 Infinity 相減會變成 NaN，改用很大的數代表未知 */
function comparableNumber(value: number | null): number {
  return value ?? Number.MAX_SAFE_INTEGER;
}

/** 由輸入內容與餐點 ID 算出固定的排序值（FNV-1a） */
function rotationKey(seed: string, id: string): number {
  let hash = 0x811c9dc5;
  for (const ch of `${seed}|${id}`) {
    hash = Math.imul(hash ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  }
  // 再攪拌一次，避免相近的 ID 排序值也相近
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b) >>> 0;
  return (hash ^ (hash >>> 13)) >>> 0;
}

/** 首選不變；後面的選項在同等級內優先挑不同店家類型 */
function pickVaried(
  sorted: EvaluatedMeal[],
  levelOf: (m: EvaluatedMeal) => number,
  count: number,
): EvaluatedMeal[] {
  const rest = [...sorted];
  const picked: EvaluatedMeal[] = [];
  while (picked.length < count && rest.length > 0) {
    const level = levelOf(rest[0]);
    const used = new Set(picked.map((m) => m.meal.storeCategory));
    const idx = rest.findIndex((m) => levelOf(m) === level && !used.has(m.meal.storeCategory));
    picked.push(...rest.splice(Math.max(idx, 0), 1));
  }
  return picked;
}

/** 說明首選餐點符合哪些條件；只列出實際檢查過的項目 */
function buildMatchReasons(
  entry: EvaluatedMeal,
  parsed: ParsedInput,
  prefs: FoodPreference[],
): string[] {
  const out: string[] = [];
  if (parsed.budget !== null && entry.totalPrice !== null) {
    out.push(`價格 ${entry.totalPrice} 元，在預算 ${parsed.budget} 元內`);
  }
  if (parsed.gapMinutes !== null && entry.estimatedMinutes !== null) {
    out.push(`預估 ${entry.estimatedMinutes} 分鐘，來得及在 ${parsed.gapMinutes} 分鐘空堂內`);
  }
  const avoided = listConstraints(parsed).filter((c) => /^(?:不吃|素食|全素)/.test(c));
  if (avoided.length > 0) out.push(`資料中的成分符合：${avoided.join("、")}`);
  for (const p of prefs) if (p.test(entry.meal)) out.push(`符合想吃的：${p.label}`);
  return out;
}

function formatMealLine(entry: EvaluatedMeal, hasBudget: boolean): string {
  const priceText =
    entry.totalPrice !== null
      ? `${entry.totalPrice} 元${hasBudget ? "（符合預算）" : ""}`
      : "價格未知（未確認）";
  const timeText =
    entry.estimatedMinutes !== null ? `預估 ${entry.estimatedMinutes} 分鐘` : "等待時間未提供";
  const componentText =
    entry.meal.components && entry.meal.components.length > 0
      ? `〔${entry.meal.components.map((c) => c.name).join("＋")}〕`
      : "";
  const confirmNote = isIngredientFullyConfirmed(entry.meal) ? "" : "（成分尚未確認）";
  return `${entry.meal.name}${componentText}（${priceText}，${timeText}）${confirmNote}`;
}

/**
 * 依據結構化餐點資料與硬性過濾條件產生推薦評估結果。
 * 預設使用 VERIFIED_MEAL_CATALOG（目前為空，不會捏造任何店家／價格／等待時間）。
 */
export function evaluateLunchRecommendation(
  rawQuery: string,
  catalog: readonly MealItem[] = VERIFIED_MEAL_CATALOG,
): RecommendationEvaluation {
  const parsed = parseUserQuery(rawQuery);
  const constraintSummary = formatConstraintSummary(parsed);
  const understoodConditions = listConstraints(parsed);
  const conflicts = detectDietaryConflicts(rawQuery, parsed);

  // 若偵測到明確互相矛盾的飲食條件，不自動選擇或刪除條件，直接回傳 insufficient_data 並提醒重新確認
  if (conflicts.length > 0) {
    const conflictReasons = conflicts.map((c) => c.message);
    return {
      status: "insufficient_data",
      parsed,
      matches: [],
      unconfirmedCandidates: [],
      ingredientDetails: [],
      rejectedCount: 0,
      understoodConditions,
      reasons: conflictReasons,
      conflicts,
      recommendation: {
        推薦店家類型: "飲食條件衝突（確認前暫不提供推薦）",
        預估等待時間: "確認衝突條件前暫不估算等待時間",
        推薦餐點: `${DIETARY_CONFLICT_REMINDER} 衝突項目：${conflictReasons.join("；")}。`,
        一鍵點餐話術: "飲食條件尚有衝突，確認前暫不產生點餐話術。",
      },
    };
  }

  // 尚未串接真實店家資料庫時，直接回傳 insufficient_data，不編造任何推薦
  if (catalog.length === 0) {
    const reasons = [
      "目前尚未串接真實校園店家與菜單資料庫，無法提供可驗證的店家、價格或等待時間。",
    ];
    return {
      status: "insufficient_data",
      parsed,
      matches: [],
      unconfirmedCandidates: [],
      ingredientDetails: [],
      rejectedCount: 0,
      understoodConditions,
      reasons,
      recommendation: {
        推薦店家類型: "資料不足（目前無已驗證的校園店家資料）",
        預估等待時間: "無可靠等待時間資料（未估算，不會捏造分鐘數或尖峰時段）",
        推薦餐點: `目前沒有可驗證的推薦資料（已記錄您的條件：${constraintSummary}）。請上傳清楚的菜單圖片，或待串接真實店家資料後再查詢。`,
        一鍵點餐話術: "目前沒有可驗證的餐點資料，暫不產生點餐話術。",
      },
    };
  }

  const matches: EvaluatedMeal[] = [];
  const unconfirmedCandidates: EvaluatedMeal[] = [];
  const rejectedRestrictedDetails: IngredientStatusDetail[] = [];
  const rejectedMeals: RejectedMeal[] = [];
  const rejectReasonSet = new Set<string>();
  const unconfirmedReasonSet = new Set<string>();
  let rejectedCount = 0;

  for (const meal of catalog) {
    const totalPrice = calculateMealTotalPrice(meal);
    const estimatedMinutes = getValidEstimatedMinutes(meal);
    const fullyConfirmed = isIngredientFullyConfirmed(meal);
    const ingredientStatus = buildIngredientStatusDetail(meal, parsed);
    const hardRejectReasons: string[] = [];
    const unconfirmedReasons: string[] = [];

    // 1. 豬肉忌口（獨立判斷；必須 hasPork === false 且完整成分已確認）
    if (parsed.avoidPork) {
      if (hasExplicitPork(meal)) {
        hardRejectReasons.push("明確含豬肉相關成分，違反不吃豬肉條件");
      } else if (meal.hasPork === "unknown") {
        unconfirmedReasons.push("是否含豬肉未知，成分待確認");
      } else if (!fullyConfirmed) {
        unconfirmedReasons.push("湯底、醬料或完整成分尚未確認，無法確認是否含豬肉");
      }
    }

    // 2. 牛肉忌口（獨立判斷；不影響純豬肉／純羊肉餐點）
    if (parsed.avoidBeef) {
      if (hasExplicitBeef(meal)) {
        hardRejectReasons.push("明確含牛肉相關成分，違反不吃牛肉條件");
      } else if (meal.hasBeef === "unknown" || meal.hasBeef === undefined) {
        unconfirmedReasons.push("是否含牛肉未知，成分待確認");
      } else if (!fullyConfirmed) {
        unconfirmedReasons.push("湯底、醬料或完整成分尚未確認，無法確認是否含牛肉");
      }
    }

    // 3. 羊肉忌口（獨立判斷；不影響純豬肉／純牛肉餐點）
    if (parsed.avoidLamb) {
      if (hasExplicitLamb(meal)) {
        hardRejectReasons.push("明確含羊肉相關成分，違反不吃羊肉條件");
      } else if (meal.hasLamb === "unknown" || meal.hasLamb === undefined) {
        unconfirmedReasons.push("是否含羊肉未知，成分待確認");
      } else if (!fullyConfirmed) {
        unconfirmedReasons.push("湯底、醬料或完整成分尚未確認，無法確認是否含羊肉");
      }
    }

    // 4. 辣味忌口
    if (parsed.avoidSpicy) {
      if (meal.hasSpicy === true) {
        hardRejectReasons.push("明確含辣味成分，違反不吃辣條件");
      } else if (meal.hasSpicy === "unknown" || meal.hasSpicy === undefined) {
        unconfirmedReasons.push("是否含辣未知，成分待確認");
      } else if (!fullyConfirmed) {
        unconfirmedReasons.push("湯底、醬料或完整成分尚未確認，無法確認是否含辣");
      }
    }

    // 5. 素食條件
    if (parsed.isVegetarian) {
      if (
        meal.isVegetarian === false ||
        hasExplicitPork(meal) ||
        hasExplicitBeef(meal) ||
        hasExplicitLamb(meal)
      ) {
        hardRejectReasons.push("非素食餐點，違反素食條件");
      } else if (meal.isVegetarian === "unknown") {
        unconfirmedReasons.push("是否為素食未知，成分待確認");
      } else if (!fullyConfirmed) {
        unconfirmedReasons.push("湯底、醬料或完整成分尚未確認，無法保證符合素食條件");
      }
    }

    // 5-1. 其他食材限制、過敏、全素與清真
    const { restrictions } = parsed;
    const mealText = collectExplicitText(meal);
    const extraGroups = new Set<FoodGroupId>([
      ...restrictions.groups,
      ...restrictions.vegetarianExtras,
    ]);
    for (const id of extraGroups) {
      const label = FOOD_GROUPS[id].label;
      const handledAbove = id === "pork" || id === "beef" || id === "lamb";
      if (!handledAbove && mealTextContainsGroup(mealText, id)) {
        hardRejectReasons.push(`明確含${label}相關成分，違反你的飲食限制`);
      } else if (restrictions.allergies.has(id)) {
        unconfirmedReasons.push(`資料沒有過敏原與交叉接觸的確認，無法保證不含${label}`);
      } else if (!handledAbove && !fullyConfirmed) {
        unconfirmedReasons.push(`完整成分尚未確認，無法確認是否含${label}`);
      }
    }
    for (const custom of restrictions.custom) {
      if (mealText.includes(custom.word)) {
        hardRejectReasons.push(`明確含「${custom.word}」，違反你的飲食限制`);
      } else if (custom.allergy) {
        unconfirmedReasons.push(`資料沒有過敏原與交叉接觸的確認，無法保證不含「${custom.word}」`);
      } else if (!fullyConfirmed) {
        unconfirmedReasons.push(`完整成分尚未確認，無法確認是否含「${custom.word}」`);
      }
    }
    if (restrictions.isHalal) {
      unconfirmedReasons.push("資料沒有清真認證資訊，無法確認是否符合清真飲食");
    }

    // 6. 不吃飯（含便當、滷肉飯、雞肉飯、蓋飯、丼飯、粥等）
    if (parsed.avoidRice) {
      if (isRiceDish(meal)) {
        hardRejectReasons.push("屬於飯類／便當／粥品，違反不吃飯條件");
      } else if (meal.starchType === "unknown") {
        unconfirmedReasons.push("主食類型未知，無法確認是否為飯類");
      }
    }

    // 7. 不吃麵
    if (parsed.avoidNoodles) {
      if (isNoodleDish(meal)) {
        hardRejectReasons.push("屬於麵食，違反不吃麵條件");
      } else if (meal.starchType === "unknown") {
        unconfirmedReasons.push("主食類型未知，無法確認是否為麵食");
      }
    }

    // 8. 預算硬性檢查（價格未知或未標示免費的 0 元不得宣稱符合預算）
    if (parsed.budget !== null) {
      if (totalPrice === null) {
        unconfirmedReasons.push("價格未知，無法確認是否符合預算");
      } else if (totalPrice > parsed.budget) {
        hardRejectReasons.push(`總價 ${totalPrice} 元超過預算 ${parsed.budget} 元`);
      }
    }

    // 9. 空堂時間硬性檢查（時間未知時不得捏造或宣稱來得及）
    if (parsed.gapMinutes !== null) {
      if (estimatedMinutes === null) {
        unconfirmedReasons.push("缺少可靠等待時間資料，無法確認是否小於空堂時間");
      } else if (estimatedMinutes > parsed.gapMinutes) {
        hardRejectReasons.push(`預估耗時 ${estimatedMinutes} 分鐘超過空堂時間 ${parsed.gapMinutes} 分鐘`);
      }
    }

    if (hardRejectReasons.length > 0) {
      rejectedCount += 1;
      rejectedMeals.push({ name: meal.name, reasons: hardRejectReasons });
      for (const r of hardRejectReasons) rejectReasonSet.add(r);
      if (ingredientStatus.explicitlyRestrictedMatches.length > 0) {
        rejectedRestrictedDetails.push(ingredientStatus);
      }
      continue;
    }

    if (unconfirmedReasons.length > 0) {
      for (const r of unconfirmedReasons) unconfirmedReasonSet.add(r);
      unconfirmedCandidates.push({
        meal,
        totalPrice,
        estimatedMinutes,
        unconfirmedReasons,
        ingredientStatus,
      });
      continue;
    }

    matches.push({
      meal,
      totalPrice,
      estimatedMinutes,
      unconfirmedReasons: [],
      ingredientStatus,
    });
  }

  const preferences = collectPreferences(parsed);
  const unmetPreferences = (entry: EvaluatedMeal) =>
    preferences.filter((p) => !p.test(entry.meal)).length;

  // 先問想吃的，再問缺最少資訊的
  const bestUnmet = matches.length > 0 ? Math.min(...matches.map(unmetPreferences)) : Infinity;
  const storeQuestions = unconfirmedCandidates
    // 已有可推薦餐點時，只問跟想吃的一樣相關的，不塞不相干的餐點
    .filter((c) => unmetPreferences(c) <= bestUnmet)
    .sort(
      (a, b) =>
        unmetPreferences(a) - unmetPreferences(b) ||
        getMealCategoryPriority(a.meal) - getMealCategoryPriority(b.meal) ||
        a.unconfirmedReasons.length - b.unconfirmedReasons.length,
    )
    .map((c) => buildStoreQuestion(c, parsed, isIngredientFullyConfirmed(c.meal)))
    .filter((q): q is StoreQuestion => q !== null)
    .slice(0, 3);

  // 若無任何通過硬性條件與確認條件的餐點
  if (matches.length === 0) {
    if (unconfirmedCandidates.length > 0) {
      const reasons = Array.from(unconfirmedReasonSet);
      const pendingNames = unconfirmedCandidates
        .slice(0, 3)
        .map((c) => `${c.meal.name}（${c.unconfirmedReasons.join("；")}）`)
        .join("、");
      return {
        status: "insufficient_data",
        parsed,
        matches: [],
        unconfirmedCandidates,
        storeQuestions,
        ingredientDetails: unconfirmedCandidates.slice(0, 3).map((c) => c.ingredientStatus),
        rejectedCount,
        rejectedMeals,
        understoodConditions,
        reasons,
        recommendation: {
          推薦店家類型: "資料不足（尚無成分／價格／時間皆已確認的符合品項）",
          預估等待時間:
            parsed.gapMinutes !== null
              ? `無法確認是否在 ${parsed.gapMinutes} 分鐘內完成（缺少可靠時間資料或必要條件未確認）`
              : "無可靠等待時間資料",
          推薦餐點: `沒有可確認符合條件的餐點（條件：${constraintSummary}）。待確認項目：${pendingNames}。以上項目未經確認，不列入安全推薦。`,
          一鍵點餐話術: "目前沒有可確認符合條件的餐點，暫不產生點餐話術；建議先向店家確認成分、價格與等待時間。",
        },
      };
    }

    const reasons =
      rejectReasonSet.size > 0
        ? Array.from(rejectReasonSet)
        : ["現有資料中沒有符合所有條件的餐點。"];
    return {
      status: "no_match",
      parsed,
      matches: [],
      unconfirmedCandidates: [],
      ingredientDetails: rejectedRestrictedDetails.slice(0, 3),
      rejectedCount,
      rejectedMeals,
      understoodConditions,
      reasons,
      recommendation: {
        推薦店家類型: "無符合條件的推薦",
        預估等待時間:
          parsed.gapMinutes !== null
            ? `現有資料中沒有可於 ${parsed.gapMinutes} 分鐘內且符合所有條件的方案`
            : "無符合條件的方案",
        推薦餐點: `沒有符合條件的推薦（條件：${constraintSummary}）。排除原因：${reasons.join("；")}。`,
        一鍵點餐話術: "沒有符合條件的餐點，暫不產生點餐話術。",
      },
    };
  }

  // 排序：已明確分類之主餐優先（unknown/缺漏不視為主餐），同類別內再看偏好、是否趕時間，其餘輪流
  const wantsCheapest = /便宜|省錢|最省|沒什麼錢/.test(rawQuery);
  const isRushing = /趕時間|來不及|馬上|超趕|快一點|越快越好|最快/.test(rawQuery);
  const rotationSeed = rawQuery.replace(/[\s，,。.；;、！!？?]/g, "");
  const isTimeTight = (entry: EvaluatedMeal) =>
    parsed.gapMinutes !== null &&
    (entry.estimatedMinutes === null || entry.estimatedMinutes > parsed.gapMinutes / 2);
  matches.sort((a, b) => {
    // 點名想吃的（例如牛肉麵、水餃）優先於主餐分類
    const aUnmet = unmetPreferences(a);
    const bUnmet = unmetPreferences(b);
    if (aUnmet !== bUnmet) return aUnmet - bUnmet;

    const aCategory = getMealCategoryPriority(a.meal);
    const bCategory = getMealCategoryPriority(b.meal);
    if (aCategory !== bCategory) return aCategory - bCategory;

    if (parsed.wantsNoodles && !parsed.avoidNoodles) {
      const aScore = a.meal.starchType === "noodle" ? 0 : 1;
      const bScore = b.meal.starchType === "noodle" ? 0 : 1;
      if (aScore !== bScore) return aScore - bScore;
    }
    if (parsed.wantsRice && !parsed.avoidRice) {
      const aScore = a.meal.starchType === "rice" ? 0 : 1;
      const bScore = b.meal.starchType === "rice" ? 0 : 1;
      if (aScore !== bScore) return aScore - bScore;
    }

    if (wantsCheapest) {
      const byPrice = comparableNumber(a.totalPrice) - comparableNumber(b.totalPrice);
      if (byPrice !== 0) return byPrice;
    }

    // 真的趕時間才比誰快；時間都很充裕時，差幾分鐘沒有意義
    const aTight = isTimeTight(a);
    const bTight = isTimeTight(b);
    if (aTight !== bTight) return aTight ? 1 : -1;
    if (aTight || isRushing) {
      const byTime = comparableNumber(a.estimatedMinutes) - comparableNumber(b.estimatedMinutes);
      if (byTime !== 0) return byTime;
    }

    // 條件一樣好：依輸入內容輪流，避免永遠推同一道；同樣的輸入結果固定
    return rotationKey(rotationSeed, a.meal.id) - rotationKey(rotationSeed, b.meal.id);
  });

  const topMatches = pickVaried(
    matches,
    (m) => unmetPreferences(m) * 10 + getMealCategoryPriority(m.meal),
    3,
  );
  const primary = topMatches[0];
  const hasBudget = parsed.budget !== null;

  const waitTimeText =
    primary.estimatedMinutes !== null
      ? parsed.gapMinutes !== null
        ? `約 ${primary.estimatedMinutes} 分鐘（小於或等於您的 ${parsed.gapMinutes} 分鐘空堂）`
        : `約 ${primary.estimatedMinutes} 分鐘`
      : "無可靠等待時間資料";

  const orderedMatches = [...topMatches, ...matches.filter((m) => !topMatches.includes(m))];
  const mealSummary = topMatches.map((m) => formatMealLine(m, hasBudget)).join("；");
  const unconfirmedNote =
    unconfirmedCandidates.length > 0
      ? `（另有 ${unconfirmedCandidates.length} 項因成分／價格／時間未確認，未列入推薦。）`
      : "";

  const notices: string[] = [];
  if (understoodConditions.length === 0 && preferences.length === 0) {
    notices.push("沒有讀到明確條件，以下是一般推薦。補上預算、空堂時間或忌口會更準確。");
  }
  const missing = preferences.filter((p) => !p.test(primary.meal)).map((p) => p.label);
  if (missing.length > 0) {
    notices.push(`符合條件的餐點中，沒有同時滿足你想吃的「${missing.join("、")}」，以下是最接近的選項。`);
  }
  if (!isIngredientFullyConfirmed(primary.meal)) {
    notices.push("這道餐點的成分尚未確認，有忌口或過敏請先問店家。");
  }

  return {
    status: "success",
    parsed,
    matches: orderedMatches,
    matchedMeals: orderedMatches.map((m) => ({
      name: m.meal.name,
      storeCategory: m.meal.storeCategory ?? "",
      totalPrice: m.totalPrice,
      estimatedMinutes: m.estimatedMinutes,
    })),
    unconfirmedCandidates,
    storeQuestions,
    ingredientDetails: topMatches.map((m) => m.ingredientStatus),
    rejectedCount,
    rejectedMeals,
    understoodConditions,
    matchReasons: buildMatchReasons(primary, parsed, preferences),
    notices,
    reasons: [],
    recommendation: {
      推薦店家類型: primary.meal.storeCategory || "依資料來源分類（未指定特定店家）",
      預估等待時間: waitTimeText,
      推薦餐點: `${mealSummary}${unconfirmedNote}`,
      一鍵點餐話術: `「老闆你好，我要外帶一份${primary.meal.name}，謝謝！」`,
    },
  };
}

/**
 * 維持既有 App.tsx 所需的函式介面。
 * 預設僅使用已驗證的 VERIFIED_MEAL_CATALOG（目前為空），絕不輸出虛構資料。
 */
export function generateLunchRecommendation(rawQuery: string): LunchRecommendation {
  return evaluateLunchRecommendation(rawQuery, VERIFIED_MEAL_CATALOG).recommendation;
}
