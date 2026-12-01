# サムネイル追加・編集機能（2026年12月1日）
現在のLinks一覧104件と既存のID別サムネイル定義を照合。一般サイトの未設定28件のうち、内容を確認できた10件に新規生成画像を追加した。
ページ本文とブラウザで確認した機能・配色をもとに作成。実画面のスクリーンショットではなく紹介用イラスト。

## 今回追加
- WdTube（https://wdtube-8j2fcih5.manus.space/）
- laptubeの進化版（https://siatube-yzmbm9xp.manus.space/）
- lapTube（https://siatube-dnuswgbs.manus.space/）
- ゲーム集　まじおすすめ（https://unitywebglplayer.onrender.com/?utm_source=chatgpt.com）
- ？（https://triogames-fcvp4u4s.manus.space/）
- チャットサイト（12/1から）（https://openchat-hkxtnemr.manus.space/）
- 12/1 から（https://opencodeshare-mpdsksh6.manus.space/）
- oimo（https://oimo.io/works）
- zounoashi-ゲーム（https://www.zounoashi.com/）
- ?（https://sutememail-chnn2rbj.manus.space/）

## 保留
残る一般サイト18件は、認証、アクセス不可、本文を確認できない状態等のため推測画像を割り当てていない。
PiliAppは検索取得で本文を読めたがブラウザではSite Unavailable。Safe URL Preview Boardはサインインが必要。
以前のGoogleドメインのアクセス拒否記録は解除していない。成人向け3件は対象外。
oimo.ioはWorks本文で猫プリン、まりも、水滴・泡等の物理シミュレーションを確認した。ブラウザではヘッダーのみ表示。

## 追加・編集画面
画像ファイル（JPEG/PNG/WebP、入力12 MiB以下）またはHTTPS画像URL、プレビュー、選択解除に対応。
ファイルは保存時に最大1280ピクセルのJPEGへ縮小し、管理者認証付きGAS経由でGitHubに保存する。
内容のSHA-256をファイル名に使い再試行による重複を防ぐ。リンク保存に失敗した場合も選択内容と保存済み画像のURLを保持する。
新しいサムネイルURLはLinksの末尾に追加する「サムネイルURL」列で永続化。既存のID別画像はフォールバックとして維持し、ゴミ箱・復元も列を保持する。
管理者画面・利用者画面の両方へ反映。GASが旧版ならサムネイル入力を無効にして更新案内を表示し、他の編集は利用できる。

## 有効化
1. リポジトリのCode.gsとbridge.htmlをGASへ反映し、既存Webアプリのデプロイを新バージョンへ更新する。
2. ファイル保存用のスクリプトプロパティLINK_BASE_THUMBNAIL_GITHUB_TOKENを設定する。既存LINK_BASE_BGM_GITHUB_TOKENがあれば再利用する。
3. トークンはMy-LinksのContents書き込みに対応していること。フロントエンドへは返さない。画像URLだけの設定にはトークン不要。

## 検証
JS/GAS構文検証。旧列構成の読み込み、URL保存・解除・未指定時の既存値維持、不正URL、未認証の画像アップロード、画像形式チェックを確認。
実運用のGAS更新と管理者ログイン後のアップロード確認は別途必要。
