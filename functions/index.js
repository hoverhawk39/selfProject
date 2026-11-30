const functions = require("firebase-functions");

// Retired: no platform-funded Gemini OAuth bypass.
// Deploy separately to retire any already-deployed old endpoint.
exports.analyzeWishes = functions.https.onRequest((req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Cache-Control", "no-store");
    return res.status(410).json({
        error: "retired",
        message: "此平台代付 AI 端點已停用，請在網頁登入 Google 並授權您自己的 Google Cloud 配額專案。"
    });
});
