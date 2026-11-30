# Gemini OAuth：使用者自己的配額專案

## 本次實作與界線

- 預設模型為 `gemini-3.5-flash-lite`；可在頁面輸入目前官方支援的模型 ID，例如 `gemini-3.8-flash`。不要把舊的 `gemini-2.5-flash` 當成新專案預設；模型可用性仍依 Google、帳號與專案而定。
- 本機 `error` 分支不代表線上已部署的內容。**沒有部署、推送或提交。**
- 本次自動化使用 Node 內建 runner 與 jsdom，Firebase 授權及 Gemini fetch 都是 mock。不能據此宣稱真實 OAuth、API 計費／配額歸屬或端到端流程已通過。
- 不要求 API key。Firebase 網頁初始化設定中的 `apiKey` 是既有 Firebase 設定，不拿來呼叫 Gemini；不要移除 Firebase 登入所需的設定，也不要把 Gemini 金鑰填入任何欄位。

## 外部必要設定（需管理者／使用者本人操作）

1. **沿用目前 Firebase Google 登入的 OAuth client**。在 Firebase Authentication 啟用 Google provider，確認實際網站與 localhost（若使用）屬於已授權網域。OAuth Web client 的 redirect URI 應涵蓋 Firebase 指定的 `https://<authDomain>/__/auth/handler`；不要另外創一個前端隨意切換的 client。
2. 到該 OAuth client 所屬專案的 Google Auth Platform／OAuth 同意畫面，允許 `https://www.googleapis.com/auth/cloud-platform` 範圍。設定應用程式名稱、支援信箱、發布狀態／測試使用者；依 Google 的敏感範圍政策完成所需驗證。Workspace 管理員也可能限制授權。
3. **每位使用者自行提供 Google Cloud 專案 ID**，不是專案顯示名稱、專案數字編號或金鑰。本機不自動帶入平台的專案 ID。
4. 該使用者的配額專案必須啟用 `generativelanguage.googleapis.com`（Generative Language API），有 Gemini 模型使用資格及可用配額，並按 Google 要求啟用適用的計費設定。這不等於 ChatGPT／Gemini 網頁訂閱；OAuth 不會自動提供免費 API 額度。
5. 呼叫者在上述配額專案必須有 `serviceusage.services.use` 權限，例如由管理者依最小權限原則授予 Service Usage Consumer。其他服務或計費限制仍可能拒絕請求。若要用 CLI，請本人在自己的環境登入後執行：
   ```sh
   gcloud services enable generativelanguage.googleapis.com --project=YOUR_PROJECT_ID
   ```
   不要把 access token、密碼、client secret 或驗證碼貼到聊天／儲存庫。
6. 網站用 HTTPS（本機可 localhost），允許 Google 授權彈窗。真實瀏覽器跨來源請求也必須通過 Google CORS；如果失敗，不可改用平台金鑰或舊 Cloud Function 代送。

官方參考：
- https://ai.google.dev/gemini-api/docs/oauth
- https://ai.google.dev/gemini-api/docs/models
- https://firebase.google.com/docs/reference/js/auth#reauthenticatewithpopup
- https://firebase.google.com/docs/reference/js/auth.googleauthprovider#googleauthprovidercredentialfromresult
- https://cloud.google.com/docs/quotas/set-quota-project

## 網頁使用流程

1. 使用 Google 帳號登入，再開「願望風向球」。訪客點擊「分析」或授權時，在分析按鈕旁顯示簡短登入提示，不使用 alert／confirm，也不發出 AI 請求。快速提問按鈕已移除。
2. 「進階設定」固定展開、不可收合，填自己的 Google Cloud 專案 ID，確認模型 ID。費用／scope 說明、專案摘要、設定標題與說明、專案／模型欄位、資料傳送／可能費用同意及授權按鈕皆保持可見。外部 Cloud／OAuth／IAM 設定仍須完成，不能只靠一般 Google 登入取得 API 配額。
   - 本功能只將有效的專案 ID 存入這部裝置、目前網站的 localStorage，鍵為 `surveypool.gemini.quotaProjectId.v1`。輸入或變更時記住，重新整理後還原；模型仍回到原預設，不記住 token、資料傳送同意或帳號身分。這不改變既有 Firebase 登入持續性設定。
   - 此記憶為同一瀏覽器共用，**不是依帳號隔離**；換帳號後請核對專案及使用權限。共用裝置可清空專案欄位以忘記；無效輸入或無效儲存值不保留。不會自動改用平台專案。
   - 儲存被瀏覽器封鎖或空間不足時仍可手動填寫，畫面會提示無法保證記住或忘記；若刪除受阻，請自行清除網站資料。重新整理仍須閱讀並勾選資料傳送與可能費用同意、重新授權。
