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
