# LINK BASE (My-Links)

## Platform
web

既存の Google Apps Script ブリッジを使う Web アプリ。主な利用環境は学校の iPad、iPhone、PC。

## Users and jobs
Visitors browse and search permitted links, use public and personal chat, listen to music, read announcements and answer surveys. Administrators manage links, publication rules, users, logs, settings, announcements and music. LINK BASE GAMES provides a catalogue and independent game experiences.

## Product principles
- Fast, familiar Finder-style navigation; prioritize content and direct actions.
- Preserve existing features, identifiers, permissions, session checks, data flows and server contracts.
- Preserve standard, night and Liquid Glass themes and all wallpapers.
- Drawer navigation at up to 760 CSS pixels; desktop-style two columns above 760px.
- Support Japanese text, long titles, keyboard navigation and touch.
- Do not require new services or transmit project data to design tools.

## Success criteria
Focus is visible without glow, small-screen actions remain accessible, hidden content remains hidden, motion preferences are respected and design-only changes do not alter authentication or storage.

## 今回の品質基準（2026-12-02）
- 作業・公開先は test のみ。main の変更や、認証・権限・DB/API 契約の変更は行わない。
- 利用者のリンクウィンドウは管理者と同じく横幅を活用し、ログインカードは読みやすい幅を保つ。
- 電源の弱い端末でも、入力中の発光や装飾アニメーションを増やさない。
- キーボードで説明・共有を開き、背景へ移動せず、閉じて元の操作へ戻れる。
- ゲームの盤面、スコア、操作ルール、ランキング、音楽の再生方式をデザイン作業で変えない。
- 実データへのアクセスを伴う検証と、通信を遮断した HTML/CSS・UI 検証を報告で区別する。
