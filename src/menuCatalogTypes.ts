import type { MealComponent, StarchType, TriStateBoolean } from "./lunchRuleEngine.ts";

/**
 * 正式菜單資料架構的共用型別定義。
 * 本檔僅包含 TypeScript 型別（無 runtime import），避免與規則引擎產生循環依賴。
 */

/** 資料來源類型 */
export type DataSourceType =
  | "store_confirmed"      // 人工整理並經店家直接確認
  | "manual_draft"         // 人工整理，尚未向店家確認
  | "ai_image_candidate";  // 使用者上傳圖片＋AI 辨識（僅限當次候選，不得進入正式資料）

/** 正式與草稿檔案允許的資料來源（型別層面排除 ai_image_candidate） */
export type CatalogDataSource = Exclude<DataSourceType, "ai_image_candidate">;

/** 資料可信度分級（須依實際欄位重新計算，不得只信手動標籤） */
export type DataTrustLevel =
  | "A_store_verified"      // 店家確認、資料有效、確認依據完整
  | "B_manual_unverified"   // 人工整理但未經店家確認
  | "C_ai_candidate"        // 使用者圖片與 AI 辨識候選
  | "D_unknown_or_expired"; // 未知、缺少必要依據或資料過期

/** 店家資料有效狀態 */
export type StoreActiveStatus = "active" | "paused" | "expired" | "draft";

/** 單項肉類成分的確認狀態 */
export type MeatConfirmationStatus = "confirmed" | "unconfirmed" | "unknown";

/** 店家確認依據方式 */
export type VerificationMethod =
  | "in_person_inquiry"     // 現場詢問確認
  | "phone_inquiry"         // 電話確認
  | "store_printed_spec"    // 店家紙本成分表／公告
  | "store_official_online" // 店家官方網站／粉專公告
  | "store_message";        // 店家官方訊息回覆

/** 店家資料 */
export interface StoreRecord {
  id: string;
  name: string;
  /** 店家地址；未確認時不得填入推測位置 */
  address: string;
  /** 店家類型（例如便當店、麵攤），會對應至 MealItem.storeCategory */
  category: string;
  source: CatalogDataSource;
  /** 最後確認日期，ISO 格式 YYYY-MM-DD；尚未確認時為 null */
  lastConfirmedAt: string | null;
  /** 有效期限，ISO 格式 YYYY-MM-DD；若為 null 則依預設天數檢查是否過期 */
  validUntil: string | null;
  status: StoreActiveStatus;
}

/** 店家直接核實進度（與網路候選狀態完全分離） */
export type StoreVerificationProgress =
  | "pending_contact" // 尚未聯絡店家
  | "in_progress"     // 聯絡或核實中
  | "confirmed"       // 已取得店家直接確認（仍須通過升級門檻檢查）
  | "paused"          // 暫緩核實
  | "rejected";       // 已確認停業、搬遷或不同意提供資料

/** 單一肉類的獨立確認依據 */
export interface MeatConfirmationDetail {
  status: MeatConfirmationStatus;
  method: VerificationMethod | null;
  basis: string | null;
  confirmedAt: string | null;
}

/** 單一隱藏成分（湯底／醬料／調味料）的獨立確認方式與依據 */
export interface ComponentVerificationDetail {
  method: VerificationMethod | null;
  basis: string | null;
  confirmedAt: string | null;
}

/** 價格調整更新紀錄 */
export interface PriceChangeEntry {
  previousPrice: number | null;
  nextPrice: number | null;
  changedAt: string;
  basis: string;
}

/** 餐點資料核實表（供後續店家確認時逐項填寫，價格與成分未知時必須維持 null 或 "unknown"） */
export interface MealVerificationChecklistItem {
  name: string;
  /** 售價（元）；未確認或未明確免費的 0 必須保持 null */
  price: number | null;
  /** 是否明確免費；未確認時為 "unknown" */
  isExplicitlyFree: boolean | "unknown";
  visibleIngredients: string[];
  hasPork: TriStateBoolean;
  hasBeef: TriStateBoolean;
  hasLamb: TriStateBoolean;
  brothInfo: string | null;
  sauceInfo: string | null;
  seasoningInfo: string | null;
  fullIngredientsConfirmed: boolean;
  /** 確認依據；未確認時為 null */
  verificationBasis: string | null;
  /** 既有共用確認日期 YYYY-MM-DD；未確認時為 null */
  confirmedAt: string | null;
  /** 價格獨立確認日期 YYYY-MM-DD（Phase 3C3 選填） */
  priceConfirmedAt?: string | null;
  /** 成分獨立確認日期 YYYY-MM-DD（Phase 3C3 選填） */
  ingredientsConfirmedAt?: string | null;
  /** 豬／牛／羊三種肉類各自獨立確認依據（Phase 3C3 選填） */
  meatVerification?: {
    pork: MeatConfirmationDetail;
    beef: MeatConfirmationDetail;
    lamb: MeatConfirmationDetail;
  };
  /** 湯底／醬料／調味料各自獨立確認方式與依據（Phase 3C3 選填） */
  hiddenComponentVerification?: {
    broth: ComponentVerificationDetail;
    sauce: ComponentVerificationDetail;
    seasoning: ComponentVerificationDetail;
  };
  /** 價格調整歷史紀錄（Phase 3C3 選填） */
  priceHistory?: PriceChangeEntry[];
}

/** 單一聯絡／營業資訊（電話、營業時間）的獨立確認紀錄（Phase 4D1） */
export interface ContactFieldVerification {
  status: "confirmed" | "unconfirmed" | "unknown";
  /** 獨立確認日期 YYYY-MM-DD；未知時為 null */
  confirmedAt: string | null;
  /** 獨立下次複核日期 YYYY-MM-DD；未知時為 null */
  nextReviewDate: string | null;
  /** 確認方式；未知時為 null */
  method: VerificationMethod | null;
  /** 具體確認依據（不得以搜尋摘要或部落格冒充店家確認）；未知時為 null */
  basis: string | null;
}

