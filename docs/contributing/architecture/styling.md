# Styling

How a screen gets its look: the tokens, the theme, the components and the
checks. The rules behind this page are [mobile first](../../principles/mobile-first.md),
[tokens for every visual value](../../principles/design-tokens.md) and
[compositor-only motion](../../principles/compositor-only-motion.md).
Tailwind is the only styling tool.

## Where each decision lives

| Decision                                       | Owner                                        |
| ---------------------------------------------- | -------------------------------------------- |
| The role names and the theme axes              | The template. This page lists them           |
| The value of each role                         | The project theme, in the token file         |
| The look of a component beyond its role values | The component source, which the project owns |
| Layout of a screen                             | The screen, from components and roles        |

## Platforms

| Platform       | Framework                      | Styling                          |
| -------------- | ------------------------------ | -------------------------------- |
| Web only       | Vite, or Next for public pages | Tailwind v4, configured in CSS   |
| Web and native | One with Expo and React Native | NativeWind 5 with Tailwind 4.3.3 |

The template ships the native row. `apps/app` uses One with Expo and React Native.
It styles with NativeWind 5 and Tailwind 4.3.3, on the web, iOS and Android. The
kickoff profile picks the row. See [client profiles](./client.md#profiles).

## Roles

These names are the same in every project. A project sets their values. It
adds a role only when no role fits, and adds it here in the same change.

| Group   | Roles                                                                                                           | Class                      |
| ------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Surface | `bg`, `surface`, `surface-raised`, `table-head`, `overlay`, `hover`, `press`, `selected`                        | `bg-surface`               |
| Text    | `fg`, `fg-muted`, `fg-subtle`, `on-accent`, `info-fg`, `success-fg`, `warning-fg`, `error-fg`                   | `text-fg-muted`            |
| Line    | `line`, `line-subtle`, `line-strong`, `focus`                                                                   | `border-line`              |
| Intent  | `accent`, `accent-hover`, `danger`, `info-tint`, `success-tint`, `warning-tint`, `error-tint`                   | `text-danger`              |
| Type    | `font-sans`, `font-mono`, `text-micro`, `text-caption`, `text-label`, `text-body`, `text-title`, `text-heading` | `text-body`                |
| Shape   | `radius-control`, `radius-surface`, `radius-pill`, `shadow-raised`, `shadow-overlay`                            | `rounded-control`          |
| Space   | `spacing`: one 4 px step                                                                                        | `p-4`                      |
| Layout  | `breakpoint-desktop`, and the container sizes `sm` to `xl`, `4xl`, `6xl`                                        | `@md:flex-row`             |
| Speed   | `speed-instant`, `speed-quick`, `speed-fade-out`, `speed-regular`, `speed-slow`                                 | `duration-(--speed-quick)` |

A status color goes on the value or the label. Its `-subtle` fill carries soft
emphasis. A status color never fills a large area. Each size is in px, because
React Native reads `rem` as 14 px.

## Theme

| Axis   | Values                    | Owner                               |
| ------ | ------------------------- | ----------------------------------- |
| Scheme | `light`, `dark`, system   | The template: each project has both |
| Other  | Such as density or accent | The project                         |

The boot script in `apps/app/lib/boot-script.ts` reads the scheme from device
storage and sets the `dark` class on `<html>` before the first paint. See
[fast first load](../../principles/fast-first-load.md). The token file sets
each role under `:root` and again under `.dark`. Native follows the scheme of
the device.

### The project theme

The theme follows the Linear design system. The dark scheme takes the Linear
tokens. Linear has no light palette, so the light scheme keeps the Linear hue
on light surfaces. The token file holds each value. This table copies it, and
the token file wins when the two differ.

| Role             | Light     | Dark      |
| ---------------- | --------- | --------- |
| `bg`             | `#f9fafb` | `#08090a` |
| `surface`        | `#fff`    | `#0d0e11` |
| `surface-raised` | `#fff`    | `#16171b` |
| `hover`          | `#eff0f3` | `#1d1e22` |
| `press`          | `#e5e6ea` | `#24262b` |
| `selected`       | `#e9ebef` | `#16171b` |
| `fg`             | `#14161b` | `#f7f8f8` |
| `fg-muted`       | `#5a5d66` | `#9b9eab` |
| `fg-subtle`      | `#656875` | `#868798` |
| `on-accent`      | `#fff`    | `#fff`    |
| `line`           | `#dddee1` | `#24262b` |
| `line-strong`    | `#828690` | `#656972` |
| `focus`          | `#505ac8` | `#5e6ad2` |
| `accent`         | `#505ac8` | `#5e6ad2` |
| `accent-hover`   | `#444ab8` | `#525dbd` |
| `danger`         | `#c92324` | `#f3625d` |
| `table-head`     | `#f4f5f7` | `#15161a` |
| `info-tint`      | `#eef0fc` | `#1d2038` |
| `info-fg`        | `#3b44a8` | `#cad3ff` |
| `success-tint`   | `#e6f6ef` | `#0b2620` |
| `success-fg`     | `#0b6b49` | `#83efc3` |
| `warning-tint`   | `#fef1e6` | `#341c0e` |
| `warning-fg`     | `#9a3e00` | `#ffc7b5` |
| `error-tint`     | `#fdecec` | `#3a1416` |
| `error-fg`       | `#a61b1b` | `#ffc6c0` |

In each scheme, `fg`, `fg-muted` and `fg-subtle` reach 4.5:1 on `bg` and on
`surface`. The label on `accent` and on `accent-hover` reaches 4.5:1 too.
`line-strong` reaches 3:1 on `surface`. In the dark scheme, `accent-hover` is
darker than `accent`, because a lighter fill drops the label under 4.5:1.

`radius-control` is 6 px and `radius-surface` is 8 px. The speeds are 120 ms,
160 ms and 220 ms, on the curve `cubic-bezier(0.25, 0.46, 0.45, 0.94)`.

- **Font.** The theme uses the system font of each platform. Linear uses
  Inter, which needs a font file that the project serves. No font file is
  chosen yet.
- **Shadows.** A fill or a `line` edge separates two surfaces. `shadow-raised`
  is a faint shadow under a list, on the web only. `shadow-focus` draws the
  focus ring. Native has no shadow, because iOS draws a small shadow wrong.
- **First visit.** A first visit on the web is dark, whatever the scheme of
  the system. A scheme in device storage wins. The root HTML carries the
  `dark` class, so a page that runs no script is dark too. Native follows the scheme of
  the device, because its style build reads `.dark` as the dark color scheme.
  The app has no control that changes the scheme.
- **Other axes.** The theme has no axis beyond the scheme.

## One set of classes for web and native

Components are React Native components with Tailwind classes.
`packages/app-build` gives them a `className` prop, and it compiles the classes
for native. No class has an opacity modifier, and no token mixes colors. The
native style compile stops at one, which `packages/app-build/runtime/native-styles.test.ts`
checks. A file with a `.native.tsx` suffix replaces its twin on a device.

## Rules

- Apps and features import UI only from the design system. They never import
  the upstream component kit. See [import boundaries](../import-boundaries.md).
- One component goes in one file. Variants cover legitimate variation, so the
  design system has one `Button` and one `Card`.
- A pattern that appears in a third screen moves into the design system.
- Each screen has one primary action. Secondary and tertiary actions look
  quieter.
- Each interactive element shows a focus ring in the `focus` role.
- Contrast meets WCAG AA in both schemes.

## Checks

| Rule                                                | Check                                                           |
| --------------------------------------------------- | --------------------------------------------------------------- |
| No layout property animates                         | `lint`: `no-low-performance-animation-properties`               |
| No duration literal in CSS                          | `lint`: `declaration-property-value-disallowed-list`            |
| No speed token longer than 350 ms                   | `lint`: `declaration-property-value-allowed-list`               |
| No default Tailwind color, font or radius           | The theme starts with `--*: initial`, so the class has no style |
| No arbitrary value in a class                       | `lint`: `repo-classes/no-arbitrary-values`                      |
| No duration or delay class outside the speed tokens | `lint`: `repo-classes/speed-tokens-only`                        |
| No `transition-all`                                 | `lint`: `repo-classes/no-transition-all`                        |
| No `dark:` variant                                  | `lint`: `repo-classes/no-dark-variant`                          |

The [CSS lint](../setup/lint-rules.md#css) and the
[Tailwind class lint](../setup/lint-rules.md#tailwind-classes) run the lint
rules.

## Add a role

1. Check the roles above. Use one that fits, even if its name is not perfect.
2. Add the role to this page.
3. Set its value for each scheme in the token file, and map it in `@theme`.

## Add a component

1. Look for a component that covers it with a new variant.
2. Write the component in the design system. Style it with roles only.
3. Size it from its container. See [mobile first](../../principles/mobile-first.md).
4. Take screenshots at the three widths, in both schemes.

## Design proposals

A design proposal is for when the owner asks for options. It shows
today's screen next to 2 or 3 directions, built from the components and roles
on this page. It renders in the app at phone and desktop widths. The owner
picks one direction, and the build PRs follow it. See the
[design-proposal](../../../.agents/skills/design-proposal/SKILL.md) skill.
The records live in `docs/design/proposals/`.

## What to read when changing it

- `packages/design-system/ui/theme.css`: the tokens and the theme
- `apps/app/global.css`: the Tailwind entry CSS
- `packages/app-build/runtime/native-styles.ts`: the native class compile
- `packages/design-system/ui/`: the components

- [Client performance](./client-performance.md)
- [Lint and format rules](../setup/lint-rules.md)
