/**
 * 飲食限制解析（E7.3 補強）。
 *
 * 原則：使用者說了限制，系統就必須「擋下」、「列為待確認」或「明講看不懂」，不可默默忽略。
 * 本檔為純函式、不匯入規則引擎，避免循環依賴。
 */

export type FoodGroupId =
  | "pork" | "beef" | "lamb" | "poultry" | "fish" | "shellfish"
  | "egg" | "dairy" | "nuts" | "sesame" | "gluten" | "soy" | "alcohol" | "allium";

interface FoodGroup {
  label: string;
  /** 使用者可能的說法（長詞在前） */
  words: string;
  /** 餐點文字中代表「明確含有」的字樣 */
  mealSource: string;
}

export const FOOD_GROUPS: Record<FoodGroupId, FoodGroup> = {
  pork: { label: "豬肉", words: "豬肉|豬油|豬骨|豬血|豬排|豬腳|排骨|控肉|滷肉|魯肉|肉燥|叉燒|培根|火腿|臘肉|貢丸|豬", mealSource: "豬|排骨|控肉|滷肉|魯肉|肉燥|叉燒|培根|火腿|臘肉|貢丸|五花|松阪" },
  beef: { label: "牛肉", words: "牛肉|牛油|牛骨|牛腱|牛腩|牛排|牛雜|牛筋|牛", mealSource: "牛肉|牛油|牛骨|牛大骨|牛高湯|牛腱|牛腩|牛雜|牛筋|牛排|牛丼|肥牛" },
  lamb: { label: "羊肉", words: "羊肉|羊油|羊骨|羊排|羊腩|羊", mealSource: "羊" },
  poultry: { label: "雞／鴨／鵝肉", words: "雞肉|雞腿|雞胸|雞排|雞絲|雞湯|鴨肉|鴨血|鵝肉|家禽|雞(?!蛋)|鴨(?!蛋)|鵝", mealSource: "雞(?!蛋)|鴨(?!蛋)|鵝" },
  fish: { label: "魚類", words: "魚肉|魚類|鮭魚|鮪魚|鯖魚|鱈魚|柴魚|魚", mealSource: "魚|鮭|鯖|鮪|鯛|鱈|鰹" },
  shellfish: { label: "蝦蟹貝類", words: "甲殼類|帶殼海鮮|有殼海鮮|貝類|蝦子|蝦仁|鮮蝦|螃蟹|蛤蜊|牡蠣|花枝|魷魚|章魚|蝦|蟹|蚵", mealSource: "蝦|蟹|蛤|蚵|牡蠣|干貝|貝(?!果)|魷|花枝|章魚|烏賊|透抽|小卷|海鮮|沙茶|蠔油|XO醬" },
  egg: { label: "蛋", words: "雞蛋|鴨蛋|蛋類|蛋(?!奶|素|餅|糕|白質)", mealSource: "蛋(?!白質)|美乃滋|意麵" },
  dairy: { label: "奶類", words: "乳製品|奶製品|鮮奶|鮮乳|奶類|乳糖|起司|奶油|奶(?!素|茶)", mealSource: "(?<!豆|椰)奶|(?<!豆|腐)乳(?!酸菜)|起司|芝士|優格|拿鐵|焗烤" },
  nuts: { label: "花生／堅果", words: "花生|堅果類|堅果|杏仁|腰果|核桃", mealSource: "花生|堅果|杏仁|腰果|核桃|開心果|榛果|沙茶" },
  sesame: { label: "芝麻", words: "芝麻|麻醬|麻油", mealSource: "芝麻|麻醬|胡麻|麻油|香油" },
  gluten: { label: "麩質／小麥", words: "麩質|麵筋|小麥|麥類", mealSource: "麵|麥|麩|餃|包|餛飩|雲吞|吐司|餅|油條|醬油|豆瓣" },
  soy: { label: "大豆", words: "大豆|黃豆|豆製品|豆類|豆腐|豆漿", mealSource: "豆腐|豆干|豆皮|豆漿|豆乳|黃豆|大豆|毛豆|味噌|醬油|豆瓣|素肉" },
  alcohol: { label: "酒類", words: "酒精|料理酒|米酒|酒", mealSource: "酒|味醂" },
  allium: { label: "五辛（蔥蒜韭）", words: "五辛|洋蔥|蔥蒜|青蔥|大蒜|韭菜|蔥|蒜", mealSource: "蔥|蒜|韭|蕗蕎" },
};

