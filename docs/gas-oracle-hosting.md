# GAS 公開入口と Oracle 配信（既存バックエンド維持）

このブランチは元の main のコードを基準に、既存の GAS、Sheets、Supabase を変更せず Oracle に静的本体を置く構成を試す。SQLite への切替は含まない。

## 公開入口

- 既存 GAS プロジェクトに `OraclePortal.html` を追加し、`Code.gs` の doGet の先頭にある mode=portal 分岐と `bridge.html` の変更を反映する。元のパスワード・プロパティ・他の関数を変更しない。既存の GAS デプロイを直ちに置き換えず、新しい検証用バージョンで確認する。
- GAS の `/exec?mode=portal` が固定の `https://linkbase.freemyip.com/` を iframe で表示する。既存の default, bridge, miniRanking, emojiBroadcast の動作は維持する。GAS ページがブラウザ上で表示を包む構成であり、Oracle の HTML・画像などを GAS サーバーが代理取得する方式ではない。利用者のブラウザが Oracle の HTTPS にアクセスできる必要がある。組織のネットワークポリシーに従い、アクセスが許可されている環境で利用する。
- ネストしたブリッジは Oracle の固定 HTTPS origin からの実際の祖先フレームだけを受け付ける。既存のメソッド許可リストと他の origin のトップフレーム限定を維持する。公開前に実際の GAS 外側とサンドボックスの origin を確認し、Oracle 配信サーバーの HTML 応答に `Content-Security-Policy: frame-ancestors 'self' https://script.google.com [確認済みのGASサンドボックスorigin]` 相当の正確な許可リストを設定する。プレースホルダーをそのまま設定しない。第三者のフレーミングを拒否する。既存の GAS ポータルは既定の X-Frame-Options を使い、ALLOWALL に変更しない。
- 本体の既存 GAS URL、Supabase の接続先・認証、`/chat-api/` の既存中継設定をそのまま維持する。新規の任意URLプロキシやSQL経路は追加しない。

## 公開前の確認

`npm run build` で生成された dist のみを、管理者が準備した Oracle HTTPS 配信先へ配置する。Code.gs、OraclePortal.html、ソースリポジトリや設定を静的公開しない。既存の本番 GAS バックエンドと同一の URL がフロントエンドに設定されているか確認する。

PC と iPad で既存の利用者・管理者・監査ログイン、メモ、チャット、添付、通知、アンケート、ゲーム、音楽、再読み込み、別ウィンドウ、ログアウトを実際に試す。異なるトップレベルサイトの iframe では Safari のストレージ制限により、再ログインやブラウザ識別情報の正規の復旧が必要な場合がある。既存のセキュリティチェックを無効化しない。現在の main で既に失敗している回帰テストは別途確認する。

検証が完了するまで Render や従来の GAS を停止しない。最終切替は承認後。GitHub での変更と自動テストは、実際の GAS バージョンのデプロイや Oracle の HTTPS・CSP・ネットワーク・実機動作を証明するものではない。
