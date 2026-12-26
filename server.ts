import dotenv from "dotenv";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import {
  detectDietaryConflicts,
  evaluateLunchRecommendation,
  sanitizeExtractedMenuJson,
  type RecommendationEvaluation,
  type RecommendationStatus,
} from "./src/lunchRuleEngine.ts";
import { DEMO_MEAL_CATALOG } from "./src/demo/demoCatalogLoader.ts";
import { createRateLimiter, readLimit } from "./src/rateLimit.ts";

// 先讀 .env.local 再讀 .env（先讀到的優先），與 README 的說明一致
dotenv.config({ path: [".env.local", ".env"], quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SYSTEM_INSTRUCTION = `你是一個「菜單圖片結構化資料抽取工具」。你的唯一工作是抽取圖片中「實際看得到」的菜單項目資料，並以純 JSON 格式輸出。

嚴格規則（違反即失敗）：
1. 只抽取圖片中文字清楚可見的餐點品項。
2. name：只能使用圖片中實際看得到的餐點名稱。
3. price：只能填入圖片清楚標示的數字價格（元）；沒有價格或看不清楚必須填 null。嚴禁猜測、估算或用 0 代表未知。
4. isExplicitlyFree：只有圖片明確標示「免費」或「$0」時才填 true，否則填 false。
5. components：若圖片明確列出組合餐點的各子項與價格，填入 [{ "name": "...", "price": 數字或null }]；否則填 null。
6. ingredients：只能填入圖片文字「明確列出」的成分，絕不能根據餐點名稱推測完整配方；未列出時填 []。
7. brothInfo：只有圖片文字明確列出湯底成分時才填寫字串，否則填 null。不可推測湯底來源。
8. sauceInfo：只有圖片文字明確列出醬料、滷汁或調味料成分時才填寫字串，否則填 null。不可推測醬料或油脂來源。
9. fullIngredientsListed：一律填 false。一般菜單圖片無法證明已列出完整配方，僅抽取可見資訊。
10. hasPork、hasBeef、hasLamb、hasSpicy：
    - 圖片明確顯示含有該成分（含肉油、肉骨高湯、肉燥、肉類萃取物等）填 true。
    - 不可因為圖片沒有提到某種肉類就填 false！無法確認時一律填 "unknown"。
11. isVegetarian：圖片明確標示為素食且無肉類衝突時仍須謹慎填 "unknown"（除非明確非素食才填 false）。
12. ingredientsConfirmed：一律填 false。不得自行將菜單圖片判定為完整成分已確認。
13. starchType：僅在圖片內容可明確判定時填 "rice"、"noodle"、"other" 或 "none"，無法判定填 "unknown"。
14. estimatedMinutes：一律填 null。絕不推估排隊時間或製作時間。
15. storeName：只有在圖片明確出現店名時才填寫字串，否則填 null。
16. 禁止輸出推薦結論、預算判斷、忌口判斷、排隊建議、話術或任何非圖片內容。

請只輸出以下 JSON 結構：
{
  "storeName": null,
  "items": [
    {
      "name": "餐點名稱",
      "price": null,
      "isExplicitlyFree": false,
      "components": null,
      "ingredients": [],
      "brothInfo": null,
      "sauceInfo": null,
      "fullIngredientsListed": false,
      "hasPork": "unknown",
      "hasBeef": "unknown",
      "hasLamb": "unknown",
      "hasSpicy": "unknown",
      "starchType": "unknown",
      "isVegetarian": "unknown",
      "ingredientsConfirmed": false,
      "estimatedMinutes": null,
      "storeCategory": null
    }
  ]
}
若圖片不是菜單或無法辨識出任何餐點，請輸出 {"storeName": null, "items": []}。`;

function toApiResponse(evaluation: RecommendationEvaluation, extractedCount: number) {
  return {
    status: evaluation.status,
    recommendation: evaluation.recommendation,
    reasons: evaluation.reasons,
    ingredientDetails: evaluation.ingredientDetails,
    unconfirmedCandidates: evaluation.unconfirmedCandidates,
    rejectedMeals: evaluation.rejectedMeals ?? [],
    matchedMeals: evaluation.matchedMeals ?? [],
    matchReasons: evaluation.matchReasons ?? [],
    notices: evaluation.notices ?? [],
    understoodConditions: evaluation.understoodConditions ?? [],
    storeQuestions: evaluation.storeQuestions ?? [],
    matchCount: evaluation.matches.length,
    extractedCount,
  };
}

function buildInsufficientExtractionResponse(reason: string, extractedCount = 0) {
  return {
    status: "insufficient_data" as RecommendationStatus,
    recommendation: {
      推薦店家類型: "資料不足（無法從圖片取得可驗證的菜單資料）",
      預估等待時間: "無可靠等待時間資料",
      推薦餐點: `目前資料不足，無法確認餐點是否符合條件。原因：${reason}`,
      一鍵點餐話術: "目前沒有可驗證的餐點資料，暫不產生點餐話術。",
    },
    reasons: [reason],
    ingredientDetails: [],
    extractedCount,
  };
}

const MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/jfif": "image/jpeg",
};

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

// 同一個 Wi-Fi 的同學會共用一個 IP，所以單一來源的上限不能設太低
const checkImageLimit = createRateLimiter(
  {
    limit: readLimit(process.env.IMAGE_LIMIT_PER_CLIENT, 40),
    windowMs: 10 * 60_000,
    message: "圖片辨識用得太頻繁了，請過幾分鐘再試。文字推薦仍可使用。",
  },
  {
    limit: readLimit(process.env.IMAGE_LIMIT_PER_DAY, 200),
    windowMs: 24 * 60 * 60_000,
    message: "今天的圖片辨識次數已用完，請明天再試。文字推薦仍可使用。",
  },
);

function getClientId(req: express.Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return first || req.ip || "unknown";
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  app.post("/api/lunch-recommendation", async (req, res) => {
    const rawQuery = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    const rawImage = req.body?.image as
      | { mimeType?: unknown; data?: unknown }
      | undefined;

    const hasImage = Boolean(rawImage && typeof rawImage === "object");

    if (!rawQuery && !hasImage) {
      res.status(400).json({ error: "請先輸入你的空堂時間、預算與想吃的口味" });
      return;
    }

    if (rawQuery.length > 500) {
      res.status(400).json({ error: "輸入內容過長，請精簡至 500 字以內。" });
      return;
    }

    // 無圖片的純文字請求也統一走 evaluateLunchRecommendation
    if (!hasImage) {
      const evaluation = evaluateLunchRecommendation(rawQuery, DEMO_MEAL_CATALOG);
      res.json(toApiResponse(evaluation, 0));
      return;
    }

    const rawMime =
      typeof rawImage?.mimeType === "string" ? rawImage.mimeType.trim().toLowerCase() : "";
    const mimeType = MIME_ALIASES[rawMime] ?? rawMime;
    const rawData =
      typeof rawImage?.data === "string"
        ? rawImage.data.replace(/^data:[^;]+;base64,/, "").trim()
        : "";

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType) || !rawData) {
      res.status(400).json({ error: "圖片格式或內容無效，請重新上傳圖片。" });
      return;
    }

    // 飲食條件互相衝突時結果與圖片無關，先攔截，不浪費 Gemini 額度
    if (detectDietaryConflicts(rawQuery).length > 0) {
      res.json(toApiResponse(evaluateLunchRecommendation(rawQuery, []), 0));
      return;
    }

    const imagePart = {
      inlineData: {
        mimeType,
        data: rawData,
      },
    };

    try {
      const apiKey =
        process.env.GEMINI_API_KEY ||
        process.env.Xuannn_API_KEY ||
        process.env.XUANNN_API_KEY ||
        process.env.GOOGLE_API_KEY ||
        process.env.API_KEY;

      if (!apiKey) {
        res.status(503).json({
          error: "圖片辨識尚未啟用：伺服器沒有設定 GEMINI_API_KEY。文字推薦仍可正常使用。",
        });
        return;
      }

      const limit = checkImageLimit(getClientId(req));
      if (limit.allowed === false) {
        res.status(429).json({ error: limit.message });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const requestParams = {
        model: "gemini-3.5-flash-lite",
        contents: {
          parts: [
            imagePart,
            {
              text: "請僅抽取這張圖片中實際清楚可見的菜單項目與店名，輸出純 JSON。沒有看到的價格、成分、湯底、醬料一律填 null、[] 或 \"unknown\"，fullIngredientsListed 與 ingredientsConfirmed 填 false，estimatedMinutes 一律填 null。不要輸出任何推薦結論。",
            },
          ],
        },
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
        },
      };

      let response;
      try {
        response = await ai.models.generateContent(requestParams);
      } catch (firstErr: unknown) {
        const firstMessage = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const lowerFirst = firstMessage.toLowerCase();
        const is503 =
          firstMessage.includes("503") ||
          lowerFirst.includes("unavailable") ||
          lowerFirst.includes("high demand");

        if (!is503) {
          throw firstErr;
        }

        await new Promise((resolve) => setTimeout(resolve, 800));
        response = await ai.models.generateContent(requestParams);
      }

      const outputText = response.text?.trim() ?? "";
      if (!outputText) {
        res.json(
          buildInsufficientExtractionResponse("圖片辨識未回傳內容，無法確認菜單資料。", 0),
        );
        return;
      }

      const extracted = sanitizeExtractedMenuJson(outputText);
      if (extracted.parseFailed) {
        res.json(
          buildInsufficientExtractionResponse("圖片辨識結果格式錯誤，無法安全驗證菜單資料。", 0),
        );
        return;
      }

      if (extracted.items.length === 0) {
        res.json(
          buildInsufficientExtractionResponse("圖片中未辨識到清楚的菜單品項。", 0),
        );
        return;
      }

      // 雙重保險：所有經由圖片辨識取得的餐點，在送入規則引擎前一律強制為未確認完整成分
      const safeImageItems = extracted.items.map((item) => ({
        ...item,
        fullIngredientsListed: false,
        ingredientsConfirmed: false,
      }));

      const evaluation = evaluateLunchRecommendation(rawQuery, safeImageItems);
      res.json(toApiResponse(evaluation, safeImageItems.length));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("Gemini API error:", message);
      const lower = message.toLowerCase();

      if (lower.includes("429") || lower.includes("resource_exhausted")) {
        res.status(429).json({
          error: "目前使用次數已達上限，請稍候片刻再試。",
        });
        return;
      }

      if (
        lower.includes("403") ||
        lower.includes("permission_denied") ||
        lower.includes("api_key_invalid") ||
        lower.includes("api key not valid")
      ) {
        res.status(500).json({
          error: "目前 AI 服務連線驗證失敗，請稍後再試。",
        });
        return;
      }

      res.status(500).json({
        error: "目前無法取得午餐推薦，請稍後再試。",
      });
    }
  });

  if (process.env.NODE_ENV !== "production" && !process.argv.includes("--prod")) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  // 請求格式錯誤或圖片過大時回傳 JSON，不把內部路徑洩漏給使用者
  app.use(
    (
      err: { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
      res.status(status).json({
        error:
          err.type === "entity.too.large"
            ? "圖片檔案太大，請縮小後再上傳。"
            : "請求格式不正確，請重新操作一次。",
      });
    },
  );

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

createApp();
