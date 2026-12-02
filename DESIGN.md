# LINK BASE design system

## Direction
macOS Finder-inspired working environment. Quiet utility, compact hierarchy, precise alignment and restrained materials. Refine the incumbent visual identity rather than replace it.

## Material and theme
Standard uses deep slate, readable cool-toned text and a subdued blue selection. Night mode uses neutral near-black surfaces. Liquid Glass uses existing --lg-* tokens and wallpapers; translucency belongs to windows and navigation, not every control. Dialogs and mobile drawers remain readable. Avoid colored glow, decorative reflections and routine gradients. Keep semantic danger, online indicators, traffic lights, game artwork and game-board colors.

## Typography and space
Retain the existing Japanese-capable system font stack. Editable controls on phones use 16px to avoid Safari focus zoom. Prefer 4/8/12/16/24px spacing, 8–12px control radii and 12–16px card radii. Preserve distinctive Finder window radii.

## Interaction
Selection is one tinted surface, distinct from a keyboard-focus indicator. Focus uses an opaque 2px inset outline without glow. Search highlights its wrapper once. Preserve button states, disabled/loading indicators, gestures, and native game controls.

## Layout
Main navigation breakpoint: 760px. Preserve desktop/tablet sidebar geometry. At narrow phone widths stack game catalogue cards; arrange music actions below long titles. Scroll long dialogs and data tables locally.

## Motion
Prefer restrained color transitions. Loading placeholders use quiet shimmer and a static reduced-motion alternative.

## Maintenance
Change the owning stylesheet and consolidate shared rules. Preserve HTML IDs, handlers, application scripts and data attributes. Update stylesheet references and service-worker caches together.

## Navigation and ranking presentation
Static navigation uses an 18px outline icon, separately wrapping label and trailing badge. Dynamic folder/count indicators retain their meaning; personalization labels exclude decoration and counts, without changing stored keys. Keep compact settings rows and long text inside the local scroll region. Ranking menus retain their shadow root and all actions. The first three records receive metallic accents determined by their actual server rank (including ties); all returned rows remain in the full table. The first record is emphasized by size, not an invented rank. The glass theme uses a restrained translucent panel with an opaque reduced-transparency fallback. Show clear loading, empty and error states. Never interpolate a player's name into HTML; never change score or ranking order for presentation.

## 画面を横断する仕上げ基準（2026-12-02）
対象は Operate（リンク、チャット、音楽、設定、管理、ゲーム選択）と Read（説明、規約、お知らせ）。Finder の信号機・フォルダー・サイドバーを保ち、ゲーム作品内の表現はその作品の文脈を優先する。

- ウィンドウの横幅は画面幅へ追従。利用者だけに最大 1240px の上限を置かない。入力フォームと説明文には局所的な読み幅を残す。
- ツールバーは信号機、名前・状態、操作、検索の独立した領域。760px 以下では検索を次の行へ移す。名前が長くても操作を押し出さない。
- 補助文も通常文字は 4.5:1 以上を目標にする。明るいログイン面では濃い補助色を使う。
- タッチ操作のボタンは 44px 以上を目標にする。PCの密度やゲーム操作面に一律のサイズ変更をかけない。
- フォーカスは輪郭ひとつ。入力欄の発光、カードの色つきハロー、装飾だけの見出し上ラベルを増やさない。
- 送信など主要操作は単色で区別。危険・選択・無効・再生中の意味は残す。
- カスタムの説明・共有モーダルは背景を inert にし、Tab 循環、Escape、開いたボタンへのフォーカス復帰を備える。元から inert の状態は閉じても維持する。
- 検証は320pxのスマホから1920pxのPC、iPadの縦横、標準・暗所・Liquid Glass、長い日本語・空・読込・エラーを含める。Chromium の模擬画面を Safari 実機の確認と呼ばない。

## Message context interaction
The existing message ellipsis stays beside its bubble; the active room menu belongs at the trailing edge of the room title, and the compose menu sits to the left of the input on the same baseline as Send. Do not add another visible action trigger to each message.

A held message and its actions share an anchored presentation. Begin subtle press feedback after 110 ms; activate at 460 ms, lifting a non-interactive preview into the available viewport space. Reveal a compact icon grid beneath it and a separate six-emoji reaction row. Use 190 ms for preview movement, 180 ms for menu appearance and 130 ms for dismissal. These are LINK BASE tuning values, not timings published by LINE. Reduce motion removes scaling and transition delays. Cancel the hold on movement, pointer cancellation or window blur. Restore the original controls, focus and body scrolling on dismissal.

Use the `linkbase-controls` layer in buttons.css for the icon-cell exceptions; adding more unlayered `!important` selectors cannot override layered important controls. Keep a single readable surface and short labels, preserve full accessible names and real action handlers, and keep the menu inside the visual viewport during resize/keyboard changes.
