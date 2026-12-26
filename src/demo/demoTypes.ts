import type {
  MealCategory,
  MealComponent,
  StarchType,
  TriStateBoolean,
} from "../lunchRuleEngine.ts";

/**
 * 獨立虛擬模擬資料庫（DEMO）型別定義（Phase E2）。
 *
 * 【嚴格隔離原則】
 * 1. 本檔僅使用 type-only import，不匯入任何正式資料檔或規則引擎 runtime。
 * 2. 與 StoreRecord / MenuMealRecord 完全分離，型別層面強制標記 isDemo: true 與 dataOrigin: "DEMO_SIMULATION"。
 * 3. DEMO 資料僅供競賽展示與推薦規則測試使用，不得代表任何真實店家、真實價格或真實成分安全性。
 */

export type DemoDataOrigin = "DEMO_SIMULATION";

/** 虛擬模擬店家資料 */
export interface DemoStoreRecord {
  /** 必須以 demo-store- 開頭的唯一識別碼 */
  id: `demo-store-${string}`;
  /** 明確標示「DEMO 模擬」之虛構店名 */
  name: string;
  /** 店家類型說明（不得使用真實店家名稱） */
  category: string;
  /** 虛構區域說明（不得填寫真實門牌地址） */
  virtualAreaNote: string;
  /** 固定標記為 true，供載入器與隔離檢查辨識 */
  isDemo: true;
  /** 固定標記為 DEMO_SIMULATION */
  dataOrigin: DemoDataOrigin;
  /** 模擬資料來源與用途說明 */
  simulationNote: string;
}

/** 虛擬模擬餐點資料 */
export interface DemoMealRecord {
  /** 必須以 demo-meal- 開頭的唯一識別碼 */
  id: `demo-meal-${string}`;
  /** 必須對應 DemoStoreRecord.id，不得為孤兒 ID */
  demoStoreId: `demo-store-${string}`;
  /** 固定標記為 true */
  isDemo: true;
  /** 固定標記為 true（雙重保險：即使誤傳入正式 catalogLoader 亦會被 isMockRecord 攔截） */
  isMock: true;
  /** 固定標記為 DEMO_SIMULATION */
  dataOrigin: DemoDataOrigin;
  /** 模擬餐點名稱 */
  name: string;
  /** 模擬售價（元）；未知或未明確免費之 0 必須維持 null */
  price: number | null;
  /** 僅在模擬情境明確設定免費／$0 時為 true */
  isExplicitlyFree?: boolean;
  /** 組合餐點子項（選填） */
  components?: MealComponent[];
  /** 模擬可見配料清單 */
  ingredients: string[];
  hasPork: TriStateBoolean;
  hasBeef: TriStateBoolean;
  hasLamb: TriStateBoolean;
  hasSpicy: TriStateBoolean;
  starchType: StarchType;
  /** 明確餐點類別（main / side / snack / drink / unknown） */
  mealCategory: MealCategory;
  isVegetarian: TriStateBoolean;
  /** 湯底資訊（模擬測試用；未提供時為 null） */
  brothInfo: string | null;
  /** 醬料資訊（模擬測試用；未提供時為 null） */
  sauceInfo: string | null;
  /** 調味料資訊（模擬測試用；未提供時為 null） */
  seasoningInfo: string | null;
  /** 程式測試中人為設定之完整成分確認旗標（不代表真實食品成分） */
  ingredientsConfirmed: boolean;
  /** 程式測試中人為設定之完整配方列示旗標（不代表真實食品成分） */
  fullIngredientsListed: boolean;
  /** 模擬製作與等待分鐘數；未知時為 null */
  estimatedMinutes: number | null;
  /** 展示用店家類型（必須包含 DEMO 模擬標記） */
  storeCategory: string;
  /** 資料來源標籤 */
  sourceLabel: string;
  /** 模擬資料用途與非真實聲明 */
  simulationNote: string;
}
