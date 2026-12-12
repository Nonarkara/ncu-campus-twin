# NCU arrival and field-card pilot · 中大到訪與現勘測試

## Before the session · 測試前

Invite five people unfamiliar with both destinations. Explain that the activity tests the Campus Twin and that participants may stop at any time. Ask for consent before taking notes. Use a physical phone in each participant’s preferred language. Copy the [blank results sheet](campus-pilot-results.md) and use IDs P1–P5. Keep names, contact details, and identifiable screenshots out of the returned copy.

邀請五位不熟悉這兩個目的地的人。說明測試對象是校園數位孿生網站，參與者可隨時停止。記錄前先取得同意。請參與者以實體手機和習慣的語言操作。複製[空白紀錄表](campus-pilot-results.md)，以 P1–P5 編號。交回的紀錄請省略姓名、聯絡資料和可辨識身分的截圖。

Check the build in [live health](https://ncu.nonarkara.org/api/health) and record its version and commit. If the build changes during the pilot, record which build each attempt used. Verify the official sources and chosen language links before giving them to participants.

請從[線上狀態頁](https://ncu.nonarkara.org/api/health)確認並記錄版本與提交編號。若測試期間更新版本，請逐筆記錄該次所用版本。把連結交給參與者前，先確認指定語言的連結和官方資料。

## Arrival · 到訪

Read only the assigned prompt. The participant starts from the supplied home page or shared link and chooses how to proceed.

只讀出該次指定的題目。請參與者從指定的首頁或分享連結開始，自行決定如何操作。

- **Library / 總圖書館** “You need to visit the Main Library. Show me which building you would go to and where you would check its official information.”
  「你要去總圖書館。請指出你會去的建物，以及你會去哪裡查官方資訊。」
- **Office / 國際事務處** “You have an appointment at the Office of International Affairs. Which building and floor would you go to?”
  「你和國際事務處有約。你會去哪一棟大樓、哪一層？」

| Starting link / 起始連結 | English | 繁體中文 |
| --- | --- | --- |
| Home / 首頁 | [Open home](https://ncu.nonarkara.org/?lang=en) | [開啟首頁](https://ncu.nonarkara.org/?lang=zh-Hant) |
| Library / 總圖書館 | [Open Library card](https://ncu.nonarkara.org/?place=library&lang=en) | [開啟總圖書館卡片](https://ncu.nonarkara.org/?place=library&lang=zh-Hant) |
| Office / 國際事務處 | [Open Office card](https://ncu.nonarkara.org/?place=international-affairs&lang=en) | [開啟國際事務處卡片](https://ncu.nonarkara.org/?place=international-affairs&lang=zh-Hant) |

| Participant / 參與者 | First task / 第一項 | Second task / 第二項 |
| --- | --- | --- |
| P1 | Library link / 總圖書館連結 | Office from home / 從首頁找國際事務處 |
| P2 | Library from home / 從首頁找總圖書館 | Office link / 國際事務處連結 |
| P3 | Office from home / 從首頁找國際事務處 | Library link / 總圖書館連結 |
| P4 | Office link / 國際事務處連結 | Library from home / 從首頁找總圖書館 |
| P5 | Library from home / 從首頁找總圖書館 | Office link / 國際事務處連結 |

Open each starting link in a fresh tab. Start timing when the prompt has been read and the participant opens the link. Stop at the first complete correct answer or when the participant stops. Record the first answer, any wrong building chosen as their destination, any help requested or given, recovery, and abandonment. A participant may correct an answer on their own. A wrong-building choice still counts after recovery. Mark an attempt as aided if the facilitator supplies a hint or takes over.

每項任務都從新分頁開啟指定連結。讀完題目後，從參與者開啟連結時計時，到首次完整答對或停止操作為止。記錄最初答案、選為目的地的錯誤建物、求助及提供的協助、更正過程，以及是否中途停止。參與者可以自行改答，但一度選錯建物仍須計入。協助者若提示或代為操作，該次記為有協助。

**Facilitator answer key / 協助者核對答案**

- **Library / 總圖書館** Accept Main Library / 總圖書館 or a clear selection of that building, along with an official NCU Library information source. NCU identifies the building between the Administration Building and Zhongzheng Library. [NCU library building descriptions / 圖書館群](https://www.ncu.edu.tw/p/412-1000-324.php?Lang=zh-tw) · [Official library site / 圖書館官網](https://www.lib.ncu.edu.tw/)
- **Office / 國際事務處** Teaching and Research Building (TR), first floor / 教學研究大樓一樓（1F）. Accept the longer building name 教學研究綜合大樓 with the correct floor. [Official Office address / 國際事務處地址](https://oia.ncu.edu.tw/p/412-1026-2184.php?Lang=en)

The arrival check passes when at least four of five people complete **both** tasks unaided and zero wrong-building choices occur across all ten attempts. Count wrong choices even when the final answer is correct.

至少五人中有四人**兩項皆獨立完成**，且十次任務中無人選錯建物，才算通過。即使最後答對，也要記入先前選錯的建物。

## Map unavailable on a phone · 手機地圖無法載入

After the timed tasks, open a fresh Office card on a connected physical phone. For example, use remote Chrome DevTools on Android, disable the cache, block both `*ncu.nonarkara.org/assets/CampusMap-*.js` and `*ncu.nonarkara.org/data/campus.json*` in Request conditions, and reload with DevTools open. Confirm the requests were blocked and the map reports that it is unavailable. Leave the page and office site reachable. Ask the reader to identify the office, building and floor and open its official page. Record the blocking method and what happened, then remove the block. [Android remote debugging](https://developer.chrome.com/docs/devtools/remote-debugging) · [Request conditions](https://developer.chrome.com/docs/devtools/request-conditions)

計時任務結束後，在可上網的實體手機上重新開啟國際事務處卡片。例如以 Chrome DevTools 遠端檢查 Android 手機，停用快取，在 Request conditions 封鎖 `*ncu.nonarkara.org/assets/CampusMap-*.js` 和 `*ncu.nonarkara.org/data/campus.json*`，保持 DevTools 開啟並重新載入。確認該請求已被封鎖、地圖無法載入，但卡片頁與官方網站仍可連線。請讀者指出處室、建物與樓層，並開啟官方網頁。記下封鎖方法和結果，再解除封鎖。

## Offline PDF · 離線 PDF

Open the field card and save the PDF to the phone in the reader’s language. Disconnect both Wi-Fi and mobile data. Close the browser view and open the saved copy from Files or Downloads. Ask the reader to point out the three scene dates and distinguish the reference date from the comparisons, then point to the marked reference cell on the diagram.

以讀者習慣的語言開啟現勘卡，將 PDF 儲存到手機。關閉 Wi-Fi 和行動數據，關閉瀏覽器中的 PDF 頁面，再從「檔案」或「下載」開啟已儲存的檔案。請讀者指出三個影像日期，區分基準與比較日期，再指出圖上的參考網格。

**Answer key / 核對答案** Reference / 基準 2025-11-15. Comparisons / 比較 2026-11-05 and 2026-11-17. The dot marks the reference cell centre at 24.96896°N, 121.18982°E. Readers can point to the dot. / 圓點位於參考網格中心，座標為北緯 24.96896°、東經 121.18982°。指出圓點即可。

[English field card](https://ncu.nonarkara.org/?field=ndvi-1fg0ttv&lang=en) · [English PDF](https://ncu.nonarkara.org/field/ndvi-1fg0ttv/en.pdf) · [繁體中文現勘卡](https://ncu.nonarkara.org/?field=ndvi-1fg0ttv&lang=zh-Hant) · [繁體中文 PDF](https://ncu.nonarkara.org/field/ndvi-1fg0ttv/zh-Hant.pdf)

## Ground observation · 實地觀察

From a permitted vantage point, record Taiwan date and time, approximate observation location, visible ground conditions, visibility limits, and access restrictions. The reference cell identifies sampled ground. Use the location solely as a map reference. If you cannot see the patch, record that outcome. Describe what you see on the visit date. Leave the cause of the earlier NDVI change open unless there is supporting evidence. Include a photo only when publication is approved.

請從允許停留的位置，記錄臺灣日期與時間、觀察點的大致位置、可見地表狀況、能見範圍，以及通行限制。參考網格是取樣位置，僅供地圖定位。如看不到該區，請如實記錄。只描述到訪當日可見的情況。早期 NDVI 變化的原因須有證據才可判定。相片須經授權才可公開。

Return the completed [results sheet](campus-pilot-results.md). Mark unrun checks as pending and keep the earliest observed obstacle for each attempt.

請交回填妥的[紀錄表](campus-pilot-results.md)。尚未執行的項目請標記待測，並保留每次嘗試最早遇到的困難。
