# AgentDev 開發與提交方式

完成使用者要求的專案變更後，執行相關驗證，檢查 Git 差異，自動建立 commit 並推送至 [huang1988pioneer/AgentDev](https://github.com/huang1988pioneer/AgentDev)。使用者針對當次工作指定分支或要求暫緩推送時，依當次指示執行。

- 在本專案的 `main` 工作時，推送到 `origin/main`。保留遠端既有提交，使用一般的 fast-forward push。
- 只加入本次工作的原始碼、設定與必要文件。本機訂閱憑證、對話資料庫、個人圖片、相依套件目錄與建置產物應留在本機。
- 後端變更執行 `npm test`；React 變更執行 `npm run build`；Avalonia 與 Android 變更分別執行 `dotnet build desktop -c Release` 與 `android/gradlew -p android assembleDebug`。
- 推送後比對本機提交與遠端分支，回報提交連結及驗證結果。
- 推送到 `main` 後追蹤「Release Echo Desk」工作流程至完成，核對該提交的 GitHub Release 和三個下載檔案，回報 Release 連結。
