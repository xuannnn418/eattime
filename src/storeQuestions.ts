import { FOOD_GROUPS, type FoodGroupId } from "./dietaryRestrictions.ts";
import type { EvaluatedMeal, ParsedInput } from "./lunchRuleEngine.ts";

/** 「幫我問店家」：把系統無法確認的事，變成可以直接念給店家聽的一段話 */
export interface StoreQuestion {
  mealName: string;
  question: string;
}

/** 各類食材最容易藏在哪裡，讓問題問得到重點 */
const HIDDEN_SOURCES: Partial<Record<FoodGroupId, string>> = {
  pork: "豬肉、豬油或大骨湯",
  beef: "牛肉、牛油或牛骨湯",
  lamb: "羊肉或羊骨湯",
  poultry: "雞、鴨、鵝肉或雞湯",
  fish: "魚、柴魚或魚露",
  shellfish: "蝦、蟹、貝類、蠔油或沙茶",
  egg: "蛋或美乃滋",
  dairy: "牛奶、奶油或起司",
  nuts: "花生、堅果或沙茶",
  sesame: "芝麻、麻醬或香油",
  gluten: "麵粉、麵筋或一般醬油",
  soy: "豆製品或醬油",
  alcohol: "米酒、料理酒或味醂",
  allium: "蔥、蒜、韭菜或洋蔥",
};

function sourcesOf(id: FoodGroupId): string {
  return HIDDEN_SOURCES[id] ?? FOOD_GROUPS[id].label;
}

export function buildStoreQuestion(
  entry: EvaluatedMeal,
  parsed: ParsedInput,
  ingredientsConfirmed: boolean,
): StoreQuestion | null {
  const { restrictions: r } = parsed;
  const asks: string[] = [];

  // 過敏：不論成分資料是否完整都要問，並追問共用器具
  const allergyNames = [
    ...[...r.allergies].map((id) => FOOD_GROUPS[id].label.replace("／", "、")),
    ...r.custom.filter((c) => c.allergy && c.word !== "未說明的過敏原").map((c) => c.word),
  ];
  if (allergyNames.length > 0) {
    const sources = [
      ...[...r.allergies].map(sourcesOf),
      ...r.custom.filter((c) => c.allergy && c.word !== "未說明的過敏原").map((c) => c.word),
    ];
    asks.push(
      `我對${allergyNames.join("、")}過敏，請問這道有沒有用到${sources.join("，或是")}？鍋子、油或夾子會和含有這些的餐點共用嗎？`,
    );
  } else if (r.custom.some((c) => c.allergy)) {
    asks.push("我有食物過敏，可以告訴我這道用了哪些食材和醬料嗎？");
  }

  if (r.isHalal) asks.push("請問這道有清真認證嗎？有沒有用到豬肉、豬油或酒？");

  if (!ingredientsConfirmed) {
    if (parsed.isVegetarian) {
      const extras = [...r.vegetarianExtras].map((id) => sourcesOf(id));
      asks.push(
        `我吃素，請問湯底、醬料和炒菜的油都是素的嗎？${extras.length > 0 ? `有沒有加${extras.join("，或是")}？` : ""}`,
      );
    }
    const avoided = [...new Set<FoodGroupId>([
      ...(parsed.avoidPork ? (["pork"] as const) : []),
      ...(parsed.avoidBeef ? (["beef"] as const) : []),
      ...(parsed.avoidLamb ? (["lamb"] as const) : []),
      ...r.groups,
    ])].filter((id) => !r.allergies.has(id) && !(r.isHalal && (id === "pork" || id === "alcohol")));
    if (avoided.length > 0) {
      asks.push(
        `我不吃${avoided.map((id) => FOOD_GROUPS[id].label.replace("／", "、")).join("和")}，請問湯底、醬料或配料有用到${avoided.map(sourcesOf).join("，或是")}嗎？`,
      );
    }
    const customAvoid = r.custom.filter((c) => !c.allergy).map((c) => c.word);
    if (customAvoid.length > 0) asks.push(`請問裡面有${customAvoid.join("或")}嗎？可以不要加嗎？`);
    if (parsed.avoidSpicy) asks.push("我不吃辣，請問這道會辣嗎？可以做不辣的嗎？");
  }

  if (entry.totalPrice === null) asks.push("請問這道多少錢？");
  if (entry.estimatedMinutes === null && parsed.gapMinutes !== null) {
    asks.push(`請問現在點大概要等多久？我只有 ${parsed.gapMinutes} 分鐘。`);
  }

  if (asks.length === 0) return null;
  return {
    mealName: entry.meal.name,
    question: `老闆你好，我想點${entry.meal.name}。${asks.join("")}謝謝！`,
  };
}