/** 可追溯的資料來源參照（Phase 4D1） */
export interface VerificationSourceReference {
  /** 來源名稱或標題（例如：店家現場紙本公告、官方訊息回覆） */
  label: string;
  /** 來源類型 */
  sourceType: DataSourceType | "public_reference";
  /** 來源網址；若為現場或紙本無網址則為 null */
  url: string | null;
  /** 查核或取得日期 YYYY-MM-DD；未填時為 null */
  checkedAt: string | null;
  /** 補充說明 */
  note?: string;
}

/** 店家正式核實紀錄（與 VERIFIED_STORES 完全隔離，網路搜尋結果不得寫入為確認狀態） */
export interface StoreVerificationRecord {
  candidateStoreId: string;
  progress: StoreVerificationProgress;
  /** 店家實際招牌名稱（現場／店家確認後才填入，不得由網路搜尋代填） */
  actualSignageName: string | null;
  /** 店家確認的地址（現場／店家確認後才填入，不得由網路搜尋代填） */
  confirmedAddress: string | null;
  /** 店家是否仍正常營業；未直接確認前必須為 "unknown" */
  isCurrentlyOperating: boolean | "unknown";
  /** 公開電話；未確認時為 null（Phase 4D1） */
  phone?: string | null;
  /** 營業時間；未確認時為 null（Phase 4D1） */
  businessHours?: string | null;
  /** 電話與營業時間的獨立確認紀錄（各自包含確認日期與複核日期，Phase 4D1） */
  contactVerification?: {
    phone: ContactFieldVerification;
    businessHours: ContactFieldVerification;
  };
  /** 店家確認日期 YYYY-MM-DD；未確認時為 null */
  confirmedAt: string | null;
  /** 確認方式（如現場詢問、電話、紙本成分表、官方公告或官方訊息）；未確認時為 null */
  verificationMethod: VerificationMethod | null;
  /** 確認人員或來源描述；未確認時為 null */
  verifiedByOrSourceNote: string | null;
  /** 負責紀錄或確認的人員；未確認時為 null（Phase 4D1） */
  verifiedBy?: string | null;
  /** 可追溯的資料來源清單（Phase 4D1） */
  sourceReferences?: VerificationSourceReference[];
  /** 店家是否同意提供菜單資訊；未確認時為 "unknown" */
  menuInfoConsent: boolean | "unknown";
  /** 尚未確認的欄位清單 */
  unconfirmedFields: string[];
  /** 待複核日期 YYYY-MM-DD；未確認前為 null */
  nextReviewDate: string | null;
  /** 後續餐點資料核實表（初始為空陣列，不得新增虛構餐點） */
  mealChecklists: MealVerificationChecklistItem[];
}

/** 獨立成分確認資料（湯底、醬料、調味料分別管理） */
export interface IngredientVerification {
  /** 湯底資訊；確定無湯底時請明確填寫「無湯底」，未知則填 null */
  brothInfo: string | null;
  /** 醬料／滷汁資訊；確定無醬料時請明確填寫「無醬料」，未知則填 null */
  sauceInfo: string | null;
  /** 調味料／油脂／高湯粉資訊；確定無額外調味時請明確填寫說明，未知則填 null */
  seasoningInfo: string | null;
  /** 是否已完成完整配方確認（仍須通過 resolveTrustLevel 欄位檢查） */
  fullIngredientsConfirmed: boolean;
  /** 豬、牛、羊三種肉類各自獨立的確認狀態 */
  meatConfirmation: {
    pork: MeatConfirmationStatus;
    beef: MeatConfirmationStatus;
    lamb: MeatConfirmationStatus;
  };
  /** 店家確認日期，ISO 格式 YYYY-MM-DD；未確認時為 null */
  confirmedAt: string | null;
  /** 確認方式；未確認時為 null */
  verificationMethod: VerificationMethod | null;
  /** 確認依據說明（例如詢問對象或公告來源）；未確認時為 null */
  verificationBasis: string | null;
}

/** 正式／草稿餐點資料 */
export interface MenuMealRecord {
  id: string;
  /** 對應 StoreRecord.id，不得為孤兒 storeId */
  storeId: string;
  name: string;
  /** 價格（元）；未知或未明確標示免費的 0 必須視為 null */
  price: number | null;
  /** 僅在明確標示「免費」或「$0」且有依據時為 true */
  isExplicitlyFree?: boolean;
  components?: MealComponent[];
  /** 菜單可見配料 */
  visibleIngredients: string[];
  hasPork: TriStateBoolean;
  hasBeef: TriStateBoolean;
  hasLamb: TriStateBoolean;
  hasSpicy: TriStateBoolean;
  starchType: StarchType;
  isVegetarian: TriStateBoolean;
  /** 有可靠來源依據時才填入的預估分鐘數；無可靠來源必須為 null */
  estimatedMinutes: number | null;
  /** 等待時間的可靠來源說明；沒有可靠來源必須為 null */
  estimatedMinutesSource: string | null;
  source: CatalogDataSource;
  verification: IngredientVerification;
  /** 最後更新日期，ISO 格式 YYYY-MM-DD */
  lastUpdatedAt: string;
}

/** 正式資料完整性稽核結果 */
export interface CatalogAuditReport {
  orphanStoreIds: string[];
  mockMealIds: string[];
  aiCandidateMealIds: string[];
  draftMealIds: string[];
  expiredOrInvalidMealIds: string[];
  zeroPriceWithoutFreeIds: string[];
}
