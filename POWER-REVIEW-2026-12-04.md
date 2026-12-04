# 待機中の負荷軽減（2026-12-04）

対象は test。基準は 0fbd49194c79f08f92fb6778545b8be039eeecb6（main の 5b85b0c と同一内容）。main は変更しない。

## 変更

- toolbar-search.js：時計・件数などのテキスト更新では、検索中または画面見出しの更新時のみ検索を再評価する。パネルの追加・削除・表示状態の変更は引き続き監視する。空の検索では行の列挙を省略し、非表示タブでは更新を予約しない。復帰時は再評価する。
- bgm.js：閉じていて再生もしていない利用者用プレーヤーの30秒ごとのカタログ取得を停止する（管理者の「聴く」も同じプレーヤー）。初回取得、開いた直後の取得、表示中の定期取得、再生中の公開状態確認は維持する。再生位置のDOM更新はプレーヤーとタブの表示中だけ行い、同じ文字列・値を繰り返し書かない。開いた際に即時追従する。音声そのものは停止しない。
- broadcasts.js：未ログイン時の20秒タイマーで空のお知らせ領域を書き直さない。ログイン変更の監視とログイン済みの通知更新間隔は維持する。
- index/admin/admin-audit の読み込みURLと Service Worker のキャッシュ版を更新する。既存の起動失敗からの回復処理を維持する。

認証・権限・DB・GAS・チャット通信・ゲームの更新ループは変更しない。豪華モードや季節演出の設定も維持する。前回の不具合を踏まえ、リンク描画やゲームの物理処理の書き換えは行わない。

## 比較検証

`tests/browser/power-idle.cjs` は実際のモジュールと Chromium のDOMを使い、ネットワークと音声のみを固定応答に置き換える。基準版と変更版に同じ負荷をかけた。

| 条件 | 基準版 | 変更版 |
| --- | ---: | ---: |
| 105メッセージ表示・空検索で時計を12回更新：検索行の列挙 | 12回 | 0回 |
| 同条件：検索処理の getComputedStyle 呼び出し | 48回 | 0回 |
| 閉じた停止中の音楽画面で30秒タイマーを4回実行：カタログ取得 | 4回 | 0回 |
| 表示中に同じ時刻の timeupdate を12回送信：時計テキストの変更 | 12回 | 0回 |
| 未ログインでお知らせタイマーを4回実行：通知領域の変更 | 4回 | 0回 |

同テストで、検索の絞り込み・検索中のメッセージ変更への追従・検索解除・画面切替・音楽画面を開いた直後と表示中の取得・非表示再生中の公開状態確認・非表示タブでのDOM更新停止・再表示時の時計追従・ログアウト時の再生停止・ログイン後のお知らせ取得と定期更新を確認した。

既存 `tests/browser/startup-recovery.cjs` で通常起動、bgm/broadcasts/補助スクリプト取得失敗、再接続、ログイン→リンク表示、二重初期化防止を確認。

関連の自動検証（toolbar-search-regressions、music-lifecycle-regressions、broadcast-response-races、startup-cache、app-state-regressions）は全11件成功。chat-session-regressions、attachments-cache-regressions、admin-audit-bridge も成功。構文検査と差分の空白検査も実施。

## 限界

比較値は固定条件下の処理回数であり、バッテリー消費率ではない。実機iPad/Safariでの消費電力、学校回線・実アカウントでの操作、Renderへのデプロイ完了は未確認。継続的なゲーム描画や有効化した季節演出などの負荷は残る。以前から失敗しているテストを含む全テスト一式の成功は主張しない。

実行例：

```sh
CHROME_EXECUTABLE=/path/to/chromium POWER_BASELINE_REF=0fbd491 node tests/browser/power-idle.cjs
CHROME_EXECUTABLE=/path/to/chromium node tests/browser/startup-recovery.cjs
node --test tests/toolbar-search-regressions.cjs tests/music-lifecycle-regressions.cjs tests/broadcast-response-races.cjs tests/startup-cache.cjs tests/app-state-regressions.cjs
```