3. 按「授權目前 Google 帳號」。實際使用 `reauthenticateWithPopup(auth.currentUser, provider)`，provider 加上 `cloud-platform` scope，從 `GoogleAuthProvider.credentialFromResult(result).accessToken` 取得 token。請選同一個已登入帳號；取消、換帳號或 popup 被擋都不會送 AI 請求。
4. 勾選資料傳送／費用同意並完成授權後，輸入問題並按分析即傳送；依使用者要求，不再顯示逐次 JSON 確認視窗、payload 預覽或本機統計明細。**只勾同意或只完成授權都不會呼叫 Gemini，仍需按分析。** 登入、載入、完成與錯誤提示集中在分析按鈕下方的簡短 inline 訊息；必要的 Google OAuth popup 保留，不是應用程式 alert／confirm。
5. 所有 Gemini `generateContent` 都從瀏覽器直接送出，帶 `Authorization: Bearer …` 和使用者輸入的 `x-goog-user-project`，URL 不帶 key。沒有平台代付、模擬或舊 Function fallback。

## 資料、統計與隱私定義

- AI 分析資料來自即時 `wishes`，每筆只帶去識別後的願望標題、有效預算上下界及期待文字；不帶磋商 `chatThreads`、圖片、使用者資料欄位或原始願望 ID。內建示範願望 `wish-101`、`wish-102` 排除在 AI 輸入／本機 AI 統計之外；原本的示範資料建立及磋商行為不修改。
- 匿名 `W001` 等代號只適用本次快照，payload 含代號、去識別標題、有效預算上下界及去識別期待文字，不在畫面顯示 JSON 預覽。提問、標題、期待及品牌文字會移除已知登入者／許願者姓名、email、UID、願望 ID，也會處理一般 email、電話及網址。**這不是完整的姓名／個資辨識器**：自由文字內未知第三人姓名或其他非標準識別資訊仍需人工確認。請在分享前確認來源文字及分享權限；勾選同意後按分析即送出，不再強制逐次人工預覽。去識別並非完整匿名保證。
- 單次問題 1–500 字、最多 100 筆願望，每筆標題最多 200 字、期待最多 1000 字，JSON payload 最多 24000 字。超過就明確拒絕，沒有偷偷截斷、抽樣或合成資料。當前 UI 分析全部非示範願望，不套用許願池篩選器；大量資料需另行縮小來源範圍，UI 尚未提供子集選擇器。
- 本機數字固定計算並完整保留於送出的 payload（不顯示獨立統計區塊），不委託模型計算：必要／想要筆數、分類筆數、品牌排名與預算直方圖。預算只接受有限、非負且上下界正確、上限不超過 9,999,999,999 的數字；無效筆數另外列出，不當成零。
- 每筆預算用 `(priceMin + priceMax) / 2` 作為**區間中點估算**。分桶邊界為 `[0,1000)`、`[1000,5000)`、`[5000,10000)`、`[10000,50000)`、`[50000,∞)`。平均只除以有效筆數；中點合計不是實際成交額、銷售額或支付意願。問「最高預算」時則依有效願望的 `priceMax` 精確比較，並列時列出所有並列匿名代號；無效預算不列入排名。
- 品牌先 NFKC、去前後空白、轉小寫；同一願望三個欄位重複品牌只計一次，排名按筆數降冪，同次數按正規化名稱固定排序。
- 痛點只允許引用期待文字，要求模型附 W 代號；缺證據代號、引用不存在或空白期待的代號則不顯示報告。這只能驗證證據代號存在，**不能保證模型的語意推論正確**，請人工核對來源期待文字；畫面已無 W 代號對照預覽，代號僅為本次 payload 的證據標記，模型輸出不是經驗證事實。不再有靜態預算／痛點／轉換率的模擬報告。
- 系統提示詞優先直接回答所問，不主動插入無關痛點。模型回覆只用 `textContent` 顯示，不執行 HTML 或 Markdown HTML；介面只保留最近一次成功的 `Q：提問／A：回覆`，新成功結果覆蓋舊結果，失敗不抹除上一筆。
- Token 只存 JS closure 記憶體，不寫 localStorage、sessionStorage、Firestore、URL 或 log；重新整理就失去授權。登出、帳號變更、專案變更、撤回勾選、401 及 60 秒操作逾時會清除；最長 50 分鐘後不可再使用，需重新授權。登出會 abort 在途請求並抑制遲到回覆。已傳至 Google 的請求可能仍產生費用，abort 不是退款／撤回保證。

## 退休舊平台端點：必須另外部署才影響遠端

