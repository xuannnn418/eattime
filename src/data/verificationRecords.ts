import type {
  MealVerificationChecklistItem,
  StoreVerificationRecord,
} from "../menuCatalogTypes.ts";

/**
 * 店家核實紀錄的升級門檻檢查。
 * 只有店家直接確認、依據完整且未過期的資料才算通過；網路搜尋結果不算。
 */

export interface PromotionCheckResult {
  allowed: boolean;
  blockingReasons: string[];
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DEFAULT_CONTACT_VALIDITY_DAYS = 90;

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

function isOlderThanDays(
  dateIso: string | null | undefined,
  todayIso: string,
  maxDays: number,
): boolean {
  const dateMs = parseIsoUtcMs(dateIso);
  const todayMs = parseIsoUtcMs(todayIso);
  if (dateMs === null || todayMs === null) return false;
  return (todayMs - dateMs) / 86_400_000 > maxDays;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * 檢查店家核實紀錄是否具備升級進入 VERIFIED_STORES 的完整條件。
 * 不會自動升級，僅回傳是否允許與所有阻擋原因。
 */
export function canPromoteStoreVerification(
  record: StoreVerificationRecord,
  todayIso: string,
): PromotionCheckResult {
  const blockingReasons: string[] = [];

  if (record.progress !== "confirmed") {
    blockingReasons.push("尚未取得店家直接確認（progress 非 confirmed）");
  }
  if (!isNonEmptyString(record.actualSignageName)) {
    blockingReasons.push("尚未確認店家實際招牌名稱");
  }
  if (!isNonEmptyString(record.confirmedAddress)) {
    blockingReasons.push("尚未由店家確認實際地址");
  }
  if (record.isCurrentlyOperating !== true) {
    blockingReasons.push("尚未確認店家目前仍正常營業");
  }
  if (!isValidIsoDate(record.confirmedAt)) {
    blockingReasons.push("缺少有效的店家確認日期");
  } else if (isValidIsoDate(todayIso) && record.confirmedAt > todayIso) {
    blockingReasons.push("店家確認日期不得為未來日期");
  }
  if (!isNonEmptyString(record.verificationMethod)) {
    blockingReasons.push("缺少有效的確認方式");
  }
  if (!isNonEmptyString(record.verifiedByOrSourceNote)) {
    blockingReasons.push("缺少確認人員或直接來源描述");
  }
  if (record.menuInfoConsent !== true) {
    blockingReasons.push("尚未確認店家同意提供菜單資訊");
  }
  if (record.unconfirmedFields.length > 0) {
    blockingReasons.push(`仍有未確認欄位：${record.unconfirmedFields.join("、")}`);
  }
  if (!isValidIsoDate(record.nextReviewDate)) {
    blockingReasons.push("缺少有效的待複核日期");
  } else {
    if (isValidIsoDate(record.confirmedAt) && record.nextReviewDate < record.confirmedAt) {
      blockingReasons.push("待複核日期不得早於確認日期");
    }
    if (isValidIsoDate(todayIso) && record.nextReviewDate < todayIso) {
      blockingReasons.push("核實資料已超過待複核日期（資料過期）");
    }
  }

  const hasSourceRefs =
    Array.isArray(record.sourceReferences) &&
    record.sourceReferences.length > 0 &&
    record.sourceReferences.every((ref) => isNonEmptyString(ref.label));

  if (!record.contactVerification) {
    blockingReasons.push(
      "缺少電話與營業時間的獨立確認紀錄（contactVerification），視同未知不可升級",
    );
  } else {
    const checks: Array<{
      label: string;
      entry: typeof record.contactVerification.phone | undefined;
    }> = [
      { label: "電話", entry: record.contactVerification.phone },
      { label: "營業時間", entry: record.contactVerification.businessHours },
    ];

    for (const { label, entry } of checks) {
      if (!entry) {
        blockingReasons.push(`缺少${label}的獨立確認紀錄（視同未知不可升級）`);
        continue;
      }

      if (isValidIsoDate(entry.nextReviewDate)) {
        if (isValidIsoDate(entry.confirmedAt) && entry.nextReviewDate < entry.confirmedAt) {
          blockingReasons.push(`${label}待複核日期不得早於確認日期`);
        }
        if (isValidIsoDate(todayIso) && entry.nextReviewDate < todayIso) {
          blockingReasons.push(`${label}確認資料已超過待複核日期（資料過期）`);
        }
      } else if (isOlderThanDays(entry.confirmedAt, todayIso, DEFAULT_CONTACT_VALIDITY_DAYS)) {
        blockingReasons.push(`${label}確認資料已超過預設有效期（${DEFAULT_CONTACT_VALIDITY_DAYS} 天）`);
      }

      if (entry.status !== "confirmed") {
        blockingReasons.push(`${label}尚未完成獨立確認（目前狀態：${entry.status}）`);
      } else {
        if (!isValidIsoDate(entry.confirmedAt)) {
          blockingReasons.push(`缺少有效的${label}確認日期`);
        } else if (isValidIsoDate(todayIso) && entry.confirmedAt > todayIso) {
          blockingReasons.push(`${label}確認日期不得為未來日期`);
        }
        if (!isNonEmptyString(entry.method)) {
          blockingReasons.push(`缺少有效的${label}確認方式`);
        }
        if (!isNonEmptyString(entry.basis)) {
          blockingReasons.push(`缺少${label}確認依據`);
        }
        if (!hasSourceRefs) {
          blockingReasons.push(`${label}確認缺少可追溯的資料來源（sourceReferences）`);
        }
      }
    }
  }

  return {
    allowed: blockingReasons.length === 0,
    blockingReasons,
  };
}

/**
 * 檢查單一餐點核實表項目是否具備升級進入 VERIFIED_MEALS 的完整條件。
 */
export function canPromoteMealChecklist(
  item: MealVerificationChecklistItem,
  storeRecord: StoreVerificationRecord,
  todayIso: string,
): PromotionCheckResult {
  const blockingReasons: string[] = [];

  const storeCheck = canPromoteStoreVerification(storeRecord, todayIso);
  if (!storeCheck.allowed) {
    blockingReasons.push("所屬店家尚未通過正式確認門檻");
  }

  if (!isNonEmptyString(item.name)) {
    blockingReasons.push("缺少餐點名稱");
  }
  if (typeof item.price !== "number" || !Number.isFinite(item.price) || item.price < 0) {
    blockingReasons.push("售價未知或無效（必須為確定數值）");
  } else if (item.price === 0 && item.isExplicitlyFree !== true) {
    blockingReasons.push("售價為 0 但未明確標示免費，不可當成免費");
  }

  if (item.fullIngredientsConfirmed !== true) {
    blockingReasons.push("尚未完成完整成分確認");
  }
  if (!isNonEmptyString(item.brothInfo)) {
    blockingReasons.push("缺少湯底確認資訊");
  }
  if (!isNonEmptyString(item.sauceInfo)) {
    blockingReasons.push("缺少醬料確認資訊");
  }
  if (!isNonEmptyString(item.seasoningInfo)) {
    blockingReasons.push("缺少調味料確認資訊");
  }
  if (!isNonEmptyString(item.verificationBasis)) {
    blockingReasons.push("缺少餐點成分確認依據");
  }
  if (!isValidIsoDate(item.confirmedAt)) {
    blockingReasons.push("缺少有效的餐點確認日期");
  } else if (isValidIsoDate(todayIso) && item.confirmedAt > todayIso) {
    blockingReasons.push("餐點確認日期不得為未來日期");
  }

  return {
    allowed: blockingReasons.length === 0,
    blockingReasons,
  };
}
