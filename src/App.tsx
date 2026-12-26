/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ChangeEvent, ClipboardEvent, FormEvent, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  ImagePlus,
  Info,
  Loader2,
  MessageSquareQuote,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  evaluateLunchRecommendation,
  type EvaluatedMeal,
  type IngredientStatusDetail,
  type LunchRecommendation,
  type RecommendationEvaluation,
  type RecommendationStatus,
  type MatchedMeal,
  type RejectedMeal,
} from "./lunchRuleEngine";
import type { StoreQuestion } from "./storeQuestions";
import { DEMO_MEAL_CATALOG } from "./demo/demoCatalogLoader";

interface ResultExtras {
  matchCount: number;
  rejectedMeals: RejectedMeal[];
  matchedMeals: MatchedMeal[];
  matchReasons: string[];
  notices: string[];
  understoodConditions: string[];
  storeQuestions: StoreQuestion[];
}

const EMPTY_EXTRAS: ResultExtras = {
  matchCount: 0,
  rejectedMeals: [],
  matchedMeals: [],
  matchReasons: [],
  notices: [],
  understoodConditions: [],
  storeQuestions: [],
};

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const fallbackArea = document.createElement("textarea");
    fallbackArea.value = text;
    fallbackArea.style.position = "fixed";
    fallbackArea.style.opacity = "0";
    document.body.appendChild(fallbackArea);
    fallbackArea.select();
    document.execCommand("copy");
    document.body.removeChild(fallbackArea);
  }
}

function StoreQuestionCard({ questions }: { questions: StoreQuestion[] }) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  if (questions.length === 0) return null;
  return (
    <article className="bg-white rounded-2xl border border-teal-700/30 p-5 sm:p-6 space-y-3">
      <h3 className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-slate-900">
        <MessageSquareQuote className="h-5 w-5 text-teal-800 shrink-0" aria-hidden="true" />
        <span>幫我問店家</span>
      </h3>
      <p className="text-sm text-slate-600">這些餐點還差一點資訊。照著問，得到答案再點。</p>
      <ul className="space-y-3">
        {questions.map((item, idx) => (
          <li key={`${item.mealName}-${idx}`} className="rounded-xl bg-slate-50 p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-slate-900 min-w-0 break-words">{item.mealName}</p>
              <button
                type="button"
                aria-label={`複製要問${item.mealName}的話`}
                onClick={async () => {
                  await copyText(item.question);
                  setCopiedIndex(idx);
                  window.setTimeout(() => setCopiedIndex(null), 2000);
                }}
                className="min-h-[44px] px-3 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                {copiedIndex === idx ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {copiedIndex === idx ? "已複製" : "複製"}
              </button>
            </div>
            <p className="text-base leading-relaxed text-slate-800 break-words">{item.question}</p>
          </li>
        ))}
      </ul>
    </article>
  );
}

const EXAMPLE_QUERIES = [
  "不吃豬肉，100元內，25分鐘",
  "對花生過敏",
  "吃素，想吃麵",
  "吃素但想吃雞腿飯",
];

function formatMealFacts(meal: MatchedMeal): string {
  return [
    meal.totalPrice !== null ? `${meal.totalPrice} 元` : "價格未知",
    meal.estimatedMinutes !== null ? `約 ${meal.estimatedMinutes} 分鐘` : "等待時間未知",
    meal.storeCategory.replace(/^【DEMO 模擬】/, ""),
  ]
    .filter(Boolean)
    .join("・");
}