/** 一個詞涵蓋多個類別 */
const COMBINED_WORDS: ReadonlyArray<readonly [string, readonly FoodGroupId[]]> = [
  ["海鮮", ["fish", "shellfish"]],
  ["海產", ["fish", "shellfish"]],
  ["紅肉", ["pork", "beef", "lamb"]],
];

const GROUP_IDS = Object.keys(FOOD_GROUPS) as FoodGroupId[];
const SPICY_WORD = "辣椒|辣";
/** 「不吃肉」的肉：後面不可接「燥、圓、鬆」等 */
const ANY_MEAT_WORD = "肉類|葷食|葷|肉(?![燥圓鬆羹粽])";
const ANY_FOOD = [
  ...COMBINED_WORDS.map(([w]) => w),
  ...GROUP_IDS.map((id) => FOOD_GROUPS[id].words),
  SPICY_WORD,
  ANY_MEAT_WORD,
].join("|");

const FOOD_LIST = `(?:${ANY_FOOD})(?:\\s*(?:、|和|與|及|跟|或|還有|以及|\\/)?\\s*(?:${ANY_FOOD}))*`;
/** 「不吃豬肉，牛肉，羊肉」：逗號後的食材必須獨立成項，避免誤吃「，牛肉麵可以」 */
const COMMA_TAIL = `(?:\\s*[，,]\\s*${FOOD_LIST}(?=\\s*(?:[，,。；;、]|$)))*`;
const NEGATION =
  "(?:不太能吃|不太敢吃|不能吃|不可以吃|不可吃|不敢吃|不想吃|不愛吃|不喜歡吃|不喜歡|不吃|不喝|不能喝|不要吃|不要加|不要放|不要有|不要|不能有|不能加|不加|不含|別吃|別加|別放|避免吃|避免|避開|戒|禁|排除|沒有|無|忌)";

const PREFIX_PATTERN = new RegExp(
  `${NEGATION}(?:的(?:東西|食物)?(?:是|有)\\s*[:：]?)?\\s*(?:任何|太|含有|含|有)?\\s*(${FOOD_LIST}${COMMA_TAIL})`,
  "g",
);
const ALLERGY_PATTERN = new RegExp(
  `(?:對\\s*)?(${FOOD_LIST})\\s*(?:會|有|嚴重|輕微)*\\s*(?:過敏|不耐)|過敏(?:原)?(?:是|有|:|：)\\s*(${FOOD_LIST})`,
  "g",
);
const SUFFIX_PATTERN = new RegExp(
  `(${FOOD_LIST})\\s*(?:都|也|我)*\\s*(?:不行|不可以|不能吃|不敢吃|不吃|不要|NG)|(${FOOD_LIST})\\s*(?:以外|之外)|除了\\s*(${FOOD_LIST})`,
  "g",
);

const UNKNOWN_ALLERGY_PATTERN = /對?([\u4e00-\u9fff]{1,6}?)(?:會|有|嚴重|輕微)*過敏/g;
const UNKNOWN_AVOID_PATTERN =
  /(?:不要(?=香菜|芹菜|九層塔|內臟|茄子|苦瓜|青椒|香菇|洋菇|番茄|玉米|南瓜|芋頭)|不能吃|不敢吃|不想吃|不愛吃|不喜歡吃|不吃|不要加|不要放|別加|別放)([\u4e00-\u9fff]{1,5})/g;
/** 不是食材的常見接續字，避免把「不吃太多」當成忌口 */
const NOT_FOOD_PATTERN =
  /^(?:沒|無|不|食物|什麼|太|多|少|也|的|早餐|午餐|晚餐|飽|完|到|了|東西|冷|熱|冰|油|鹹|甜|這|那|什麼|飯|麵|便當|粥|素|蔬食|全素|純素|蛋奶素)/;

export interface CustomRestriction {
  word: string;
  allergy: boolean;
}

export interface DietaryRestrictions {
  groups: Set<FoodGroupId>;
  /** 過敏／不耐：資料沒有過敏原確認欄位，最多只能列為待確認 */
  allergies: Set<FoodGroupId>;
  spicy: boolean;
  anyMeat: boolean;
  /** 純素／全素等對蛋、奶、五辛的額外排除 */
  vegetarianExtras: Set<FoodGroupId>;
  isVegan: boolean;
  isHalal: boolean;
  custom: CustomRestriction[];
  /** 移除所有限制語句後的文字，供偵測「想吃什麼」使用 */
  remainingText: string;
}

