# Echo Desk

以同一台電腦上的訂閱帳戶，從 React 網頁、Avalonia 桌面或原生 Android 傳送文字。三端共用本機 Node.js 服務。ChatGPT、Grok 與 Gemini 的成功對話會連同圖片存入主機使用者家目錄的 `.echo-desk/history.sqlite`。三端的「歷史對話」可以搜尋標題、訊息、模型與供應商，開啟舊對話後即可續聊。「新對話」會開始另一段紀錄。Claude 由官方終端保存，使用「Claude Code 歷史對話」開啟官方恢復選單。官方 CLI 依各自設定管理登入與工作階段。

每則訊息可附一張 PNG、JPEG 或 WebP 圖片（上限 4 MiB），也可單獨送圖。網頁支援貼上截圖，桌面與 Android 使用系統檔案選擇器。Claude Code 終端的「附加圖片」會把檔案參照插入指令列，再按 Enter 提交。模型的圖片支援與可用額度依帳戶而定。

## 啟動

在已安裝 Node.js 22.13 以上的電腦上，從專案根目錄執行以下指令。Windows 已驗證。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

瀏覽器開啟 [Echo Desk](http://127.0.0.1:4321)。初次使用時，在同一個作業系統帳戶安裝所需的官方 CLI，完成下表的登入操作，然後按「重新整理模型與額度」。如以 npm 或其他套件管理工具安裝 CLI，請確認其可執行檔位於 PATH。Windows 終端整合需要官方原生執行檔。

| 服務 | 登入 | 模型與用量 |
|---|---|---|
| ChatGPT | 執行 `codex login`，選擇 ChatGPT 登入 | Codex 回傳該帳戶可用的模型目錄、各週期剩餘百分比與重置時間。 |
| Gemini | 執行 `agy`，登入 Google AI 訂閱帳戶 | Antigravity 的 `models` 與 `/usage` 提供 Gemini 模型及用量。 |
| Grok | 執行 `grok login` | Grok Build 的 `models` 提供模型，`usage` 或官方終端的週額度提供用量。若版本只在互動介面顯示用量，可開啟終端輸入 `/usage`。 |
| Claude | 開啟 Claude Code 並完成官方登入 | 在原版 Claude Code 介面輸入文字、用 `/model` 選模型、用 `/usage` 查額度。桌面版在 Avalonia WebView 中顯示同一套 React 介面。Android 會使用系統瀏覽器開啟本機終端。 |

額度由供應商回報。模型目錄依帳戶權限與已安裝的官方 CLI 版本而定。重新整理或傳送訊息後會再查詢。終端首次開啟時，請依官方介面提示選擇信任與登入方式；工作目錄位於使用者家目錄的 `.echo-desk/terminal` 下。關閉終端頁面會中止該終端。

## 桌面

先啟動本機服務，再執行下列指令。建置需要 .NET 8 或更新的 SDK。

```powershell
dotnet run --project desktop/EchoDesk.csproj -c Release
```

## Android

使用原生 Java Activity 與 Android Views。建置需要 JDK 17、Android SDK Platform 35 和可用的 Android SDK 目錄。已啟用 USB 偵錯的手機與模擬器都可以用 ADB 連回電腦後端。

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\android\gradlew.bat -p android assembleDebug
& "$env:ANDROID_HOME\platform-tools\adb.exe" reverse tcp:4321 tcp:4321
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r android\app\build\outputs\apk\debug\app-debug.apk
```

在裝置開啟 Echo Desk。USB 重新連線後若無法連線，重新執行 `adb reverse`。後端只監聽電腦的 loopback，採個人單機模式；授權連上的裝置可使用主機上的訂閱。

## 驗證

```powershell
npm.cmd test
npm.cmd run build
dotnet build desktop -c Release
.\android\gradlew.bat -p android assembleDebug
```

供應商介面說明請參閱 [OpenAI Codex](https://developers.openai.com/codex/app-server/)、[Claude Code](https://code.claude.com/docs/en/legal-and-compliance)、[Grok Build](https://docs.x.ai/build/overview) 與 [Antigravity CLI](https://antigravity.google/docs/cli/reference)。
