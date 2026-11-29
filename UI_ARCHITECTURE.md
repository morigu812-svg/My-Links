# 画面コードの構成

## 共通ボタン
`buttons.css` に、文字・角丸・境界線・色・フォーカス・無効状態を集約しています。
ページ側の `--panel-2`、`--ink`、`--accent`、`--line` を使い、それぞれのテーマを維持します。
専用のレイヤーで既存の装飾ルールより優先させています。追加のボタン装飾は、このファイルで修正してください。

サイドバー、アイコン、ゲーム操作の固定幅・高さ・位置は元の定義を使います。
お気に入り・危険な操作・選択中・無効状態は共通ファイル内の用途別ルールで表します。
タッチでホバーを有効にしない既存の入力モード処理を利用します。

## 分離したページ
| HTML | 基本スタイル | メイン処理 |
| --- | --- | --- |
| admin.html | admin-page.css | admin-page.js |
| index.html | index-page.css | index-page.js |
| memos.html | memos-page.css | memos-page.js |

HTMLの最大のスタイルブロックと最大の通常スクリプトを、そのまま分離しました。
タグの位置、実行順、通常スクリプトとしてのグローバルスコープを維持しています。
ログイン・通信・保存・ゲームの処理を変更するリファクタリングは含めていません。
後から追加された個別機能のスタイルやスクリプトは、順序による依存を避けるため元の位置に残しています。

## 今回の確認
- 分離したCSS・JavaScriptが元の本文と完全一致すること。
- 元のタグを復元したHTMLが変更前と完全一致すること（共通CSSの参照追加を除く）。
- 通常JavaScriptと変更後HTML内の通常スクリプトの構文。
- 全対象ページの共通CSS参照と、階層に対応した相対パス。
- Service Workerのキャッシュ更新と、分離したファイルの事前キャッシュ追加。

ブラウザ接続と実行環境が利用できず、ログイン後の実操作・iPad実機の表示は未確認です。


## UI構造整理（refactor/ui-structure）

共通処理は `ui-qrcode.js`、`ui-page-guide.js`、`ui-viewport.js`、`ui-mobile-sidebar.js` に集約。既存のタグ位置・同期実行順・グローバルスコープを維持します。`ui-visitor-*.css` と `ui-admin-*.css` は隣接するCSSを順序のまま分離したものです。CSS宣言、通信、認証、データ保存、ゲーム処理は変更していません。相対URLの解決を変えないためルートに配置。今後は該当する機能のCSSを編集し、末尾の追加パッチを増やさない方針です。

事前キャッシュに新規ファイルを追加済み。利用規約フッターの修正（d01a48f）を維持して main へ統合。

### 分離したファイル

**index.html**

- `ui-visitor-terms.css` — lb-terms-simulation-style
- `ui-visitor-guide.css` — lc-page-guide-notes-style
- `ui-visitor-share.css` — lc-share-style
- `ui-qrcode.js`
- `ui-page-guide.js`
- `ui-viewport.js`
- `ui-visitor-finder.css` — desktop-rendering, visitor-admin-appearance, anonymous, lc-ui-refresh
- `ui-visitor-mobile.css` — anonymous, mobile-usability, mobile-sidebar-drawer
- `ui-mobile-sidebar.js`
- `ui-visitor-chat-and-status.css` — anonymous, visitor-chat-folder-style, anonymous, public-chat-main-layout, visitor-ban-style, anonymous, visitor-admin-consistency
- `ui-visitor-glass-final.css` — lb-page-horizontal-lock, lb-visitor-glass-polish

**admin.html**

- `ui-admin-history-card.css` — anonymous, visitor-visible-card-highlight
- `ui-admin-finder-chat.css` — link-core-folder-visual-fix, anonymous, anonymous, anonymous, anonymous, anonymous, staff-attachment-styles, click-history-readable-style, link-feed-privacy-note-style
- `ui-admin-settings.css` — anonymous, anonymous, anonymous, anonymous, anonymous, anonymous
- `ui-admin-guide-share.css` — anonymous, lc-page-guide-notes-style, lc-share-style
- `ui-qrcode.js`
- `ui-page-guide.js`
- `ui-viewport.js`
- `ui-admin-mobile.css` — desktop-rendering, mobile-usability, mobile-sidebar-drawer
- `ui-mobile-sidebar.js`
- `ui-admin-directory-history.css` — anonymous, click-history-readability, anonymous, anonymous, anonymous, anonymous, lc-sidebar-organize-style, lc-visitor-directory-style
- `ui-admin-navigation-final.css` — admin-navigation-refresh
- `ui-admin-auth.css` — admin-auth-refinement
- `ui-admin-terms.css` — lb-terms-simulation-style