function MealGroupList({
  title,
  tone,
  meals,
}: {
  title: string;
  tone: string;
  meals: Array<{ name: string; reasons: string[] }>;
}) {
  if (meals.length === 0) return null;
  return (
    <details className="group rounded-xl border border-slate-200">
      <summary className="min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-xl">
        <span className={tone}>
          {title}（{meals.length} 項）
        </span>
        <span className="text-xs text-slate-500 shrink-0 group-open:hidden">展開</span>
        <span className="text-xs text-slate-500 shrink-0 hidden group-open:inline">收合</span>
      </summary>
      <ul className="px-4 pb-3 divide-y divide-slate-100 max-h-80 overflow-y-auto">
        {meals.map((meal, idx) => (
          <li key={`${meal.name}-${idx}`} className="py-2 text-sm break-words">
            <p className="font-medium text-slate-900">{meal.name}</p>
            <p className="text-slate-600">{meal.reasons.join("；")}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

interface UploadedImage {
  previewUrl: string;
  mimeType: string;
  base64: string;
  name: string;
}

const IMAGE_EXTENSION_PATTERN = /\.(jpe?g|jfif|png|webp|gif|bmp|heic|heif)$/i;

function normalizeImageMime(rawMime: string, fileName: string): string {
  const lower = rawMime.trim().toLowerCase();
  if (lower === "image/jpg" || lower === "image/pjpeg" || lower === "image/jfif") {
    return "image/jpeg";
  }
  if (lower.startsWith("image/")) {
    return lower;
  }
  if (/\.png$/i.test(fileName)) return "image/png";
  if (/\.webp$/i.test(fileName)) return "image/webp";
  if (/\.(jpe?g|jfif)$/i.test(fileName)) return "image/jpeg";
  return "image/jpeg";
}

function isSupportedImageFile(file: File): boolean {
  return file.type.startsWith("image/") || IMAGE_EXTENSION_PATTERN.test(file.name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("讀取圖片失敗"));
      }
    };
    reader.onerror = () => reject(new Error("讀取圖片失敗"));
    reader.readAsDataURL(file);
  });
}

async function prepareImagePayload(file: File): Promise<UploadedImage> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const commaIdx = rawDataUrl.indexOf(",");
  const normalizedMime = normalizeImageMime(file.type, file.name);
  const fallbackBase64 = commaIdx >= 0 ? rawDataUrl.slice(commaIdx + 1) : rawDataUrl;

  try {
    const img = new Image();
    const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("無法載入圖片"));
      img.src = rawDataUrl;
    });

    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(loaded.width, loaded.height));
    const width = Math.max(1, Math.round(loaded.width * scale));
    const height = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        previewUrl: rawDataUrl,
        mimeType: normalizedMime,
        base64: fallbackBase64,
        name: file.name || "已貼上圖片",
      };
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(loaded, 0, 0, width, height);
    const jpegUrl = canvas.toDataURL("image/jpeg", 0.85);
    const jpegBase64 = jpegUrl.slice(jpegUrl.indexOf(",") + 1);

    return {
      previewUrl: jpegUrl,
      mimeType: "image/jpeg",
      base64: jpegBase64,
      name: file.name || "已貼上圖片",
    };
  } catch {
    return {
      previewUrl: rawDataUrl,
      mimeType: normalizedMime,
      base64: fallbackBase64,
      name: file.name || "已貼上圖片",
    };
  }
}