/** 避免「牛奶」「牛番茄」被當成牛肉 */
export function canonicalizeFoodWords(text: string): string {
  return text
    .replace(/牛奶|牛乳/g, "鮮奶")
    .replace(/牛番茄/g, "番茄")
    .replace(/牛蒡/g, "蒡");
}

const CN_DIGITS: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

export function chineseNumeralToNumber(raw: string): number | null {
  // 口語「一百五」＝150、「一千二」＝1200
  const colloquial = raw.match(/^(.*[百千])([一二兩三四五六七八九])$/);
  if (colloquial && !colloquial[1].includes("零")) {
    const head = chineseNumeralToNumber(colloquial[1]);
    const unit = colloquial[1].endsWith("千") ? 100 : 10;
    return head === null ? null : head + CN_DIGITS[colloquial[2]] * unit;
  }
  let total = 0;
  let digit: number | null = null;
  for (const ch of raw) {
    if (ch in CN_DIGITS) {
      digit = CN_DIGITS[ch];
    } else {
      const unit = ch === "十" ? 10 : ch === "百" ? 100 : ch === "千" ? 1000 : null;
      if (unit === null) return null;
      total += (digit ?? 1) * unit;
      digit = null;
    }
  }
  return total + (digit ?? 0);
}

/** 只轉換緊鄰「元、分鐘、小時、點」等單位或接在「預算」後的中文數字 */
export function convertChineseNumerals(text: string): string {
  const num = "[零一二兩三四五六七八九十百千]+";
  const convert = (raw: string) => {
    const value = chineseNumeralToNumber(raw);
    return value === null ? raw : String(value);
  };
  return text
    .replace(/([一二兩三四五\d])\s*個?半小時/g, (_m, n: string) => {
      const h = /\d/.test(n) ? Number(n) : CN_DIGITS[n];
      return `${h * 60 + 30}分鐘`;
    })
    .replace(/([一二兩三四五\d])\s*個?小時半/g, (_m, n: string) => {
      const h = /\d/.test(n) ? Number(n) : CN_DIGITS[n];
      return `${h * 60 + 30}分鐘`;
    })
    .replace(/點半/g, "點30分")
    .replace(
      new RegExp(`${num}(?=\\s*(?:元|塊|分鐘|分|個?小時|點(?!心|餐|東西|菜)|以內|以下|左右))`, "g"),
      convert,
    )
    .replace(new RegExp(`(預算|最多|不超過|大概|大約)(\\s*)(${num})`, "g"), (_m, p, s, n) => p + s + convert(n));
}

function addFoods(list: string, out: DietaryRestrictions, allergy: boolean): void {
  let rest = list;
  const add = (id: FoodGroupId) => {
    out.groups.add(id);
    if (allergy) out.allergies.add(id);
  };
  for (const [word, ids] of COMBINED_WORDS) {
    if (rest.includes(word)) {
      ids.forEach(add);
      rest = rest.split(word).join("、");
    }
  }
  // 依長詞優先逐一消去，剩餘的單獨「肉」才算「不吃肉」
  for (const id of GROUP_IDS) {
    const pattern = new RegExp(FOOD_GROUPS[id].words, "g");
    if (pattern.test(rest)) {
      add(id);
      rest = rest.replace(new RegExp(FOOD_GROUPS[id].words, "g"), "、");
    }
  }
  if (new RegExp(SPICY_WORD).test(rest)) {
    out.spicy = true;
    rest = rest.replace(new RegExp(SPICY_WORD, "g"), "、");
  }
  // 「牛羊肉」的肉是牛羊的延伸，不是所有肉類
  if (/肉類|葷/.test(rest) || (/^肉/.test(rest.replace(/^[、\s]+/, "")) && !/^、/.test(rest))) {
    out.anyMeat = true;
  }
}

