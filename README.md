# SurveyPool 誠實許願池

**誠實許願・如你所願**：讓許願者清楚表達需求，讓供給方看見真實願望，並透過公開的願望趨勢與磋商，探索需求與供給的連結。

正式網站：[surveypool-7b03f.web.app](https://surveypool-7b03f.web.app/)

## 功能一覽

網站以單頁介面提供五個主要分頁：

- **平台理念**：說明 SurveyPool 的平台目標與運作方式。
- **許願池**：瀏覽及篩選願望，查看期限、關鍵字、品牌偏好與參考圖片。
- **我要許願**：登入後提交願望；沒有上傳參考圖時會使用專案內的預設圖片。
- **願望風向球**：彙整願望關鍵字與品牌趨勢，並提供「AI 神燈精靈」對話分析。
- **願望磋商區**：使用者可就願望進行後續溝通；網站亦提供 SC 點數與錢包介面。

資料與登入使用 Firebase Authentication、Cloud Firestore。主要頁面位於 `index.html`，Firebase 的 Gemini 分析介面實作於 `gemini-analysis.js`。

## AI 分析與資料使用

AI 分析由瀏覽器直接呼叫 Google Gemini API，使用者須登入 Google、填入**自己的 Google Cloud 專案 ID**，並完成 OAuth 授權與資料傳送同意。此功能不使用平台提供的 Gemini API 配額；Google Cloud 專案的配額及可能費用由使用者自己的專案承擔。

分析時會將提問、去識別後的願望資料及統計傳送給 Google。去識別處理不保證能辨識所有個人資料；請勿輸入敏感資訊，並在送出前確認資料內容與分享權限。Token 僅保存在頁面記憶體中，重新整理後須重新授權。詳細設定、資料範圍及驗收方式請參閱 [`docs/GEMINI_OAUTH_SETUP.zh-TW.md`](docs/GEMINI_OAUTH_SETUP.zh-TW.md)。

## 本機測試

需求：Node.js 24 或更新版本。

```sh
npm ci
npm test
```

測試使用 Node.js 內建測試執行器及 jsdom；Firebase 登入與 Gemini API 請求採用 mock。測試通過不代表已完成真實 Google OAuth、API、CORS 或計費驗收。

若要在瀏覽器預覽靜態頁面，可在專案根目錄啟動本機伺服器：

```sh
python3 -m http.server 8000
```

接著開啟 `http://localhost:8000`。測試真實登入時，仍須在 Firebase Authentication 與 OAuth 設定中允許 `localhost`。

## Firebase 設定與部署

- `.firebaserc` 的預設專案為 `surveypool-7b03f`。
- `firebase.json` 將網站根目錄設為 Hosting 公開目錄，並排除測試、文件及開發檔案。
- 具備該 Firebase 專案部署權限並確認目標正確後，可只部署 Hosting：

  ```sh
  firebase deploy --only hosting --project surveypool-7b03f
  ```

  此指令不會部署 Firestore 規則或 Cloud Functions。

> **部署前請先檢查 Firestore 安全規則。** 目前儲存庫中的 `firestore.rules` 仍是限時開放讀寫規則，期限為 **2026-09-23**，現已到期；不可直接當作正式環境的安全規則使用。請先依產品需求改為最小權限規則並測試，再另行部署 Firestore 規則。

## 專案檔案

```text
index.html                         網站頁面與主要 UI
gemini-analysis.js                 Gemini OAuth 與分析流程
assets/                             網站圖片資源（含無參考圖預設圖）
firestore.rules                     Firestore 規則（部署前需檢查與更新）
firebase.json                      Firebase Hosting／Firestore 專案設定
functions/index.js                 舊 AI 端點的停用回應；不會隨 Hosting 部署
tests/                              UI、設定、AI 與安全性測試
docs/GEMINI_OAUTH_SETUP.zh-TW.md    Gemini OAuth 設定與驗收說明
```

`functions/index.js` 中的舊分析端點會回覆 `410 Gone`，但修改本機檔案不會自動停用已部署的 Cloud Function；若專案曾部署舊端點，須由管理者另行確認並處理。
