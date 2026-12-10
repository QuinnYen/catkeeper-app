<div align="center">

<img src="public/cat-logo.webp" alt="貓掌櫃 CatKeeper" width="104">

# 貓掌櫃 CatKeeper

**記帳、分帳、存錢、換匯，一個 App 搞定。**<br>
和朋友出去玩、一個人記日常，都用同一個入口。

[開啟網站](https://catkeeper.org) ・ [使用說明](https://catkeeper.org/learn/) ・ [專案文件](docs/README.md)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white&labelColor=black)
![Firebase](https://img.shields.io/badge/Firebase-12-FFCA28?logo=firebase&logoColor=white&labelColor=black)
![LINE LIFF](https://img.shields.io/badge/LINE_LIFF-2-06C755?logo=line&logoColor=white&labelColor=black)
![PWA](https://img.shields.io/badge/PWA-可加到主畫面-5A0FC8?logo=pwa&logoColor=white&labelColor=black)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/group-dark.webp">
  <img src="docs/images/readme/group-light.webp" alt="分帳群組：京都五日遊的消費明細與預算進度" width="560">
</picture>

</div>

---

## 四個入口

首頁就是四張卡片，各管一件事，資料互相連得起來。

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>分帳</h3>
      <p>建一個群組、傳邀請連結，朋友登入或只留個名字就能加入。分帳然後算出最少轉帳次數。</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/group-dark.webp">
        <img src="docs/images/readme/group-light.webp" alt="分帳群組畫面" width="100%">
      </picture>
    </td>
    <td width="50%" valign="top">
      <h3>記帳</h3>
      <p>月曆加當日明細，記收入、支出與轉帳。多個帳本、多個帳戶、多幣別，還有預算、固定收支與年度統計。</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/ledger-dark.webp">
        <img src="docs/images/readme/ledger-light.webp" alt="個人記帳月曆" width="100%">
      </picture>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>目標</h3>
      <p>為想買的東西或旅行設定金額與日期，記錄存款與提款，隨時看到進度與剩餘天數。</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/savings-dark.webp">
        <img src="docs/images/readme/savings-light.webp" alt="儲蓄目標進度與明細" width="100%">
      </picture>
    </td>
    <td width="50%" valign="top">
      <h3>匯率</h3>
      <p>旅行用的多列換算計算機，可加刷卡手續費與免稅。算完直接記進一趟「旅程」，不用再打一次。</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/fx-dark.webp">
        <img src="docs/images/readme/fx-light.webp" alt="匯率換算計算機" width="100%">
      </picture>
    </td>
  </tr>
</table>

## 分帳和記帳互通

和朋友分攤的花費，與自己的日常開銷，可以放在同一本帳裡看。

- **旅程**把匯率頁的花費、個人帳目與分帳群組串在一起：每趟旅程可自訂是否顯示或計入。
- 匯率頁的「設定」有**帳戶**分頁，和記帳的帳戶頁是同一份資料，旅程記帳前可以直接新增與檢查帳戶。
- 一次性工具：隱藏網址 `/fx/import-csv` 可把外部記帳 App 的 CSV 匯入旅程明細（見 `docs/specs/2026-12-07-p26-csv-import-backlog.md`），導完會整個移除。
- 帳本可以連結分帳群組，自動同步「我的分攤」，不用再記第二次。
- 群組可設定**固定項目**（每月房租、共同訂閱等支出與收入）：在編輯群組的「進階」分頁新增，成員開啟群組時自動補入，像一般帳目一樣計入餘額與統計，明細標示「固定」。
- 群組的總預算（可再依分類設上限，統計頁有預算分頁看進度）、帳本的分類預算都會在記帳時提醒，只提醒、不阻擋。

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/trips-dark.webp">
        <img src="docs/images/readme/trips-light.webp" alt="帳戶頁的旅程分頁，展開一趟旅程的帳目" width="100%">
      </picture>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/stats-dark.webp">
        <img src="docs/images/readme/stats-light.webp" alt="統計頁的分類占比與近六個月趨勢" width="100%">
      </picture>
    </td>
  </tr>
</table>

## 還有這些

- **29 種貨幣**，匯率自動換算；群組可設母國貨幣，顯示記帳當時約合多少。
- **繁體中文與英文**介面，**淺色與深色**主題。
- **加到手機主畫面**，從桌面圖示開啟就是全螢幕。
- **匯出 CSV**、完整備份與還原。
- **LINE 內開啟**（LIFF），也能用 Google 帳號從瀏覽器登入；兩邊的資料可以合併成一個帳號。

## 設計上的堅持

- **你的記帳只有你看得到。** 個人帳本、帳戶、目標都限本人讀寫；收款方式要在同一個群組裡才查得到。
- **不想登入的朋友也能參與。** 用訪客名字加入群組，之後可以認領成自己的帳號。
- **原始碼公開。** 以 AGPL-3.0 授權。

## 想深入了解

細節都在 `docs/`，完整分類見 [文件索引](docs/README.md)。

| 想知道 | 看這裡 |
|---|---|
| 個人記帳怎麼運作 | [個人記帳](docs/guides/personal-ledger.md) |
| 資料怎麼存、誰能讀寫 | [資料模型](docs/guides/data-model.md)、[安全與維運](docs/guides/operations.md) |
| 專案結構與技術棧 | [專案結構](docs/guides/architecture.md) |
| 登入、訪客與帳號合併 | [身分與訪客](docs/guides/identity-and-guests.md) |
| 多幣別與匯率 | [貨幣與匯率](docs/guides/currency.md) |
| 啟動速度怎麼顧 | [啟動速度](docs/guides/startup-performance.md) |
| 本機開發、環境變數與部署 | [專案結構](docs/guides/architecture.md#本機開發與部署) |

## 授權

Copyright (C) 2026 Quinn Yen

本專案以 [GNU Affero General Public License v3.0](LICENSE)（AGPL-3.0-only）授權。你可以自由閱讀、使用與修改；若修改後架設成網路服務供他人使用，必須依授權條款向使用者公開修改後的完整原始碼。
