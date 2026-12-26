# LINK BASE 開発・運用ガイド

[利用者向けの紹介](../README.md) ｜ [機能別ファイル一覧](files.md) ｜ [自動テストの定義](../.github/workflows/regression.yml)

## 変更する場所を探す

| 変更したいこと | 最初に読むファイル | 確認するテスト |
| --- | --- | --- |
| 利用者のログイン・お気に入り | [index-page.js](../index-page.js) | [画面状態](../tests/app-state-regressions.cjs)・[認証復元](../tests/session-recovery.cjs) |
| 管理画面・利用者プロフィール | [admin-page.js](../admin-page.js) | [プロフィール](../tests/visitor-profile.cjs) |
| 最高管理者画面・ブラウザ連携 | [admin-audit.js](../admin-audit.js)・[admin-browser-access.js](../admin-browser-access.js) | [連携](../tests/linked-audit-client.cjs) |
| 左右のパネル・スマホ表示 | [right-site-panel.css](../right-site-panel.css)・[sidebar-resize.js](../sidebar-resize.js) | [実画面の幅](../tests/browser/sidebar-width.cjs) |
| お知らせ・アンケート | [broadcasts.js](../broadcasts.js) | [配信・音楽](../tests/bgm-notices.cjs) |
| リンクカードの画像 | [site-thumbnails.js](../site-thumbnails.js)・[thumbnail-editor.js](../thumbnail-editor.js) | [画像サイズ](../tests/thumbnail-budget.cjs) |
| 公開対象とキャッシュ | [build-public.cjs](../scripts/build-public.cjs)・[sw.js](../sw.js) | [公開範囲](../tests/public-build.cjs) |

## 画面からデータまで

1. [利用者](../index.html)・[管理者](../admin.html)・[最高管理者](../admin-audit.html)の各HTMLで、読み込むCSSとスクリプトを確認します。ページ固有の処理は対応するJSにあり、共通機能は複数の画面から使われます。
2. Google Apps Script（GAS）へのリクエストは、ページ側の呼び出し元から [bridge.html](../bridge.html) を経由して [Code.gs](../Code.gs) の関数へたどります。権限を変更する場合はサーバー側の判定も確認します。
3. チャットなど外部サービスを使う機能は [Supabase](../supabase/) と [SQL](../sql/) も確認します。秘密鍵やパスワードをフロントエンドや文書に書き込まないでください。

## 変更を確認する

リポジトリ直下で Node.js 22 を使います。まず変更箇所に近いテストを単独で実行し、次に全体を確認します。

```sh
node tests/app-state-regressions.cjs
npm test
npm run build
```

ブラウザテストに必要な依存関係は、GitHub Actions と同じバージョンを使います。以下は Ubuntu での手順です。

```sh
npm install --no-save --package-lock=false playwright@1.56.1 axe-core@4.10.3
npx playwright install --with-deps chromium
npm run test:browser
```

[テスト実行スクリプト](../scripts/run-tests.cjs) は通常の回帰テストとブラウザテストを別々に実行します。認証済みの本番環境や iPad の Safari でしか確認できない操作は、実機でも確認してください。

## 公開前のチェック

- JS・CSSを更新したら、読み込み元のHTMLと [sw.js](../sw.js) のバージョン付きURLを照合します。複数画面で別バージョンを使っている場合は両方を確認してください。
- ルートのファイルを移すときは相対URL、動的読み込み、テストの参照先、静的ビルドの対象を確認します。新しいフォルダは自動で配信対象になるとは限りません。
- [GitHub Pages](../.github/workflows/jekyll-gh-pages.yml) はリポジトリ直下からJekyllでビルドします。静的ビルドと公開は別の処理なので、[Actions](https://github.com/morigu812-svg/My-Links/actions) で両方の結果を確認します。
- GASの変更はGitHubへの反映だけでは公開されません。[設定の更新手順](CONFIGURATION-UPDATE.md) を確認します。

## 分野別資料

- **設計**　[プロダクト方針](design/PRODUCT.md)・[デザイン規則](design/DESIGN.md)
- **認証と権限**　[公開範囲と管理者引き継ぎ](operations/PUBLICATION-AND-ADMIN-LOGIN.md)・[利用者の識別情報復旧](operations/VISITOR-IDENTITY-RECOVERY.md)・[最高管理者連携](LINKED-AUDIT-ACCESS.md)
- **運用**　[管理者アクティビティ](operations/ADMIN-ACTIVITY-AUDIT.md)・[セキュリティ検知](operations/SECURITY-DETECTION.md)・[メンテナンス](MAINTENANCE-TEST.md)
- **外部連携**　[サービス運用](EXTERNAL-SERVICES-OPERATIONS.md)・[チャット通知](CHAT-PUSH.md)・[ルーティング](../routing/README.md)
- **ゲーム**　[ゲームの構成](../virtual/README.md)・[ランキング](mini-games-ranking/README.md)
- **過去の資料**　[旧README](archive/README-before-2026-12-26.md)・[サムネイル導入時の記録](archive/THUMBNAIL-UPDATE-2026-12-01.md)