`functions/index.js` 的 `analyzeWishes` 現在對所有方法都回 410，不讀 Firestore、不載入 Gemini SDK、不呼叫上游。**只部署 Hosting 無法停用已部署的舊 Function。** 經專案管理者明確同意後，另外部署這個 fail-closed Function（或刪除遠端端點），再實測舊 URL 的 POST 為 410，確認平台沒有新 Gemini 呼叫。範例指令僅供獲准後操作：

```sh
firebase deploy --only functions:analyzeWishes --project=PLATFORM_FIREBASE_PROJECT
```

本次沒有執行部署。Hosting 的 public 為 `.`，已排除 `functions/**`、`tests/**`、`docs/**`、coverage、log 等開發檔；新增其他敏感目錄前仍要更新 ignore。

## 自動測試（mock，不是 live API）

使用 Node 24 以上（本次 Node v24.19.0），在儲存庫根目錄：

```sh
npm ci
npm test
```

`tests/gemini.test.cjs` 驗證本機統計、資料限制、去識別、OAuth／headers、錯誤、逾時、重複送出、取消與 token 清除；`tests/ui.test.cjs` 在 jsdom 執行實際 index.html 的 UI 腳本及去除 import 後注入 mock 的 Firebase 模組，包含專案還原但 token／同意不還原；`tests/project-settings.test.cjs` 驗證設定固定展開且無切換控制、輸入／變更記憶、跨重新掛載還原、空白刪除、無效值及被封鎖的儲存；`tests/security.test.cjs` 驗證舊端點 fail closed 與 Hosting 排除。jsdom 不是完整真實瀏覽器，外部 SDK 載入、Google consent、CORS 與真實計費需要以下手動驗收。

RED/GREEN 實際執行輸出保存於 `docs/tdd-evidence.txt`；最後完整結果於 `docs/test-results.txt`。新增各主要行為前已記錄失敗，再實作轉綠；後續 UI 回歸覆蓋也納入完整測試。

先前收合版的歷史測試留存於 `docs/ui-settings-tdd-evidence.txt` 與 `docs/ui-settings-test-results.txt`，不代表目前 UI 規格。此次截圖修正的逐項 RED/GREEN 輸出為 `docs/screenshot-ui-tdd-evidence.txt`，最終結果為 `docs/screenshot-ui-test-results.txt`；未改動 functions、計費／安全規則，未呼叫外部 API，未部署／提交／推送。

`npm audit` 目前回報 4 個 high，來自既有 firebase → Firestore → @grpc/grpc-js 依賴鏈；不是 jsdom 新增的漏洞。本次沒有依照 audit 的降版建議強制更動既有 Firebase 版本，需另外評估修補。

## 必須由本人完成的真實驗收（尚未執行）

- [ ] 在隔離測試環境載入實際 Firebase／Firestore，準備非示範、無個資的真實期待文字與已知預算／品牌。
- [ ] 未登入按分析：只在分析按鈕旁出現登入提示，無應用程式 modal，也無 Gemini request。
- [ ] Google 登入後未同意、未授權、取消 popup、選不同帳號：都沒有 Gemini request，錯誤可理解。
- [ ] 正確設定自身專案，閱讀費用揭露，授權同一帳號；Google consent 顯示 cloud-platform。
- [ ] 使用無敏感個資的測試資料，檢查送出 payload 的已知姓名、email、UID、原始願望 ID 去識別及磋商欄位排除；同意＋授權後按分析直接送出，不應再出現 JSON 預覽／確認視窗。
- [ ] 本人用 DevTools 檢查 Gemini request 的 project header 與 bearer（不要複製／回報 token），確認沒有 key query 或平台 Function 呼叫。
- [ ] 真實 API 成功，Google Cloud 中對應使用者專案的使用量／計費增加，平台專案沒有對應代付增量；可能需等待計量更新。
- [ ] 手算對照 request payload 的中點直方圖、品牌大小寫／全形去重與排名；痛點對照 payload 的 W 證據及來源文字，不接受憑空靜態結論。頁面不再顯示本機統計，但原有關鍵字／品牌雲保留。
- [ ] 測試撤權／401、無權限專案／403、配額／429、模型不存在／404，以及登出／切帳號發生於請求中；不得顯示舊帳號遲到結果，按鈕恢復可用，需重新授權。
- [ ] 進階設定固定展開，沒有 disclosure 切換；同意與授權保持可見。輸入自己的有效專案後重新整理，只還原專案 ID，不保留 token／同意／模型變更；空白刪除記憶，封鎖儲存仍能手動操作。換帳號須核對共用的專案 ID。
- [ ] 重新整理後須重新同意、授權；重複 Enter／點擊只能發一個請求。
- [ ] 獲准部署後確認舊 Function 真正回 410，Hosting 無法下載 functions/tests/docs 原始內容。

未提供本人授權、Cloud 專案、IAM／API 設定與費用同意，因此本次不能完成上述 live OAuth／Gemini／計費驗收。
