import type {
  MealVerificationChecklistItem,
  StoreVerificationProgress,
  StoreVerificationRecord,
} from "../menuCatalogTypes.ts";
import {
  canPromoteMealChecklist,
  canPromoteStoreVerification,
} from "./verificationRecords.ts";

/**
 * 店家與餐點核實資料管理及稽核流程（Phase 3C3）。
 *
 * 【安全原則】
 * 1. 本檔僅提供純函式：建立空白範本、紀錄價格異動、產生稽核報告。
 * 2. 所有建立範本的預設值皆為 null / "unknown" / false，絕不自動填假資料、不預設營業或免費、不推測成分或時間。
 * 3. 本檔完全不匯入、也不會寫入 VERIFIED_STORES 或 VERIFIED_MEALS。
 */

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DEFAULT_REVIEW_MAX_DAYS = 90;

export const DEFAULT_UNCONFIRMED_STORE_FIELDS: readonly string[] = [
  "actualSignageName",
  "confirmedAddress",
  "isCurrentlyOperating",
  "confirmedAt",
  "verificationMethod",
  "verifiedByOrSourceNote",
  "menuInfoConsent",
  "phone",
  "businessHours",
  "mealChecklists",
];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseIsoUtcMs(value: unknown): number | null {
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

/** 建立尚未聯絡店家的安全空白核實紀錄（絕不預填推測資訊） */
export function createEmptyStoreVerificationRecord(
  candidateStoreId: string,
): StoreVerificationRecord {
  return {
    candidateStoreId,
    progress: "pending_contact",
    actualSignageName: null,
    confirmedAddress: null,
    isCurrentlyOperating: "unknown",
    phone: null,
    businessHours: null,
    contactVerification: {
      phone: {
        status: "unknown",
        confirmedAt: null,
        nextReviewDate: null,
        method: null,
        basis: null,
      },
      businessHours: {
        status: "unknown",
        confirmedAt: null,
        nextReviewDate: null,
        method: null,
        basis: null,
      },
    },
    confirmedAt: null,
    verificationMethod: null,
    verifiedByOrSourceNote: null,
    verifiedBy: null,
    sourceReferences: [],
    menuInfoConsent: "unknown",
    unconfirmedFields: [...DEFAULT_UNCONFIRMED_STORE_FIELDS],
    nextReviewDate: null,
    mealChecklists: [],
  };
}

/** 建立安全的空白餐點核實表項目（不預設價格、免費、成分或等待時間） */
export function createEmptyMealChecklist(name: string): MealVerificationChecklistItem {
  return {
    name,
    price: null,
    isExplicitlyFree: "unknown",
    visibleIngredients: [],
    hasPork: "unknown",
    hasBeef: "unknown",
    hasLamb: "unknown",
    brothInfo: null,
    sauceInfo: null,
    seasoningInfo: null,
    fullIngredientsConfirmed: false,
    verificationBasis: null,
    confirmedAt: null,
    priceConfirmedAt: null,
    ingredientsConfirmedAt: null,
    meatVerification: {
      pork: { status: "unknown", method: null, basis: null, confirmedAt: null },
      beef: { status: "unknown", method: null, basis: null, confirmedAt: null },
      lamb: { status: "unknown", method: null, basis: null, confirmedAt: null },
    },
    hiddenComponentVerification: {
      broth: { method: null, basis: null, confirmedAt: null },
      sauce: { method: null, basis: null, confirmedAt: null },
      seasoning: { method: null, basis: null, confirmedAt: null },
    },
    priceHistory: [],
  };
}

/**
 * 記錄餐點價格調整，並保留完整 priceHistory。
 * - 若 nextPrice 為 0 且 isExplicitlyFree !== true，會強制儲存為 null，避免誤判為免費。
 * - 只更新 priceConfirmedAt，不自動覆寫 ingredientsConfirmedAt。
 */
export function recordMealPriceUpdate(
  item: MealVerificationChecklistItem,
  nextPrice: number | null,
  isExplicitlyFree: boolean | "unknown",
  changedAt: string,
  basis: string,
): MealVerificationChecklistItem {
  const sanitizedNextPrice =
    typeof nextPrice === "number" && Number.isFinite(nextPrice) && nextPrice >= 0
      ? nextPrice === 0 && isExplicitlyFree !== true
        ? null
        : nextPrice
      : null;

  const existingHistory = item.priceHistory ?? [];
  return {
    ...item,
    price: sanitizedNextPrice,
    isExplicitlyFree,
    priceConfirmedAt: changedAt,
    priceHistory: [
      ...existingHistory,
      {
        previousPrice: item.price,
        nextPrice: sanitizedNextPrice,
        changedAt,
        basis,
      },
    ],
  };
}

export interface MealChecklistAuditReport {
  name: string;
  missingFields: string[];
  missingBasis: string[];
  dateMismatch: boolean;
  dateMismatchDetail: string | null;
  isExpired: boolean;
  promotionAllowed: boolean;
  blockingReasons: string[];
}

export interface ContactFieldAuditReport {
  field: "phone" | "businessHours";
  valuePresent: boolean;
  isConfirmed: boolean;
  isExpired: boolean;
  missingBasis: string[];
  warnings: string[];
}

export interface StoreVerificationAuditReport {
  candidateStoreId: string;
  progress: StoreVerificationProgress;
  isStoreExpired: boolean;
  isStorePausedOrInactive: boolean;
  missingStoreFields: string[];
  missingVerificationBasis: string[];
  contactAudits: {
    phone: ContactFieldAuditReport;
    businessHours: ContactFieldAuditReport;
  };
  contactWarnings: string[];
  mealAudits: MealChecklistAuditReport[];
  promotionAllowed: boolean;
  blockingReasons: string[];
}

function isOlderThanDays(dateIso: string | null | undefined, todayIso: string, maxDays: number): boolean {
  const dateMs = parseIsoUtcMs(dateIso);
  const todayMs = parseIsoUtcMs(todayIso);
  if (dateMs === null || todayMs === null) return false;
  return (todayMs - dateMs) / 86_400_000 > maxDays;
}

function auditSingleMeal(
  item: MealVerificationChecklistItem,
  storeRecord: StoreVerificationRecord,
  todayIso: string,
): MealChecklistAuditReport {
  const missingFields: string[] = [];
  const missingBasis: string[] = [];

  if (!isNonEmptyString(item.name)) missingFields.push("name");
  if (typeof item.price !== "number" || !Number.isFinite(item.price) || item.price < 0) {
    missingFields.push("price");
  } else if (item.price === 0 && item.isExplicitlyFree !== true) {
    missingFields.push("isExplicitlyFree");
  }

  if (item.hasPork === "unknown") missingFields.push("hasPork");
  if (item.hasBeef === "unknown") missingFields.push("hasBeef");
  if (item.hasLamb === "unknown") missingFields.push("hasLamb");
  if (!isNonEmptyString(item.brothInfo)) missingFields.push("brothInfo");
  if (!isNonEmptyString(item.sauceInfo)) missingFields.push("sauceInfo");
  if (!isNonEmptyString(item.seasoningInfo)) missingFields.push("seasoningInfo");
  if (item.fullIngredientsConfirmed !== true) missingFields.push("fullIngredientsConfirmed");
  if (!isNonEmptyString(item.confirmedAt)) missingFields.push("confirmedAt");

  if (!isNonEmptyString(item.verificationBasis)) {
    missingBasis.push("verificationBasis");
  }

  if (item.meatVerification) {
    for (const meatKey of ["pork", "beef", "lamb"] as const) {
      const m = item.meatVerification[meatKey];
      if (m.status !== "confirmed" || !isNonEmptyString(m.method) || !isNonEmptyString(m.basis)) {
        missingBasis.push(`meatVerification.${meatKey}`);
      }
    }
  } else {
    missingBasis.push("meatVerification");
  }

  if (item.hiddenComponentVerification) {
    for (const partKey of ["broth", "sauce", "seasoning"] as const) {
      const p = item.hiddenComponentVerification[partKey];
      if (!isNonEmptyString(p.method) || !isNonEmptyString(p.basis)) {
        missingBasis.push(`hiddenComponentVerification.${partKey}`);
      }
    }
  } else {
    missingBasis.push("hiddenComponentVerification");
  }

  // 檢查價格確認日期與成分確認日期是否一致
  const priceDate = isNonEmptyString(item.priceConfirmedAt) ? item.priceConfirmedAt.trim() : null;
  const ingDate = isNonEmptyString(item.ingredientsConfirmedAt)
    ? item.ingredientsConfirmedAt.trim()
    : null;
  let dateMismatch = false;
  let dateMismatchDetail: string | null = null;
  if (priceDate !== null && ingDate !== null && priceDate !== ingDate) {
    dateMismatch = true;
    dateMismatchDetail = `價格確認日期（${priceDate}）與成分確認日期（${ingDate}）不一致`;
  } else if ((priceDate !== null) !== (ingDate !== null)) {
    dateMismatch = true;
    dateMismatchDetail = `價格確認日期（${priceDate ?? "未填"}）與成分確認日期（${ingDate ?? "未填"}）僅填寫其中一項`;
  }

  const isExpired =
    isOlderThanDays(item.confirmedAt, todayIso, DEFAULT_REVIEW_MAX_DAYS) ||
    isOlderThanDays(priceDate, todayIso, DEFAULT_REVIEW_MAX_DAYS) ||
    isOlderThanDays(ingDate, todayIso, DEFAULT_REVIEW_MAX_DAYS);

  const gate = canPromoteMealChecklist(item, storeRecord, todayIso);
  const blockingReasons = [...gate.blockingReasons];
  if (isExpired && !blockingReasons.some((r) => r.includes("過期"))) {
    blockingReasons.push("餐點確認日期已超過預設有效期（90 天）");
  }

  return {
    name: item.name,
    missingFields,
    missingBasis,
    dateMismatch,
    dateMismatchDetail,
    isExpired,
    promotionAllowed: gate.allowed && !isExpired,
    blockingReasons,
  };
}

function auditContactField(
  field: "phone" | "businessHours",
  label: string,
  rawValue: string | null | undefined,
  entry:
    | {
        status: "confirmed" | "unconfirmed" | "unknown";
        confirmedAt: string | null;
        nextReviewDate: string | null;
        method: string | null;
        basis: string | null;
      }
    | undefined,
  hasSourceRefs: boolean,
  todayIso: string,
): ContactFieldAuditReport {
  const valuePresent = isNonEmptyString(rawValue);
  const missingBasis: string[] = [];
  const warnings: string[] = [];

  if (!entry) {
    missingBasis.push(`contactVerification.${field}`);
    warnings.push(`${label}尚未建立獨立確認紀錄（不得由地址確認結果推論）`);
    return {
      field,
      valuePresent,
      isConfirmed: false,
      isExpired: false,
      missingBasis,
      warnings,
    };
  }

  const todayMs = parseIsoUtcMs(todayIso);
  const confirmedMs = parseIsoUtcMs(entry.confirmedAt);
  const reviewMs = parseIsoUtcMs(entry.nextReviewDate);
  const isFutureDate = confirmedMs !== null && todayMs !== null && confirmedMs > todayMs;
  const isExpired =
    (reviewMs !== null && todayMs !== null && reviewMs < todayMs) ||
    (reviewMs === null && isOlderThanDays(entry.confirmedAt, todayIso, DEFAULT_REVIEW_MAX_DAYS));

  if (entry.status === "confirmed") {
    if (confirmedMs === null) {
      missingBasis.push(`contactVerification.${field}.confirmedAt`);
    } else if (isFutureDate) {
      warnings.push(`${label}確認日期不得為未來日期`);
    }
    if (!isNonEmptyString(entry.method)) {
      missingBasis.push(`contactVerification.${field}.method`);
    }
    if (!isNonEmptyString(entry.basis)) {
      missingBasis.push(`contactVerification.${field}.basis`);
    }
    if (!hasSourceRefs) {
      missingBasis.push("store.sourceReferences");
    }
    if (missingBasis.length > 0 || isFutureDate) {
      warnings.push(`${label}標記為已確認，但缺少有效確認日期或來源依據，不得視為已確認`);
    }
  } else {
    if (!isNonEmptyString(entry.method)) {
      missingBasis.push(`contactVerification.${field}.method`);
    }
    if (!isNonEmptyString(entry.basis)) {
      missingBasis.push(`contactVerification.${field}.basis`);
    }
    if (valuePresent) {
      warnings.push(`${label}已有文字內容但尚未完成獨立確認，不得視為已確認`);
    }
  }

  if (isExpired) {
    warnings.push(`${label}確認資料已過期，必須重新向店家核實`);
  }

  const isConfirmed =
    entry.status === "confirmed" &&
    confirmedMs !== null &&
    !isFutureDate &&
    isNonEmptyString(entry.method) &&
    isNonEmptyString(entry.basis) &&
    hasSourceRefs &&
    !isExpired;

  return {
    field,
    valuePresent,
    isConfirmed,
    isExpired,
    missingBasis,
    warnings,
  };
}

/**
 * 產生單一店家核實紀錄的完整稽核報告。
 * 涵蓋：未確認店家欄位、電話與營業時間獨立確認與過期狀態、確認人員與來源依據、
 * 未確認餐點欄位、價格與成分確認日期不一致，以及所有阻止升級的條件。
 */
export function auditStoreVerificationRecord(
  record: StoreVerificationRecord,
  todayIso: string,
): StoreVerificationAuditReport {
  const missingStoreFields: string[] = [];
  const missingVerificationBasis: string[] = [];

  if (!isNonEmptyString(record.actualSignageName)) missingStoreFields.push("actualSignageName");
  if (!isNonEmptyString(record.confirmedAddress)) missingStoreFields.push("confirmedAddress");
  if (record.isCurrentlyOperating !== true) missingStoreFields.push("isCurrentlyOperating");
  if (!isNonEmptyString(record.confirmedAt)) missingStoreFields.push("confirmedAt");
  if (!isNonEmptyString(record.verifiedBy)) missingStoreFields.push("verifiedBy");
  if (record.menuInfoConsent !== true) missingStoreFields.push("menuInfoConsent");
  if (!isNonEmptyString(record.nextReviewDate)) missingStoreFields.push("nextReviewDate");
  if (record.mealChecklists.length === 0) missingStoreFields.push("mealChecklists");

  for (const field of record.unconfirmedFields) {
    if (!missingStoreFields.includes(field)) {
      missingStoreFields.push(field);
    }
  }

  const hasSourceRefs =
    Array.isArray(record.sourceReferences) &&
    record.sourceReferences.length > 0 &&
    record.sourceReferences.every((ref) => isNonEmptyString(ref.label));

  if (!isNonEmptyString(record.verificationMethod)) {
    missingVerificationBasis.push("store.verificationMethod");
  }
  if (!isNonEmptyString(record.verifiedByOrSourceNote)) {
    missingVerificationBasis.push("store.verifiedByOrSourceNote");
  }
  if (!hasSourceRefs) {
    missingVerificationBasis.push("store.sourceReferences");
  }

  const phoneAudit = auditContactField(
    "phone",
    "電話",
    record.phone,
    record.contactVerification?.phone,
    hasSourceRefs,
    todayIso,
  );
  const businessHoursAudit = auditContactField(
    "businessHours",
    "營業時間",
    record.businessHours,
    record.contactVerification?.businessHours,
    hasSourceRefs,
    todayIso,
  );

  for (const contactAudit of [phoneAudit, businessHoursAudit]) {
    if (!contactAudit.isConfirmed && !missingStoreFields.includes(contactAudit.field)) {
      missingStoreFields.push(contactAudit.field);
    }
    for (const basisItem of contactAudit.missingBasis) {
      if (!missingVerificationBasis.includes(basisItem)) {
        missingVerificationBasis.push(basisItem);
      }
    }
  }

  const contactWarnings = [...phoneAudit.warnings, ...businessHoursAudit.warnings];

  const todayMs = parseIsoUtcMs(todayIso);
  const reviewMs = parseIsoUtcMs(record.nextReviewDate);
  const isStoreExpired =
    (reviewMs !== null && todayMs !== null && reviewMs < todayMs) ||
    (reviewMs === null && isOlderThanDays(record.confirmedAt, todayIso, DEFAULT_REVIEW_MAX_DAYS));

  const isStorePausedOrInactive =
    record.progress === "paused" ||
    record.progress === "rejected" ||
    record.isCurrentlyOperating === false;

  const storeGate = canPromoteStoreVerification(record, todayIso);
  const blockingReasons = [...storeGate.blockingReasons];
  if (phoneAudit.isExpired && !blockingReasons.some((r) => r.includes("電話") && r.includes("過期"))) {
    blockingReasons.push("電話確認資料已過期");
  }
  if (
    businessHoursAudit.isExpired &&
    !blockingReasons.some((r) => r.includes("營業時間") && r.includes("過期"))
  ) {
    blockingReasons.push("營業時間確認資料已過期");
  }

  const mealAudits = record.mealChecklists.map((m) => auditSingleMeal(m, record, todayIso));

  return {
    candidateStoreId: record.candidateStoreId,
    progress: record.progress,
    isStoreExpired,
    isStorePausedOrInactive,
    missingStoreFields,
    missingVerificationBasis,
    contactAudits: {
      phone: phoneAudit,
      businessHours: businessHoursAudit,
    },
    contactWarnings,
    mealAudits,
    promotionAllowed:
      storeGate.allowed &&
      !isStoreExpired &&
      !isStorePausedOrInactive &&
      !phoneAudit.isExpired &&
      !businessHoursAudit.isExpired,
    blockingReasons,
  };
}