export function parseDietaryRestrictions(rawText: string): DietaryRestrictions {
  const text = canonicalizeFoodWords(rawText);
  const out: DietaryRestrictions = {
    groups: new Set(),
    allergies: new Set(),
    spicy: false,
    anyMeat: false,
    vegetarianExtras: new Set(),
    isVegan: false,
    isHalal: /清真|穆斯林|回教|伊斯蘭|halal/i.test(text),
    custom: [],
    remainingText: text,
  };

  let rest = text;
  const consume = (pattern: RegExp, allergy: boolean) => {
    rest = rest.replace(pattern, (...args) => {
      const list = args.slice(1, -2).find((g) => typeof g === "string" && g.length > 0);
      if (typeof list === "string") addFoods(list, out, allergy);
      return "，";
    });
  };
  consume(ALLERGY_PATTERN, true);
  consume(PREFIX_PATTERN, false);
  consume(SUFFIX_PATTERN, false);

  const addCustom = (raw: string, allergy: boolean) => {
    const word = raw.replace(/^(?:我|對|也|很|會|有)+/, "").replace(/(?:的|了|喔|啊|但|想)+.*$/, "");
    if (!word || NOT_FOOD_PATTERN.test(word) || out.custom.some((c) => c.word === word)) return;
    out.custom.push({ word, allergy });
  };
  rest = rest.replace(UNKNOWN_ALLERGY_PATTERN, (m, word: string) => {
    const before = out.custom.length;
    addCustom(word, true);
    return out.custom.length > before ? "，" : m;
  });
  rest = rest.replace(UNKNOWN_AVOID_PATTERN, (m, word: string) => {
    const before = out.custom.length;
    addCustom(word, false);
    return out.custom.length > before ? "，" : m;
  });
  // 只說「我會過敏」卻沒說對什麼：仍須提醒，不可忽略
  if (/過敏/.test(rest) && !/(?:沒有|沒|不會|無)[^，。]{0,4}過敏/.test(rest) && out.custom.length === 0 && out.allergies.size === 0) {
    out.custom.push({ word: "未說明的過敏原", allergy: true });
  }

  const vegText = text.replace(/(?:不是|沒有|沒|不|非)\s*(?:吃)?\s*(?:全素|純素|蛋奶素|蛋素|奶素)/g, "");
  if (/全素|純素|vegan/i.test(vegText)) {
    out.isVegan = true;
    (["egg", "dairy", "allium"] as const).forEach((g) => out.vegetarianExtras.add(g));
  } else if (/蛋奶素|奶蛋素/.test(vegText)) {
    out.vegetarianExtras.add("allium");
  } else if (/蛋素/.test(vegText)) {
    (["dairy", "allium"] as const).forEach((g) => out.vegetarianExtras.add(g));
  } else if (/奶素/.test(vegText)) {
    (["egg", "allium"] as const).forEach((g) => out.vegetarianExtras.add(g));
  }
  if (out.isHalal) {
    out.groups.add("pork");
    out.groups.add("alcohol");
  }

  out.remainingText = rest;
  return out;
}

const NEGATED_CONTENT = "(?:不含|未含|不加|無添加|無使用|不使用|未使用|無)\\s*";

export function mealTextContainsGroup(mealText: string, id: FoodGroupId): boolean {
  const source = FOOD_GROUPS[id].mealSource;
  const cleaned = canonicalizeFoodWords(mealText)
    // 「包心菜」是蔬菜，不是麵食
    .replace(/包心菜/g, "高麗菜")
    .replace(new RegExp(`${NEGATED_CONTENT}(?:${source})`, "g"), "");
  return new RegExp(source).test(cleaned);
}

export function describeRestrictions(r: DietaryRestrictions): string[] {
  const parts: string[] = [];
  for (const id of r.groups) {
    if (r.allergies.has(id)) parts.push(`${FOOD_GROUPS[id].label}過敏／不耐`);
    else if (id !== "pork" && id !== "beef" && id !== "lamb") parts.push(`不吃${FOOD_GROUPS[id].label}`);
  }
  if (r.isVegan) parts.push("全素／純素（排除蛋、奶、五辛）");
  else if (r.vegetarianExtras.size > 0) {
    parts.push(`素食另排除${[...r.vegetarianExtras].map((g) => FOOD_GROUPS[g].label).join("、")}`);
  }
  if (r.anyMeat) parts.push("不吃肉（以素食標準篩選）");
  if (r.isHalal) parts.push("清真飲食");
  for (const c of r.custom) parts.push(c.allergy ? `${c.word}過敏` : `不吃${c.word}`);
  return parts;
}