export default function App() {
  const [query, setQuery] = useState("");
  const [selectedImage, setSelectedImage] = useState<UploadedImage | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<LunchRecommendation | null>(null);
  const [resultStatus, setResultStatus] = useState<RecommendationStatus | null>(null);
  const [resultReasons, setResultReasons] = useState<string[]>([]);
  const [ingredientDetails, setIngredientDetails] = useState<IngredientStatusDetail[]>([]);
  const [unconfirmedCandidates, setUnconfirmedCandidates] = useState<EvaluatedMeal[]>([]);
  const [extras, setExtras] = useState<ResultExtras>(EMPTY_EXTRAS);
  const [lastResultFromImage, setLastResultFromImage] = useState(false);
  const [copied, setCopied] = useState(false);

  const aboutRef = useRef<HTMLDialogElement | null>(null);
  const resultSectionRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const imageAbortControllerRef = useRef<AbortController | null>(null);
  const imageRequestIdRef = useRef<number>(0);

  function cancelPendingImageRequest() {
    imageRequestIdRef.current += 1;
    if (imageAbortControllerRef.current) {
      imageAbortControllerRef.current.abort();
      imageAbortControllerRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      cancelPendingImageRequest();
    };
  }, []);

  async function processImageFile(file: File | null) {
    if (!file) return;
    if (!isSupportedImageFile(file)) {
      console.error("[午刻 EatTime] 不支援的檔案格式:", {
        name: file.name,
        type: file.type,
        size: file.size,
      });
      setError("不支援的圖片格式，請選擇 JPG、PNG 或 WebP 圖片。");
      return;
    }

    try {
      const prepared = await prepareImagePayload(file);
      setSelectedImage(prepared);
      setError(null);
    } catch (err) {
      console.error("[午刻 EatTime] 圖片讀取或處理失敗:", err);
      setError("圖片讀取失敗，請重新選擇或貼上圖片。");
    }
  }

  useEffect(() => {
    function handleWindowPaste(event: globalThis.ClipboardEvent) {
      const items = event.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            void processImageFile(file);
          }
          break;
        }
      }
    }

    window.addEventListener("paste", handleWindowPaste);
    return () => window.removeEventListener("paste", handleWindowPaste);
  }, []);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    void processImageFile(file);
  }

  function handleAreaPaste(event: ClipboardEvent<HTMLElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;

    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          event.stopPropagation();
          void processImageFile(file);
        }
        break;
      }
    }
  }

  function handleRemoveImage() {
    // 辨識到一半移除圖片時，舊請求不得再回來覆蓋畫面
    if (imageAbortControllerRef.current) {
      cancelPendingImageRequest();
      setIsLoading(false);
    }
    setSelectedImage(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function clearRecommendationState() {
    setRecommendation(null);
    setResultStatus(null);
    setResultReasons([]);
    setIngredientDetails([]);
    setUnconfirmedCandidates([]);
    setExtras(EMPTY_EXTRAS);
    setLastResultFromImage(false);
    setCopied(false);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void runSearch(query);
  }

  async function runSearch(text: string) {
    const trimmed = text.trim();

    if (!trimmed && !selectedImage) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      cancelPendingImageRequest();
      setIsLoading(false);
      clearRecommendationState();
      setError("請先輸入你的空堂時間、預算與想吃的口味");
      textareaRef.current?.focus();
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    cancelPendingImageRequest();

    setIsLoading(true);
    setError(null);
    clearRecommendationState();

    function applyEvaluationResult(
      status: RecommendationStatus,
      nextRecommendation: LunchRecommendation,
      reasons: string[],
      details: IngredientStatusDetail[] = [],
      nextUnconfirmedCandidates: EvaluatedMeal[] = [],
      fromImage = false,
      nextExtras: ResultExtras = EMPTY_EXTRAS,
    ) {
      setExtras(nextExtras);
      setResultStatus(status);
      setRecommendation(nextRecommendation);
      setResultReasons(reasons);
      setIngredientDetails(details);
      setUnconfirmedCandidates(nextUnconfirmedCandidates);
      setLastResultFromImage(fromImage);

      requestAnimationFrame(() => {
        if (window.innerWidth < 1024 && resultSectionRef.current) {
          resultSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    if (selectedImage) {
      const requestId = imageRequestIdRef.current;
      const abortController = new AbortController();
      imageAbortControllerRef.current = abortController;
      const isStaleRequest = () =>
        imageRequestIdRef.current !== requestId || abortController.signal.aborted;

      try {
        const payload = JSON.stringify({
          query: trimmed,
          image: {
            mimeType: selectedImage.mimeType,
            data: selectedImage.base64,
          },
        });

        let response: Response | null = null;
        let rawBody = "";

        for (let attempt = 0; attempt < 5; attempt++) {
          if (isStaleRequest()) return;

          response = await fetch("/api/lunch-recommendation", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: payload,
            signal: abortController.signal,
          });
          if (isStaleRequest()) return;

          rawBody = await response.text();
          if (isStaleRequest()) return;

          const isServerStartingPage =
            rawBody.includes("<title>Starting Server...</title>") ||
            (rawBody.trimStart().startsWith("<!") &&
              response.headers.get("content-type")?.includes("text/html"));

          if (!isServerStartingPage) {
            break;
          }

          if (attempt < 4) {
            await new Promise<void>((resolve) => {
              const onAbort = () => {
                window.clearTimeout(retryTimeoutId);
                resolve();
              };
              const retryTimeoutId = window.setTimeout(() => {
                abortController.signal.removeEventListener("abort", onAbort);
                resolve();
              }, 1500);
              if (abortController.signal.aborted) {
                window.clearTimeout(retryTimeoutId);
                resolve();
              } else {
                abortController.signal.addEventListener("abort", onAbort, { once: true });
              }
            });
            if (isStaleRequest()) return;
          }
        }

        if (isStaleRequest()) return;
        if (!response) {
          throw new Error("未收到伺服器回應");
        }

        let data: {
          status?: RecommendationStatus;
          recommendation?: LunchRecommendation;
          reasons?: string[];
          ingredientDetails?: IngredientStatusDetail[];
          extractedCount?: number;
          unconfirmedCandidates?: EvaluatedMeal[];
          rejectedMeals?: RejectedMeal[];
          matchedMeals?: MatchedMeal[];
          matchReasons?: string[];
          notices?: string[];
          understoodConditions?: string[];
          storeQuestions?: StoreQuestion[];
          matchCount?: number;
          error?: string;
        } = {};

        try {
          data = JSON.parse(rawBody) as typeof data;
        } catch {
          if (isStaleRequest()) return;
          console.error("[午刻 EatTime] 回傳內容非 JSON 格式:", {
            status: response.status,
            statusText: response.statusText,
            bodyPreview: rawBody.slice(0, 500),
            mimeType: selectedImage.mimeType,
            base64Length: selectedImage.base64.length,
          });
          setRecommendation(null);
          setResultStatus(null);
          setResultReasons([]);
          setIngredientDetails([]);
          setError("伺服器正在啟動中，請稍候再按一次「幫我找午餐」。");
          return;
        }

        if (isStaleRequest()) return;

        const validStatus =
          data.status === "success" ||
          data.status === "no_match" ||
          data.status === "insufficient_data"
            ? data.status
            : null;

        if (!response.ok || !validStatus || !data.recommendation) {
          console.error("[午刻 EatTime] API 呼叫失敗:", {
            httpStatus: response.status,
            resultStatus: data.status,
            error: data.error,
            mimeType: selectedImage.mimeType,
            base64Length: selectedImage.base64.length,
            hasQueryText: Boolean(trimmed),
          });
          setRecommendation(null);
          setResultStatus(null);
          setResultReasons([]);
          setIngredientDetails([]);
          setError(data.error || "目前無法取得午餐推薦，請稍後再試。");
          return;
        }

        applyEvaluationResult(
          validStatus,
          data.recommendation,
          Array.isArray(data.reasons) ? data.reasons : [],
          Array.isArray(data.ingredientDetails) ? data.ingredientDetails : [],
          Array.isArray(data.unconfirmedCandidates) ? data.unconfirmedCandidates : [],
          true,
          {
            matchCount: data.matchCount ?? 0,
            rejectedMeals: data.rejectedMeals ?? [],
            matchedMeals: data.matchedMeals ?? [],
            matchReasons: data.matchReasons ?? [],
            notices: data.notices ?? [],
            understoodConditions: data.understoodConditions ?? [],
            storeQuestions: data.storeQuestions ?? [],
          },
        );
      } catch (err) {
        const isAbortError =
          err instanceof DOMException
            ? err.name === "AbortError"
            : err instanceof Error && err.name === "AbortError";
        if (isStaleRequest() || isAbortError) {
          return;
        }
        console.error("[午刻 EatTime] 請求過程發生例外錯誤:", {
          error: err instanceof Error ? err.message : String(err),
          mimeType: selectedImage.mimeType,
          base64Length: selectedImage.base64.length,
          hasQueryText: Boolean(trimmed),
        });
        clearRecommendationState();
        setError("目前無法取得午餐推薦，請稍後再試。");
      } finally {
        if (imageRequestIdRef.current === requestId) {
          if (imageAbortControllerRef.current === abortController) {
            imageAbortControllerRef.current = null;
          }
          setIsLoading(false);
        }
      }
      return;
    }

    timerRef.current = window.setTimeout(() => {
      const evaluation: RecommendationEvaluation = evaluateLunchRecommendation(trimmed, DEMO_MEAL_CATALOG);
      applyEvaluationResult(
        evaluation.status,
        evaluation.recommendation,
        evaluation.reasons,
        evaluation.ingredientDetails,
        evaluation.unconfirmedCandidates,
        false,
        {
          matchCount: evaluation.matches.length,
          rejectedMeals: evaluation.rejectedMeals ?? [],
          matchedMeals: evaluation.matchedMeals ?? [],
          matchReasons: evaluation.matchReasons ?? [],
          notices: evaluation.notices ?? [],
          understoodConditions: evaluation.understoodConditions ?? [],
          storeQuestions: evaluation.storeQuestions ?? [],
        },
      );
      setIsLoading(false);
      timerRef.current = null;
    }, 1000);
  }

  async function handleCopyScript() {
    if (!recommendation) return;
    await copyText(recommendation.一鍵點餐話術.replace(/^[「『"]|[」』"]$/g, ""));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const hasResultPanel = isLoading || Boolean(recommendation);

  return (
    <div className="min-h-dvh w-full overflow-x-hidden flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
              <Utensils className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate whitespace-nowrap">
              午刻 EatTime
            </h1>
          </div>
          <button
            type="button"
            onClick={() => aboutRef.current?.showModal()}
            className="min-h-[44px] px-3 rounded-lg text-sm font-semibold text-teal-800 hover:bg-teal-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <Info className="h-4 w-4" aria-hidden="true" />
            <span>
              關於<span className="hidden sm:inline">這個作品</span>
            </span>
          </button>
        </div>
      </header>

      <dialog
        ref={aboutRef}
        aria-labelledby="about-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-0 text-slate-800 backdrop:bg-slate-900/50"
      >
        <div className="p-5 sm:p-6 space-y-4 text-[15px] leading-relaxed">
          <h2 id="about-title" className="text-xl font-bold text-slate-900">
            關於午刻 EatTime
          </h2>
          <div>
            <h3 className="font-semibold text-slate-900">解決什麼問題</h3>
            <p>空堂時間短、預算有限，又有忌口或過敏的學生，很難快速判斷哪一道能點。</p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">哪裡不一樣</h3>
            <p>
              不確定的成分，不會說成安全。系統把餐點分成可推薦、待確認和已排除，並替待確認的餐點寫好要問店家的話。
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">AI 負責什麼</h3>
            <p>AI 只讀出菜單圖片上的文字。能不能推薦，由寫好的規則判斷，不由 AI 決定。</p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">資料說明</h3>
            <p>
              展示用的 {DEMO_MEAL_CATALOG.length}{" "}
              道餐點和店家都是虛構的。上傳的菜單會送到 Google Gemini 辨識，本系統不會儲存。有過敏時，請一定要親自向店家確認。
            </p>
          </div>
          <button
            type="button"
            onClick={() => aboutRef.current?.close()}
            className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            關閉
          </button>
        </div>
      </dialog>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div
          className={
            hasResultPanel
              ? "grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
              : "max-w-2xl mx-auto"
          }
        >
          <section
            className={`${hasResultPanel ? "lg:col-span-5" : ""} bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6`}
          >
            <div className="space-y-2 mb-5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                空堂有限，午餐也能選得安心
              </h2>
              <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600">
                輸入空堂時間、預算與忌口。能確認的直接推薦，不能確認的幫你準備好怎麼問店家。
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="lunch-query"
                  className="block text-sm font-semibold text-slate-800 mb-2"
                >
                  你的午餐條件
                </label>
                <textarea
                  ref={textareaRef}
                  id="lunch-query"
                  rows={3}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="例如：只有25分鐘、100元內、想吃飯，不吃豬肉"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-3 text-base text-slate-900 placeholder:text-slate-400 leading-relaxed focus:bg-white focus:border-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20 transition-colors resize-none"
                />
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="試試這些例子">
                  {EXAMPLE_QUERIES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      disabled={isLoading}
                      onClick={() => {
                        setQuery(example);
                        void runSearch(example);
                      }}
                      className="min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-teal-50 hover:border-teal-700/60 disabled:opacity-60 text-sm text-slate-700 cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-sm font-semibold text-slate-800 mb-1">
                  拍下菜單
                </span>
                <p className="text-xs text-slate-500 leading-relaxed mb-2">
                  用你眼前的真實菜單來判斷。沒有上傳時，使用虛構的展示資料。
                </p>
                <input
                  ref={fileInputRef}
                  id="lunch-image-input"
                  type="file"
                  accept="image/*,.jfif,.jpg,.jpeg,.png,.webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />

                {!selectedImage ? (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onPaste={handleAreaPaste}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className="w-full min-h-[68px] rounded-xl border border-dashed border-slate-300 bg-slate-50/60 hover:bg-slate-100/80 hover:border-teal-700/60 px-4 py-3.5 flex items-center gap-3 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                  >
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-teal-700">
                      <ImagePlus className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 text-left">
                      <p className="text-sm font-semibold text-slate-800">
                        選擇圖片檔或直接貼上圖片
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        菜單上的品名和價格要清楚
                      </p>
                    </div>
                  </div>
                ) : (
                  <div
                    onPaste={handleAreaPaste}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={selectedImage.previewUrl}
                        alt="已上傳圖片縮圖"
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 shrink-0 rounded-lg object-cover bg-white border border-slate-200"
                      />
                      <p className="text-sm font-medium text-slate-700 truncate">
                        {selectedImage.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="min-h-[44px] px-3.5 py-2 rounded-lg bg-white hover:bg-red-50 text-slate-700 hover:text-red-700 border border-slate-200 hover:border-red-200 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>移除</span>
                    </button>
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 leading-relaxed"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-teal-700/60 text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>正在確認餐點條件...</span>
                  </>
                ) : (
                  <span>幫我找午餐</span>
                )}
              </button>
            </form>
          </section>

          {hasResultPanel && (
            <section
              ref={resultSectionRef}
              aria-live="polite"
              className="lg:col-span-7 min-w-0 space-y-4"
            >
              {isLoading && (
                <div className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 space-y-5">
                  <div className="flex items-center gap-3 text-teal-800">
                    <Loader2 className="h-5 w-5 animate-spin shrink-0" aria-hidden="true" />
                    <p className="text-base sm:text-lg font-semibold">
                      正在確認餐點條件...
                    </p>
                  </div>
                  <div className="space-y-3">
                    <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
                    <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
                    <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
                    <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
                  </div>
                </div>
              )}

              {!isLoading && recommendation && (
                lastResultFromImage ? (
                  <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sky-950 space-y-1">
                    <p className="text-sm font-bold">菜單圖片分析</p>
                    <p className="text-xs leading-relaxed text-sky-900">
                      只使用這張菜單的內容，不會儲存。菜單通常不寫完整成分和等待時間，請先問店家。
                    </p>
                  </div>
                ) : (
                  <div
                    className="rounded-xl border px-4 py-2.5 text-sm font-semibold bg-amber-50 border-amber-200 text-amber-900"
                  >
                    模擬展示資料｜店家與餐點皆為虛構
                  </div>
                )
              )}

              {!isLoading && recommendation && (
                <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 text-sm leading-relaxed text-slate-700 break-words">
                  <span className="font-semibold text-slate-900">系統讀到的條件：</span>
                  {extras.understoodConditions.length > 0
                    ? extras.understoodConditions.join("、")
                    : "沒有讀到預算、時間或忌口"}
                  <p className="text-xs text-slate-500 mt-1">
                    如果少了你輸入的忌口，請換個說法再查一次，例如「不吃蝦」。
                  </p>
                </div>
              )}

              {!isLoading && recommendation && extras.notices.length > 0 && (
                <div className="bg-amber-50 rounded-xl border border-amber-200 px-4 py-3 text-sm leading-relaxed text-amber-900 space-y-1 break-words">
                  {extras.notices.map((notice) => (
                    <p key={notice}>{notice}</p>
                  ))}
                </div>
              )}

              {!isLoading && recommendation && resultStatus === "success" && (
                <div className="space-y-4">
                  {extras.matchedMeals.length > 0 && (
                    <article className="bg-white rounded-2xl border border-teal-700/40 p-5 sm:p-6">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-teal-800">
                        <Utensils className="h-4 w-4 shrink-0" aria-hidden="true" />
                        推薦你吃
                      </h3>
                      <p className="mt-1 text-2xl sm:text-3xl font-bold leading-snug text-slate-900 break-words">
                        {extras.matchedMeals[0].name}
                      </p>
                      <p className="mt-1 text-base text-slate-700 [font-variant-numeric:tabular-nums]">
                        {formatMealFacts(extras.matchedMeals[0])}
                      </p>
                      {extras.matchReasons.length > 0 && (
                        <ul className="mt-3 space-y-1 text-sm text-slate-700" aria-label="推薦理由">
                          {extras.matchReasons.map((reason) => (
                            <li key={reason} className="flex gap-2">
                              <Check className="h-4 w-4 mt-0.5 text-teal-700 shrink-0" aria-hidden="true" />
                              <span className="min-w-0">{reason}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {extras.matchedMeals.length > 1 && (
                        <div className="mt-4 pt-3 border-t border-slate-100">
                          <p className="text-sm font-semibold text-slate-900">也可以考慮</p>
                          <ul className="divide-y divide-slate-100">
                            {extras.matchedMeals.slice(1, 3).map((meal, idx) => (
                              <li key={`${meal.name}-${idx}`} className="py-2 break-words">
                                <p className="font-medium text-slate-900">{meal.name}</p>
                                <p className="text-sm text-slate-600 [font-variant-numeric:tabular-nums]">
                                  {formatMealFacts(meal)}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </article>
                  )}

                  <article className="bg-white rounded-2xl border border-teal-700/30 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <h3 className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-slate-900">
                        <MessageSquareQuote className="h-5 w-5 text-teal-800 shrink-0" aria-hidden="true" />
                        <span>一鍵點餐話術</span>
                      </h3>

                      <button
                        type="button"
                        onClick={handleCopyScript}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 whitespace-nowrap shrink-0"
                      >
                        {copied ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>已複製話術</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" aria-hidden="true" />
                            <span>複製話術</span>
                          </>
                        )}
                      </button>
                    </div>

                    <p className="rounded-xl bg-slate-50 px-4 py-3.5 text-[17px] sm:text-lg font-medium leading-relaxed text-slate-900 break-words select-all">
                      {recommendation.一鍵點餐話術}
                    </p>
                  </article>

                  {ingredientDetails.length > 0 && (
                    <details className="group bg-white rounded-2xl border border-slate-200/90 px-5 sm:px-6 py-2">
                      <summary className="min-h-[44px] flex items-center gap-2.5 cursor-pointer text-base font-bold text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-lg">
                        <Info className="h-5 w-5 text-teal-800 shrink-0" aria-hidden="true" />
                        <span>這幾道的成分</span>
                        <span className="ml-auto text-xs font-semibold text-slate-500 group-open:hidden">展開</span>
                        <span className="ml-auto text-xs font-semibold text-slate-500 hidden group-open:inline">收合</span>
                      </summary>
                      <div className="space-y-3 pt-1 pb-3">
                        {ingredientDetails.map((detail, idx) => (
                          <div
                            key={`${detail.mealName}-${idx}`}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-800 space-y-1.5 break-words"
                          >
                            <p className="font-semibold text-slate-900">餐點：{detail.mealName}</p>
                            <p>
                              可見配料：
                              {detail.visibleIngredients.length > 0
                                ? detail.visibleIngredients.join("、")
                                : "未明確標示"}
                            </p>
                            {detail.explicitlyRestrictedMatches.length > 0 && (
                              <p className="text-red-700 font-medium">
                                明確含忌口成分：{detail.explicitlyRestrictedMatches.join("、")}
                              </p>
                            )}
                            <p>湯底：{detail.brothStatus}</p>
                            <p>醬料與調味料：{detail.sauceStatus}</p>
                            {detail.reminder && (
                              <p className="pt-1 text-amber-800 font-medium">{detail.reminder}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}

              {!isLoading && recommendation && resultStatus === "no_match" && (
                <div className="space-y-4">
                  <article className="bg-amber-50/80 rounded-2xl border border-amber-200 p-5 sm:p-6">
                    <h3 className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-amber-950 mb-2.5">
                      <AlertCircle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
                      <span>目前沒有符合條件的餐點</span>
                    </h3>
                    <p className="text-base leading-relaxed text-amber-900 break-words">
                      {recommendation.推薦餐點}
                    </p>
                    <p className="text-sm leading-relaxed text-amber-800 mt-3 break-words">
                      {recommendation.預估等待時間}
                    </p>
                    {resultReasons.length > 0 && (
                      <ul className="mt-3 space-y-1 text-sm text-amber-900 list-disc list-inside">
                        {resultReasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    )}
                  </article>

                  {ingredientDetails.length > 0 && (
                    <article className="bg-white rounded-2xl border border-amber-200 p-5 sm:p-6 space-y-3">
                      <h3 className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
                        <Info className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
                        <span>成分狀態與提醒</span>
                      </h3>
                      <div className="space-y-3">
                        {ingredientDetails.map((detail, idx) => (
                          <div
                            key={`${detail.mealName}-${idx}`}
                            className="rounded-xl border border-amber-100 bg-amber-50/40 p-4 text-sm text-slate-800 space-y-1.5 break-words"
                          >
                            <p className="font-semibold text-slate-900">餐點：{detail.mealName}</p>
                            <p>
                              可見配料：
                              {detail.visibleIngredients.length > 0
                                ? detail.visibleIngredients.join("、")
                                : "未明確標示"}
                            </p>
                            {detail.explicitlyRestrictedMatches.length > 0 && (
                              <p className="text-red-700 font-medium">
                                明確含忌口成分：{detail.explicitlyRestrictedMatches.join("、")}
                              </p>
                            )}
                            <p>湯底：{detail.brothStatus}</p>
                            <p>醬料與調味料：{detail.sauceStatus}</p>
                            {detail.reminder && (
                              <p className="pt-1 text-amber-800 font-medium">{detail.reminder}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </article>
                  )}
                </div>
              )}

              {!isLoading && recommendation && resultStatus === "insufficient_data" && (() => {
                const isDietaryConflict =
                  recommendation.推薦店家類型.includes("飲食條件衝突") ||
                  resultReasons.some(
                    (reason) => reason.includes("條件衝突") || reason.includes("互相衝突"),
                  );

                return (
                  <div className="space-y-4">
                    {isDietaryConflict ? (
                      <article
                        role="alert"
                        className="bg-red-50 rounded-2xl border border-red-300 p-5 sm:p-6 space-y-3"
                      >
                        <h3 className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-red-950">
                          <AlertCircle className="h-5 w-5 text-red-700 shrink-0" aria-hidden="true" />
                          <span>偵測到飲食條件可能互相衝突</span>
                        </h3>
                        <p className="text-base leading-relaxed text-red-900 break-words">
                          偵測到飲食條件可能互相衝突，請確認你希望優先遵守哪項條件。確認前暫不提供餐點推薦。
                        </p>
                        {resultReasons.length > 0 && (
                          <div className="rounded-xl bg-white/80 border border-red-200 p-4 space-y-1.5">
                            <p className="text-sm font-semibold text-red-950">偵測到的衝突原因：</p>
                            <ul className="space-y-1 text-sm text-red-900 list-disc list-inside break-words">
                              {resultReasons.map((reason, idx) => (
                                <li key={idx}>{reason}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </article>
                    ) : (
                      <article className="bg-slate-100/90 rounded-2xl border border-slate-300 p-5 sm:p-6">
                        <h3 className="flex items-center gap-2.5 text-lg sm:text-xl font-bold text-slate-900 mb-2.5">
                          <Info className="h-5 w-5 text-slate-700 shrink-0" aria-hidden="true" />
                          <span>
                            {extras.storeQuestions.length > 0
                              ? "有可能適合的餐點，但要先問店家"
                              : "目前資料不足，無法確認餐點是否符合條件"}
                          </span>
                        </h3>
                        <p className="text-base leading-relaxed text-slate-800 break-words">
                          {extras.storeQuestions.length > 0
                            ? "目前沒有一道能確定符合你的所有條件，所以不直接推薦。"
                            : recommendation.推薦餐點}
                        </p>
                        <p className="text-sm leading-relaxed text-slate-600 mt-3 break-words">
                          {recommendation.預估等待時間}
                        </p>
                        {resultReasons.length > 0 && (
                          <ul className="mt-3 space-y-1 text-sm text-slate-700 list-disc list-inside">
                            {resultReasons.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        )}
                      </article>
                    )}

                    <StoreQuestionCard questions={extras.storeQuestions} />

                    {!isDietaryConflict && ingredientDetails.length > 0 && (
                      <article className="bg-white rounded-2xl border border-slate-300 p-5 sm:p-6 space-y-3">
                        <h3 className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
                          <AlertCircle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
                          <span>成分狀態與提醒</span>
                        </h3>
                        <div className="space-y-3">
                          {ingredientDetails.map((detail, idx) => (
                            <div
                              key={`${detail.mealName}-${idx}`}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800 space-y-1.5 break-words"
                            >
                              <p className="font-semibold text-slate-900">餐點：{detail.mealName}</p>
                              <p>
                                可見配料：
                                {detail.visibleIngredients.length > 0
                                  ? detail.visibleIngredients.join("、")
                                  : "未明確標示"}
                              </p>
                              {detail.explicitlyRestrictedMatches.length > 0 && (
                                <p className="text-red-700 font-medium">
                                  明確含忌口成分：{detail.explicitlyRestrictedMatches.join("、")}
                                </p>
                              )}
                              <p>湯底：{detail.brothStatus}</p>
                              <p>醬料與調味料：{detail.sauceStatus}</p>
                              {detail.reminder && (
                                <p className="pt-1 text-amber-800 font-medium">{detail.reminder}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </article>
                    )}
                  </div>
                );
              })()}

              {!isLoading && recommendation && resultStatus === "success" && (
                <StoreQuestionCard questions={extras.storeQuestions} />
              )}

              {!isLoading &&
                recommendation &&
                extras.matchCount + unconfirmedCandidates.length + extras.rejectedMeals.length > 0 && (
                  <article className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-3">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">餐點確認狀態</h3>
                    <p className="text-sm text-slate-700">
                      可推薦 {extras.matchCount} 項、待確認 {unconfirmedCandidates.length} 項、已排除{" "}
                      {extras.rejectedMeals.length} 項
                    </p>
                    <MealGroupList
                      title="可推薦"
                      tone="text-teal-800"
                      meals={extras.matchedMeals.map((m) => ({
                        name: m.name,
                        reasons: [formatMealFacts(m)],
                      }))}
                    />
                    <MealGroupList
                      title="待確認，請先問店家"
                      tone="text-amber-800"
                      meals={unconfirmedCandidates.map((c) => ({
                        name: c.meal.name,
                        reasons: c.unconfirmedReasons,
                      }))}
                    />
                    <MealGroupList
                      title="已排除，不符合條件"
                      tone="text-red-700"
                      meals={extras.rejectedMeals}
                    />
                  </article>
                )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
