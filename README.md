# 午刻 EatTime

依空堂時間、預算與飲食限制挑選午餐。能確認的直接推薦，不能確認的產生要問店家的話。

展示資料全部虛構。也可以上傳菜單圖片，由 Gemini 讀出文字，再由規則引擎判斷；AI 不決定推薦結果。

## 在自己的電腦執行

需要 Node.js 22.18 以上版本。

```
npm install
npm run dev
```

打開 http://localhost:3000 。按 Ctrl+C 停止。

圖片辨識需要 Gemini API Key：把 `.env.example` 複製成 `.env.local`，填入 `GEMINI_API_KEY`，再重新執行。沒有金鑰時，文字推薦仍可使用。不要把 `.env.local` 傳給別人。

公開部署時，圖片辨識預設每天最多 200 次、同一來源每 10 分鐘 40 次。可用環境變數 `IMAGE_LIMIT_PER_DAY`、`IMAGE_LIMIT_PER_CLIENT` 調整。


## 線上試用

https://eattime.onrender.com

不用安裝，打開就能使用。上傳的菜單圖片會傳給 Google Gemini 辨識，請勿上傳含個人資料的圖片。
## 其他指令

| 指令 | 用途 |
| --- | --- |
| `npm test` | 執行規則引擎的自動化測試 |
| `npm run lint` | 檢查 TypeScript 型別 |
| `npm run build` 後 `npm start` | 以正式模式執行 |
