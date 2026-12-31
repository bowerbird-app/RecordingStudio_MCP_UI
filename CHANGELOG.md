# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.16.0] - 2026-12-31

### Changed
- Development and test GitHub pins moved to the current latest tags. Runtime gemspec floors are unchanged (`recording_studio` `>= 7.0, < 8.0`, `rails` `~> 8.1.0`, `view_component` `>= 3.0`). No runtime dependency change.
- Root: Recording Studio `v7.7.1` → `v7.17.0`, FlatPack `v0.1.378` → `v0.5.42`.
- Dummy: Recording Studio `v7.7.1` → `v7.17.0`, Accessible `v0.54.0` → `v0.70.0`, Admin `v2.19.0` → `v2.34.1`, API `v1.15.0` → `v1.33.0`, MCP `v0.37.1` → `v0.58.0`, Oauth `v0.25.0` → `v0.30.0`, Users `v0.36.0` → `v0.59.0`, Attachable `v0.32.1` → `v0.49.2`, Metrics `v0.9.1` → `v0.11.1`, Trashable `v1.2.0` → `v1.3.4`, Cache `v0.7.0` → `v0.10.0`, Logs `v0.8.1` → `v0.9.0`, Site Settings `v0.6.0` → `v0.7.1`, Moveable `v6.0.1` → `v6.1.1`, Icons `v0.4.1` → `v0.5.0`, Root Switchable `v0.16.0` → `v0.22.1`, FlatPack `v0.1.378` → `v0.5.42`. Dummy now also pins Orderable `v0.12.4` because Admin `v2.34.1` depends on it.
- Git pins now use `~> major.minor` with the GitHub tag.
- Security: lockfile-only dependency updates (action_text-trix 2.1.21, bootsnap 1.27.1, crass 1.0.10, jwt 3.6.0, kamal 2.13.0, nokogiri 1.20.0, omniauth 2.4.3, rdoc 8.2.0, simplecov 1.3.3).
- Dummy host: install MCP 0.57 event-delivery tables and MCP 0.58 usage-log error columns, plus Attachable 0.49 rights confirmation and slot. Drop the removed API `api_management_authorization_required` setting.

### Upgrade notes
- No register, package, CSP, or auth change. Hosts that already satisfy the gemspec floors can bump this gem without changing their Recording Studio or FlatPack pins.

## [0.15.3] - 2026-12-10

### Fixed
- `register_flatpack_controllers!` skips a FlatPack controller when the file itself, or one relative import, uses a blocked package — static `from` or dynamic `import()`, single or double quotes. TipTap (`@tiptap/...`), ApexCharts, and the Google Charts loader stay out of the generated widget entrypoint so host esbuild does not need those npm packages.

### Upgrade notes
- No register, package, CSP, or auth change. `register_flatpack_controllers` still defaults to on. Rebuild the widget IIFE after upgrade so the entrypoint no longer imports `flat-pack--tiptap`.

## [0.15.2] - 2026-12-10

### Added
- Gems and hosts register Stimulus controllers with `RecordingStudio::MCP_UI.register_controller(identifier, path:)`. `find_controller` and `list_controllers` read that in-memory registry. Tests call `reset_controller_registry!`.
- `bin/rails recording_studio_mcp_ui:widgets:entrypoint` calls `write_widget_entrypoint!` to write `app/javascript/mcp_ui_widgets.js` (configurable via `widget_entrypoint_path`, which must resolve under `Rails.root`) from the registry. The file is generated. Git-ignore it. Run the task before esbuild. `widget_script_path` still points at the built IIFE.
- When `FlatPack::Engine` is present, `register_flatpack_controllers!` registers FlatPack controllers from the installed gem paths unless `register_flatpack_controllers` is false. Hosts can still register extra controllers with the same call.

### Upgrade notes
- Stop committing a hand-written `app/javascript/mcp_ui_widgets.js`. Register controllers from `to_prepare`, ignore the generated entrypoint, and run `recording_studio_mcp_ui:widgets:entrypoint` before your widget esbuild.
- Gem-owned controllers should import with relative paths so esbuild can follow the absolute entrypoint imports without a per-gem alias.
- FlatPack controllers still import `flat_pack/...` and `controllers/flat_pack/...` specifiers. Keep those two esbuild aliases until FlatPack uses relative imports. TipTap and chart controllers are not auto-registered (they need npm packages the MCP sandbox cannot load).

## [0.15.1] - 2026-12-10

### Added
- After a `data-mcp-form` tool call settles, boot dispatches a bubbling `CustomEvent` on the form: `mcp-ui:form-success` with `detail: { tool, result }` once the result has been applied, or `mcp-ui:form-error` with `detail: { tool, error }` once the visible error has been shown. `tool` is the form's `data-mcp-form` value. Widget code can listen on the form instead of wrapping `mcpUI.callTool`.

### Upgrade notes
- No register, package, CSP, or auth change. Form submit, result apply, reset, close, and error display are unchanged.
- Listen for `mcp-ui:form-success` / `mcp-ui:form-error` on the form (they bubble). Do not monkey-patch `window.mcpUI.callTool`.

## [0.15.0] - 2026-12-09

### Added
- `data-mcp-close-on-success` on a `data-mcp-form` hides the form after a successful submit and, if the card is fullscreen, requests `inline`. An error leaves the fields, the 0.13.2 visible error, and the display mode in place. Works with or without `data-mcp-reset-on-success`.
- `data-mcp-form-close="<token>"` on a button hides that form and returns to inline when fullscreen. No tool call.
- When the host returns to inline (`onDisplayMode`), boot hides any form that `openForm` revealed while going fullscreen. Forms opened inline stay until close or success.

### Upgrade notes
- No register, package, CSP, or auth change. 0.13.1–0.14.0 call, form, skip, ready, and `callTool` error rules are unchanged.
- Put `data-mcp-form` on the existing web contact (or other) form partial, plus `hidden`, `data-mcp-close-on-success`, and a `data-mcp-form-close` button. A non-form control with the same token opens it. If the host has no fullscreen, the form still opens inline.
- Do not copy the form into the card. Reuse the gem's web partial with the bridge attributes.

## [0.14.0] - 2026-12-09

### Added
- Gem-owned Stimulus controllers can run in the MCP card. The host still bundles them through `widget_script_path` (esbuild IIFE), the same way FlatPack's dropdown is bundled today.
- After `mcpUI.start()` finishes initializing, boot sets `data-mcp-ui-ready` on `document.documentElement` and dispatches `mcp-ui:ready` on `document` exactly once. A controller that connects later can read the attribute.
- `data-mcp-skip` (presence-only) tells boot to ignore that element and its subtree for bind/paint and for document click/submit/Enter delegation. The skip follows the node if FlatPack `ensureMenuInBody` moves it, including onto `document.body`. `mcpUI` APIs still run.
- `mcpUI.callTool` always rejects with a real `Error` whose `.message` is the user-facing text boot would show. Unknown aliases still reject with `Unknown action: <name>` and send no `tools/call`.

### Deprecated
- Automatic `[data-mcp-list-layout]` CSS. Prefer a gem-owned controller. Presskits still uses it. The 0.13.4 mixed-parent rule is unchanged.
- The 0.13.5 pressed-state carry-over across a list refresh. Prefer a gem-owned controller. Presskits still uses it. The behavior is unchanged.

### Upgrade notes
- No register, package, CSP, or auth change. 0.13.1–0.13.5 call, form, region, layout, and pressed rules are unchanged.
- Controllers wait for `window.mcpUI` plus `data-mcp-ui-ready`, or for `mcp-ui:ready`. They call `await window.mcpUI.callTool(alias, payload, { applyRecord: false })`, read `window.mcpUI.data()` for the open record, and mark their root (and any moved menu panel) with `data-mcp-skip`.
- Do not `fetch` or post forms in the card. Build DOM with `textContent` or `cloneNode`.

## [0.13.5] - 2026-12-09

### Fixed
- A list refresh no longer drops pressed state. Before `bindList` rebuilds rows, boot remembers each generated row's pressed attributes by item `id` (or `data-mcp-item-id`). After the rebuild, a missing or null pressed-path value restores that state. An explicit `true` or `false` always wins, so `false` still unpresses. Rows with no id do not carry over. The same rule applies to every `data-mcp-pressed-path`, including a menu matched by region name.
- `data-mcp-reset-on-success` on `data-mcp-form` calls `form.reset()` after a successful submit, then closes the nearest enclosing `<details>` if one exists. An error leaves the fields and the 0.13.2 visible error in place. The attribute is presence-only.

### Upgrade notes
- No register, package, CSP, or auth change. 0.13.1–0.13.4 call, form, region, layout, and pressed rules are unchanged.
- Membership toggles that refresh `list_lists` after `add_to_list` keep the check mark when the refreshed item omits `contains`. Put an `id` on each list item.
- Add `data-mcp-reset-on-success` on a create form to clear it and close its `<details>` after a successful call. Omit the attribute to keep today's fields.

## [0.13.4] - 2026-12-08

### Fixed
- Automatic `data-mcp-list-layout` is set only when the records template's parent holds that template, `[data-mcp-list-item]` rows, and `[data-mcp-list-empty]` copy. A mixed parent (a menu with a divider or create form) stays stacked. A dedicated collection host still gets `empty` / `single` / `row` / `carousel`.
- A list row with `data-mcp-pressed-path="contains"` takes its pressed state from that boolean on each `list_lists` item and on an `add_to_list` / `remove_from_list` result. A missing `contains` leaves the current pressed attributes, so the next click still sends `data-mcp-call` or `data-mcp-call-pressed` as they were. Those results still do not replace the open record.

### Upgrade notes
- No register, package, CSP, or auth change. Existing dedicated records carousels are unchanged.
- Put the records template, rows, and empty copy in their own element if you want the horizontal layout. Leave them in a menu with other controls to stack.
- Membership toggles use the existing pressed contract: `data-mcp-pressed-path="contains"` and `data-mcp-call-pressed` for the remove action. Mark the result `local` or a region so 0.13.1 does not treat it as the open record.

## [0.13.3] - 2026-12-08

### Fixed
- List binding finds a region's records template, empty copy, and create form by region name anywhere in the widget document, not only inside the `data-mcp-load` / `data-mcp-region` node. Parts inside that node still win. The match is the existing `data-mcp-region` token on the part, or on an ancestor. Boot re-queries at paint time, so a menu moved after the first render still updates on the next load, refresh, or named result. Two different region names never cross-bind.

### Upgrade notes
- No register, package, CSP, or auth change. Existing in-node list markup is unchanged.
- If the host moves a menu out of the load node, mark the menu or its template, empty copy, and form with the same `data-mcp-region` name as the load node.

## [0.13.2] - 2026-12-08

### Fixed
- A form `[data-mcp-field]` whose whole value is `$record.<path>` or `$item.<path>` and does not resolve is omitted from the payload. The form still submits. `data-mcp-args` on a click control still refuses a missing path and never sends null.
- A call or submit error with no `[data-mcp-status]` node is shown on a `role="alert"` `.mcp-ui-error` message next to the form or control. The text is assigned with `textContent`.

### Upgrade notes
- No register, package, CSP, or auth change. Every tool the widget calls still has to be in `actions`.
- This is a bug fix, not a break. A form that used to stop on a missing placeholder now calls without that key. Click `data-mcp-args` is unchanged from 0.12.0.

## [0.13.1] - 2026-12-08

### Fixed
- A tool result replaces the open record only when it is that record. The host's opening `ontoolresult` still paints the widget. `mcpUI.execute` and `mcpUI.callTool` without `{ applyRecord: false }` apply only when the unwrapped payload shares the open `id`, or when the widget has no `id` yet and the payload does. A root `records` collection matches the same way. A save that returns the same `id` still applies. Action payloads such as `{ lists: […] }` or `{ ok: true, list_id: … }` leave the record in place, including when they arrive through `execute`.
- `ontoolresult` notifications for results the widget itself triggered with `callServerTool` do not replace the record. `data-mcp-load`, `data-mcp-refresh`, and `{ applyRecord: false }` still never replace it.

### Upgrade notes
- No register, package, CSP, or auth change. Every tool the widget calls still has to be in `actions`.
- This is a bug fix, not a break. Widgets that relied on an action result without the open record's `id` to overwrite the card will keep the previous record, including through `mcpUI.execute`. Put `id` on a same-record result, or use `data-mcp-result="local"` / a region / `{ applyRecord: false }` for other tools.

## [0.13.0] - 2026-12-08

### Added
- `data-mcp-pressed-show="on"` or `"off"` on a child of a toggle. Packaged CSS shows `on` when `data-mcp-pressed` or `aria-pressed` is `true`, and shows `off` otherwise. One non-call wrapper is allowed, so a button trailing slot works. The script does not rewrite the slots.
- `data-mcp-pressed-class` adds those classes while the control is pressed and removes them otherwise. A token starts with a letter or `_` and then uses letters, digits, `_`, or `-`. Other tokens are ignored.
- A pressed Flatpack button uses the selected surface colors. The inset ring remains.
- `data-mcp-call-pressed` calls that registered tool when the control is already pressed. `data-mcp-call` is used when it is not. `data-mcp-args-pressed`, when present, replaces `data-mcp-args` for that pressed click. The actions map, the result pressed state, and error rollback stay the same.
- A form submit resolves a whole-string `$record.<path>` or `$item.<path>` in a `[data-mcp-field]` value the same way a button resolves `data-mcp-args`. A missing path does not submit. `data-mcp-result` on the form means the same thing as on a button.
- `data-mcp-refresh` lists region tokens. After a successful button or form call, boot re-runs each `data-mcp-load` whose element or region matches. An invalid token does not call. An error does not refresh. The load does not replace the open record.
- `data-mcp-pressed-any` sets that control's pressed attributes when any pressed control in the named region is pressed. Boot recomputes after a load, a toggle, a rollback, and a refresh.

### Upgrade notes
- No register, package, CSP, or auth change. Every tool the widget calls still has to be in `actions`.
- Existing widgets keep the 0.12.0 call behavior until they add the attributes above.
- A Flatpack button that is already pressed picks up the selected surface fill.
- A form field whose entire value is `$record.id` or `$item.id` is now resolved. Any other string is sent unchanged.

## [0.12.0] - 2026-12-08

### Added
- `data-mcp-args` replaces a whole string value that is exactly `$record.<path>` or `$item.<path>` when the call is sent. The value comes from the current widget data, or from the current row. Any other string stays as written. A missing path does not call and does not send null. Resolved values stay JSON values.
- `data-mcp-result="local"` updates pressed state on the triggering control and does not replace the open record. A region token paints `[data-mcp-region]` from the result and also leaves the open record in place. Omitting the attribute keeps the 0.11.0 replace behavior.
- `data-mcp-pressed-path` reads a boolean from that result path. Strings and numbers do not count. When the attribute is set, `pressed` is not read. The same path sets the initial pressed state of a row from the item.
- `data-mcp-load` calls a registered tool after start, and again when widget data changes until the call is sent. The result paints that element, or a named region, and does not replace the open record. Rows still come from `<template data-mcp-list-field>`, including `data-mcp-html-field`.

### Upgrade notes
- No register, package, CSP, or auth change. Existing widgets keep the 0.11.0 call behavior until they add the attributes above. Every tool the widget calls, including a load, still has to be in `actions`. A tool that exists only in the access grant is still rejected.
- Put `$record.id` in `data-mcp-args` when the id arrives with widget data after render. Use `$item.id` on a row button. Use `data-mcp-result="local"` on a toggle whose result must not replace the open record. Use `data-mcp-load` plus a list template for rows that are not known until a tool returns.
- `$item` is available on every list template. `data-mcp-item-id` and expand-to-show stay on root `records` cards only. A later record update does not clear a region painted by a load or a named result.
- New packaged i18n keys live under `calls`, not `runtime`: `missing_field`, `bad_target`, `missing_spot`, and `failed`. `[data-mcp-status]` shows them when that node exists.

## [0.11.0] - 2026-12-08

### Added
- `data-mcp-call` on a control calls a tool registered on that widget. The value is an alias (`pin`) or the tool name (`projects.pin`). `mcpUI.callTool` sends it with `app.callServerTool`. A name that is not in the widget `actions` map is rejected and no `tools/call` is sent.
- `data-mcp-args` is a JSON object of arguments. Omit it to send `{}`. Invalid JSON, arrays, and other non-objects do not call. A top-level `__proto__`, `constructor`, or `prototype` key does not call.
- `data-mcp-pressed` and `aria-pressed` show toggle state. Boot writes both from the boolean `pressed` on the tool result, after the call returns. On error, or when `pressed` is missing or not a boolean, boot restores the previous attributes. The control is disabled while the call is in flight.
- `data-mcp-form` on a button requests `fullscreen`, then shows the `form` with the same `data-mcp-form` value. If the host does not list `fullscreen`, the form still opens inline. A click on the submit control, Enter in a field, or the form `submit` event sends `[data-mcp-field]` values through `mcpUI.callTool`. The click still sends when the frame sandbox blocks native form submission. Submit controls are disabled while that call is in flight.
- `mcpUI.callTool(name, payload)`. Alias lookup wins when the same string is both an alias and another action's tool name. `mcpUI.execute` still accepts aliases only.

### Security
- Development and dummy lockfiles: `rack` 3.2.8 → 3.2.9 (CVE-2026-142590, CVE-2026-142594, GHSA-58mf-c3jj-277p) and `websocket-driver` 0.9.1 → 0.9.2 (CVE-2026-144293, CVE-2026-144294).

### Upgrade notes
- No register, package, CSP, or auth change. Existing widgets are unchanged until they add the attributes above. Put every tool the widget may call in `actions`. A tool that exists only inside the access grant, and is not in that map, cannot be invoked from `data-mcp-call` or `data-mcp-form`. `aria-pressed`, `data-mcp-call`, `data-mcp-form`, and `data-mcp-pressed` are seeded runtime attributes, so host CSS for them survives the trim.
- Read `pressed` from the tool result. Use `structuredContent` when it is an object, otherwise the result. If that object has an own `data` object and `data.pressed` is a boolean, use it. Otherwise use an own boolean `pressed` on the outer object. Strings are not accepted. Tool-result text still goes through `textContent` or `data-mcp-html-field`.
- A call result whose record has fields other than `pressed`, `ok`, and `contextUpdate` replaces widget data, same unwrap as `mcpUI.execute`. A result that is only `{ "pressed": true }` updates the button and leaves the record in place. `callTool` does not fill blank `id` or `revision`. Put those in `data-mcp-args` or in a `[data-mcp-field]`.

## [0.10.0] - 2026-12-01

### Added
- Opt-in root collection binding. A `<template data-mcp-list-field="records">`, or `data-mcp-list-field="records"` on the root child, clones once per `records` array item. Nested `data-mcp-list-field` lists are unchanged. A single-record widget whose data happens to include `records` still paints as one card.
- With 3 or more root records, the list is a horizontal scroll row (`data-mcp-list-layout="carousel"`) with the next card peeking, on desktop too. 2 items are a short row. 1 item is a single card (`flex-basis: min(260px, 80%)`). Overflow is horizontal only. Zero records show a host `[data-mcp-list-empty]` node when one is present, or “Nothing here yet.”
- Clicking `[data-mcp-expand]` on a root collection card stashes the collection, calls `mcpUI.execute("show", { id })` in parallel with `requestDisplayMode("fullscreen")`, and falls back to `mcpUI.applyData(item)` if show fails. Only one expand is in flight; later item clicks are ignored until it settles. A second click still calls `preventDefault`. A show that rejects clears that lock so a later click can expand. Returning to inline while show is still pending marks that expand cancelled but keeps the lock until the pending show settles (bounded by the SDK's 60s timeout). A cancelled or stale show re-applies the stashed collection and does not paint the item (a successful `execute` still paints through `applyAcceptedToolResult`). Expand on any other list still only requests fullscreen. When the host stays inline, or `mcpUI.onDisplayMode` returns to inline, the collection is restored.

### Upgrade notes
- No register, package, or CSP change. Default packaged HTML for a single record is unchanged. Opt in with `data-mcp-list-field="records"` on a `<template>` or on the root child. An existing `<template data-mcp-list-field="records">` now gets the row layout (`data-mcp-list-layout`) and empty text (`data-mcp-list-empty`) by that field name. Optional `actions: { show: "your.show" }` loads that record; show still goes through `mcpUI.execute`. `data-mcp-list-layout`, `data-mcp-item-id`, and `data-mcp-list-empty` live on `CssUsageRecords::RECORDS_RUNTIME_ATTRS` and are seeded from there so host CSS for those selectors survives the trim. `data-mcp-list-field` is kept when it is on the widget HTML. Hidden records markup matches `[data-mcp-list-field="records"][hidden]`. Empty copy matches `[data-mcp-list-empty][hidden]`. `CssUsage::Index::SANITIZE_TAGS` stays the public sanitizer list.
- The `widget.css` carousel is a stopgap. Hosts with an explicit records template should wrap it in FlatPack::OverflowRow (v0.2.13). Nested credits/sections lists do not become carousels.

## [0.9.0] - 2026-11-30

### Changed
- Packaged documents no longer copy the host `compiled_css_path` or FlatPack `application.css` in full. The packager keeps `:root` / `html` / `body` / universal rules and selectors used by that widget's HTML. `@import` in those sheets is dropped. FlatPack `variables.css` and MCP UI `widget.css` stay complete. A backslash outside a CSS string skips the next byte, so Tailwind selectors such as `.before\:content-\[\'\'\]` do not cut off later utilities, `@property`, or `@keyframes`.
- `register` accepts optional `stylesheet:` (one local path or an array). Those files are inlined after the purged host CSS and are not purged. Relative paths resolve from `Rails.root`. Missing paths warn once and are skipped. The path list is part of the reload contract.
- `register` accepts optional `safelist:` selectors that survive the trim. Each entry must be a String or Symbol without `{` or `}`. Runtime classes and attributes the packaged JS toggles (`hidden`, `[hidden]`, `data-mcp-link`, `data-mcp-list-item`, `data-kind`, `data-mcp-display-mode`, `mcp-display-mode-*`, `is-saving`, `is-dirty`) are always kept, along with sanitizer tags from `boot.js`. `is-open` and `data-state` are not set by this gem's JS; keep those selectors with `safelist:` if a host stylesheet needs them.

### Added
- `#mcp-ui-root` sets `--mcp-ui-display-mode` to `inline` or `fullscreen` from the JS-painted `data-mcp-display-mode` / `mcp-display-mode-*` hooks. When those attributes are absent, `@media (min-height: 36rem)` sets the variable to `fullscreen` unless the root is already marked inline.

### Upgrade notes
- Default packaged HTML is smaller. Unused Tailwind utilities from `compiled_css_path` are no longer in the iframe. Hosts can keep pointing `compiled_css_path` at a full Tailwind build. Classes injected only by JavaScript after paint are not seen by the HTML scan. Runtime state classes above are seeded. Put other late-painted rules in `stylesheet:` or `safelist:` on `register`.
- Widget CSS that must always ship (Presskits compact/detail sheets) belongs in `stylesheet:`, not only in a `<style>` tag inside the component, if you want the packager to own it. Component `<style>` tags still work.
- Fullscreen layout must not depend only on the JS-set class. Match `--mcp-ui-display-mode` or the min-height fallback as well. Presskits still owns its compact/detail display rules.

## [0.8.6] - 2026-11-30

### Added
- Nested `<template data-mcp-list-field>` inside a list item. Bindings in the inner clone (`data-mcp-text`, `data-mcp-src-field`, `data-mcp-alt-field`, `data-mcp-link-field`, `data-mcp-html-field`, and further nested lists) resolve dotted paths relative to that item. Depth is unbounded. Outer bindings stay on the outer record.
- `data-mcp-html-field` copies a string from widget data as sanitized rich text after start and on each data update. Allowed tags are `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, `a`, `h2`, `h3`, `h4`, and `blockquote`. On `a`, only `href` is kept, and only when it is an absolute `https:` URL (`mcpUI.httpsUrl`). A kept https `href` also gets empty `data-mcp-link` so a click uses `mcpUI.openLink` instead of navigating. Other attributes are stripped. `script`, `style`, `iframe`, `object`, `embed`, `svg`, `math`, `template`, `form`, `input`, and other dropped tags are removed with their content. Unknown tags unwrap. Parse uses `DOMParser` or a `<template>`. The live node is filled from copied nodes, not `innerHTML`.

### Upgrade notes
- No register, package, or CSP change. Default packaged HTML for existing widgets is unchanged. Nested lists and `data-mcp-html-field` are opt-in markup in the widget component. Put section rows in a `<template data-mcp-list-field="sections">` and nest `images`, `quotes`, `stats`, `files`, or `videos` templates inside the row. Bind rich text with `data-mcp-html-field="body"`. Packager JSON still stores the original string. The widget sanitizes at paint time.

## [0.8.5] - 2026-11-30

### Added
- Host `RecordingStudio::MCP_UI.configure { |c| c.resource_domains = ["https://cdn.example.com"] }` fills `_meta.ui.csp.resourceDomains` on `document.to_mcp_resource`. Default remains `[]`. Each value must be an absolute `https:` origin (scheme, LDH hostname or IPv4/IPv6, optional port 1–65535). Paths, queries, fragments, credentials, wildcards, `http:`, relative values, non-strings, and out-of-range ports are dropped with a warning. Hosts are downcased and `:443` is dropped before de-duplication. The cleaned list is frozen.
- Optional `resource_domains:` on `RecordingStudio::MCP_UI.register` merges with the host list. Lookup metadata is unchanged.
- A configured `compiled_css_path` that is missing logs a warning once per path (same helper as a missing widget script) and is still skipped.
- `data-mcp-alt-field` on an `<img>` copies a string from widget data into `alt` with `setAttribute` after start and on each data update. Nested paths and list-item clones use the same `ownValue` paint path as `data-mcp-src-field`. Missing and non-string values leave the server-rendered `alt` alone.

### Upgrade notes
- Default `_meta.ui.csp` is unchanged (`resourceDomains` `[]`). Hosts that show remote images in MCP Apps (ChatGPT and others) must set `resource_domains` to those image origins. ActiveStorage redirect URLs need the app origin and the storage or CDN origin. The host also applies that list to script, style, and font sources; in-document `Packager::CSP` still blocks those. Wildcards are rejected on purpose.
- Point `compiled_css_path` at a Tailwind build whose content globs scan every widget gem's components. That path is required for FlatPack-styled widgets. A wrong path now warns instead of failing silently.
- In-document `Packager::CSP` is unchanged (`img-src data: https:`). MCP Apps hosts apply iframe CSP from `_meta.ui.csp.resourceDomains`, not from that HTML meta tag. `connectDomains`, `frameDomains`, and `baseUriDomains` stay `[]`.

## [0.8.4] - 2026-11-30

### Added
- `data-mcp-src-field` on an `<img>` copies an absolute `https:` URL from widget data into `src` after start and on each data update. Nested paths use dots (`hero.image_url`). `http:`, `javascript:`, `data:`, `blob:`, relative, protocol-relative, malformed, whitespace-padded, credentialed, and non-string values clear `src` and do not throw.
- `<template data-mcp-list-field="credits">` clones its content once per array item. Bindings inside the clone read that item. Missing, empty, and non-array values render no copies. Nested lists are not supported. Text uses `textContent`. Images use the same https-only rule.
- `data-mcp-text` and `data-mcp-link-field` resolve the same dotted paths.

### Upgrade notes
- No register or package API change, and CSP is unchanged. Package a widget with empty `data` and mark images or list templates with the attributes above. The tool result fills them at runtime. Do not ship press-kit markup from this gem.
- `ownValue` now reads dotted keys as paths (`hero.title`) and counts only own properties for the existing `data-mcp-text` and `data-mcp-link-field` bindings. Nested lists are not supported.

## [0.8.3] - 2026-11-30

### Added
- `mcpUI.requestDisplayMode(mode)` asks the host to switch layout with `app.requestDisplayMode({ mode })` (`ui/request-display-mode`). Allowed values are `inline` and `fullscreen`. Connect advertises app `availableDisplayModes` of `inline` and `fullscreen`.
- A click on `[data-mcp-expand]` requests `fullscreen`.
- The runtime reflects the host mode on `document.documentElement` and `#mcp-ui-root` as `data-mcp-display-mode` and `mcp-display-mode-*` classes, dispatches a `mcp-display-mode` event, and exposes `mcpUI.displayMode()` plus `mcpUI.onDisplayMode`. The value comes from initialize `hostContext.displayMode` and `ui/notifications/host-context-changed`.
- When the host omits `availableDisplayModes`, is disconnected, or the request fails, `requestDisplayMode` resolves with the current mode (default `inline`) and does not throw.

### Upgrade notes
- No register or package API change, and CSP is unchanged. Every packaged widget now declares app `availableDisplayModes` of `inline` and `fullscreen`, and after start paints `data-mcp-display-mode="inline"` (or the host's current mode). To expand a compact card, add `[data-mcp-expand]` or call `mcpUI.requestDisplayMode("fullscreen")`, then branch on `data-mcp-display-mode` or `mcpUI.displayMode()`. Hosts that do not list the mode in `availableDisplayModes` leave the widget inline.

## [0.8.2] - 2026-11-30

### Changed
- Root and dummy pin Puma `8.1.3`. Dummy lockfile also takes `net-ssh` `7.3.10`, `rack-protection` `4.2.2`, and Brakeman `8.1.1` so Bundler Audit and Brakeman stay green. Dummy `.ruby-version` is `3.3.14` so Brakeman 8.1.1 does not flag CVE-2026-132825.

### Upgrade notes
- No register or package API change. Hosts that pin Puma `8.1.0` should move to `8.1.3`.

## [0.8.0] - 2026-11-19

### Added
- `mcpUI.openLink(url)` asks the host to open an absolute `http:` or `https:` URL with `app.openLink({ url })` (`ui/open-link`). The host may ask the user to confirm. `javascript:`, `data:`, relative URLs, and other schemes are rejected before that request. With no host connected, the call rejects with `No link transport`.
- A click on `[data-mcp-link]` calls `mcpUI.openLink`. Put the URL in `data-mcp-link`, or leave that attribute empty on an `<a>` to use `href`. `data-mcp-link-field` copies a string field from widget data into `data-mcp-link` on each data update. The dummy Project preview button uses `data-mcp-link-field="url"`.

### Upgrade notes
- No register or package API change, and CSP is unchanged. To link out of a widget, add `data-mcp-link` or `data-mcp-link-field` and pass only absolute `http:` or `https:` URLs to `mcpUI.openLink`.

## [0.7.1] - 2026-11-18

### Changed
- Root and dummy GitHub tags pin Recording Studio `v7.7.1` and FlatPack `v0.1.378`. The gemspec constraint stays `recording_studio` `>= 7.0, < 8.0`.
- Dummy family tags: Accessible `v0.54.0`, Admin `v2.19.0`, API `v1.15.0`, Attachable `v0.32.1`, Moveable `v6.0.1`, Icons `v0.4.1`, Trashable `v1.2.0`, MCP `v0.37.1`, Oauth `v0.25.0`, Root Switchable `v0.16.0`, Logs `v0.8.1`, Users `v0.36.0`, Site Settings `v0.6.0`, Cache `v0.7.0`, Metrics `v0.9.1`.
- Dummy `config/recording_studio_api.yml` is a minimal `shared: {}` file so API 1.12+ can boot.
- Dummy copies the Users confirmable migration. Users 0.36 adds Devise `:confirmable` at boot, so `users` needs `confirmed_at` and the related columns.
- Dummy project endpoints pass `scope_id: false`. `projects.update` sets `required_role: :view` so API 1.15's recording guard lets the demo handler keep enforcing edit.
- Dummy confirms users it creates. Users 0.36 adds Devise `:confirmable`, and this demo does not send confirmation mail.

### Upgrade notes
- Refresh host kit pins to the tags above. API `v1.15.0` needs Recording Studio `>= 7.7`, Accessible `>= 0.50`, and `config/recording_studio_api.yml`.
- Custom endpoints whose path captures `:id` need `recordable_type`, or `scope_id: false`. Writes with `scope_id: false` also need `required_role`.
- Run `rails generate recording_studio_user:migrations` (or the confirmable migration) before booting Users 0.36. That release adds Devise `:confirmable` to the host user class.
- Hosts moving to Recording Studio 7.7 must run the 7.4, 7.5, and 7.7 root-index migrations. Only this repo's dummy app leaves them out. The dummy already has the core 7 `recording_studio_events.root_recording_id` migration.
- Trashable 1.x and Moveable 6 dropped `BaseService` and configuration hooks. This engine does not call those.

## [0.7.0] - 2026-11-15

### Changed
- Require `recording_studio` `>= 7.0, < 8.0`. Root and dummy GitHub tags pin Recording Studio `v7.0.0` and FlatPack `v0.1.376`.
- Dummy family tags: Accessible `v0.44.0`, Admin `v2.16.0`, API `v0.24.0`, Attachable `v0.28.0`, Moveable `v5.0.0`, Icons `v0.2.1`, Trashable `v0.17.0`, MCP `v0.33.3`, Oauth `v0.21.9`, Root Switchable `v0.16.0`, Logs `v0.8.0`, Users `v0.30.0`, Site Settings `v0.6.0`, Cache `v0.6.3`, Metrics `v0.9.0`.
- Dummy roots are created with `RecordingStudio.create_root_recording!(recordable, actor:)`. `root_recording_for` is find-only. `config.authorize_write` allows a persisted actor to create a root recordable when recording, root, and parent are all nil. Later writes still need Accessible `:edit` on that root. Access grants still use `AccessCreationContext`.
- Dummy copies the core migration that adds `recording_studio_events.root_recording_id`.
- Dummy admin uses `access_recording_resolver` and `Recording.kept`. Admin 2.16 dropped `site_admin_recording_resolver`. Trashable 0.17 dropped `kept_sql`.
- Dummy pins Puma `8.1.0` and `msgpack` `>= 1.8.7` so Bundler Audit resolves.
- Dummy users follow Users 0.30's 12-character password minimum. The seed password and Devise range are `Password123!` and `12..128`.

### Upgrade notes
- Pin `recording_studio` `>= 7.0, < 8.0` (this repo tests GitHub tag `v7.0.0`).
- Replace root creation that called `root_recording_for` with `create_root_recording!(recordable, actor:)`.
- In `config.authorize_write`, allow the write when `root_recording`, `recording`, and `parent_recording` are nil and `RecordingStudio.root_allowed?(recordable)`.
- Run the core migration that adds `recording_studio_events.root_recording_id` before writing events on core 7.
- Drop `site_admin_recording_resolver`. Resolve the admin recording with `access_recording_resolver` and `Recording.kept`.
- Dummy hosts that follow this Gemfile should use the tags above. MCP `v0.33.3`, Oauth `v0.21.9`, and Root Switchable `v0.16.0` accept Recording Studio 7 and API `0.24`. API `v0.24.0` needs Moveable `v5.0.0` and Icons `v0.2.1`.

## [0.6.0] - 2026-11-06

### Changed
- Dummy demo reads and writes go through Recording Studio Accessible on the current workspace root. `DemosController` no longer takes access from `params[:access_grant]`. `Demo::ProjectUpdate` and `Demo::ProjectApiUpdate` use Accessible `:edit` (API via the request `AccessGrant`). Preview is Accessible `:view`.
- Dummy Root Switchable lists `available_roots` from Accessible, uses the gem `access_check` default (`:view`), and sets `mounted_page_authorizer` to Accessible `:view` on the current root.
- Dummy `config.authorize_write` is Accessible `:edit` on the root. Access grant/bootstrap writes use `AccessCreationContext` only for `RecordingStudio::Access` recordables (not any write during grant context).
- Require `recording_studio` `>= 6.5.0`. Root and dummy GitHub tags pin Recording Studio `v6.5.0` and FlatPack `v0.1.341`. Dummy family tags: Accessible `v0.24.2`, Trashable `v0.12.3`, Metrics `v0.7.3`, Cache `v0.6.3`, Root Switchable `v0.11.7`, Logs `v0.7.4`, MCP `v0.24.1`, Oauth `v0.21.3`, Users `v0.27.1`, Site Settings `v0.5.5`. Admin stays `v2.9.1`. API stays `v0.17.1` because MCP `v0.24.1` still requires `recording_studio_api < 0.18`.

### Upgrade notes
- Pin `recording_studio` `>= 6.5.0` (this repo tests GitHub tag `v6.5.0`) and set `config.authorize_write` (or `allow_unauthorized_writes`) for core 6.5 fail-closed writes.
- Dummy hosts: drop `params[:access_grant]` and Root Switchable `access_check = ->(**) { true }`. Authorize demo widgets and the switcher with Accessible on the current root.
- Dummy API stays on `v0.17.1` until MCP loosens `recording_studio_api < 0.18`. Admin stays on the existing dummy pin (`v2.9.1`); do not treat Users Admin `2.7.0` as policy.

## [0.5.0] - 2026-11-05

### Changed
- Require `recording_studio` `>= 6.3.0`. Root and dummy GitHub tags pin Recording Studio `v6.3.0` and FlatPack `v0.1.341`. Dummy family tags: Accessible `v0.24.1`, Trashable `v0.12.2`, Metrics `v0.7.2`, Cache `v0.6.2`, Root Switchable `v0.11.5`, Logs `v0.7.3`. Existing dummy companions bumped to resolve on that floor: Admin `v2.9.1`, API `v0.17.1`, MCP `v0.23.2`, Oauth `v0.21.0`, Users `v0.27.0`, Attachable `v0.22.1`, Site Settings `v0.5.4`.
- Engine `ApplicationController` calls `recording_studio_layout { RecordingStudio::MCP_UI.configuration.layout }`. `configuration.layout` defaults to `nil` (core Default Layout) and is validated by `RecordingStudio::Layout.accept`.
- Root and dummy lockfiles refresh Rails `8.1.4.1`, Rack `>= 3.2.8`, Loofah, Nokogiri, and `rails-html-sanitizer`. Dummy also refreshes `net-ssh` when present.
- Dummy copies Recording Studio Logs run migrations so MCP usage logging can insert aggregation runs. Dummy demo routes require a signed-in user and allowlist widget ids.

### Removed
- Template leftover `HomeController#index` stub (`head :ok`), its engine root route, and the dummy mount at `/recording_studio_mcp_ui`. Widget HTML is still packaged in-process; hosts that want an empty engine mount can keep the install-generator route.
- Template leftover `docs/gem_template/`, `UPDATE_SUMMARY.md`, and `MIGRATION_NOTES.md`.

### Upgrade notes
- Pin `recording_studio` `>= 6.3.0` (this repo tests GitHub tag `v6.3.0`) and FlatPack `v0.1.341` if you use the dummy companion set. Dummy API stays on `v0.17.1` because `v0.18` needs `recording_studio_moveable`.
- Replace a hardcoded engine `layout "application"` (or `UsesDefaultLayout`) with `recording_studio_layout { RecordingStudio::MCP_UI.configuration.layout }`. Set `config.layout` only when the host layout should differ from core's Default Layout.
- Stop mounting this engine only to hit `/recording_studio_mcp_ui`. That path was a template stub. The install generator still offers a mount for hosts that want one.
- `Capabilities::Example` is unchanged.

## [0.4.2] - 2026-10-28

### Changed
- Untrack SimpleCov output under `coverage/` and `test/dummy/coverage/`. Ignore `coverage/` in `.gitignore`. Refresh kit pin docs from the current gemspec and Gemfiles.
- Dummy FlatPack GitHub pin `v0.1.213` → `v0.1.329` so Bundler Audit can resolve `view_component` `>= 4.14`. Dummy views drop removed Card `style:` and PageNav constructor kwargs so the dummy app still renders on that pin.
- Set `.ruby-version` to `3.3` so GitHub `ubuntu-latest` (26.04) can install Ruby (`3.3.6` is not published for that runner).

### Upgrade notes
- No library or public API change. Hosts do not need to change application code.

## [0.4.1] - 2026-10-14

### Changed
- Dependency-only bump (tag `v0.4.1`; no prior CHANGELOG entry). Root `recording_studio` GitHub tag `v4.5.0` → `v4.6.0`. Dummy GitHub tags: Recording Studio `v4.5.0` → `v4.6.0`, Accessible `v0.15.0` → `v0.17.0`, Admin `v2.1.0` → `v2.3.0`, API `v0.6.11` → `v0.7.0`, MCP `v0.11.0` → `v0.13.1`, Oauth `v0.7.0` → `v0.10.1`, Users `v0.17.0` → `v0.21.0`, Metrics `v0.2.0` → `v0.2.3`, Site Settings `v0.1.3` → `v0.2.0`, Root Switchable `v0.8.0` → `v0.9.0`. Added dummy pins for Trashable `v0.10.0` and Cache `v0.5.0`. Dummy admin resolver uses `recording_studio_trashable_kept_sql` instead of `trashed_at: nil`.

### Upgrade notes
- No MCP UI library or public API change. Refresh host kit pins if you track this gem's dummy/root Gemfiles.

## [0.4.0] - 2026-10-13

### Added
- English locale keys under `recording_studio.mcp_ui.editor.*` for editor status copy (`Saving…`, `Saved`, `Save failed`) in `config/locales/en.yml`.
- Packaged `#mcp-ui-config` includes an `i18n.editor` blob so the editor controller can show host-overridden status strings. JS keeps the previous English literals as fallbacks when the blob is absent.
- Hosts override editor status copy by defining the same keys in their own `config/locales`.

### Changed
- Editor status (`Saving…` / `Saved` / `Save failed`) resolves through I18n at package time and is read from the packaged `i18n` blob at render. English output stays byte-identical to 0.3.0.
- Runtime `Error` messages (`Tool call failed`, `Unknown action alias: …`, `No action transport`) stay main’s English literals; they are public API for host widget code.

### Upgrade notes
- No code changes required for English hosts. To translate editor status strings, add matching `recording_studio.mcp_ui.editor.*` keys in the host locale files. Packaged documents pick up the active locale when `RecordingStudio::MCP_UI.package` runs.
- Do not translate runtime `execute` / tool-error `Error` messages via locale keys; keep those English literals.

## [0.3.0] - 2026-10-12

### Added
- `configuration.widget_script_path` inlines one host-built JavaScript file before the editor runtime. `nil`, or a missing file, leaves it out. The gem does not parse or rewrite that file.
- The editor collects repeated and nested `[data-mcp-field]` names (`sections[][title]`, `tags[]`, `user[name]`) into arrays and objects in DOM order, and reads `data-mcp-type` of `json`, `array`, or `object`.

### Changed
- Unchecked radios are omitted from the save payload. A checked radio still sends its value. Checkboxes stay booleans, including inside nested names.
- Field names `__proto__`, `constructor`, and `prototype` are ignored. Nested objects are built without a prototype, so a save payload cannot set `Object.prototype`.
- Repeatable rows are elements with `data-mcp-row`. `data-mcp-restore-order` on the editor puts those rows back in connect order when widget data is applied, then binds by position.
- A configured `widget_script_path` that is missing logs a warning. The file contents are still copied verbatim, with `</script` and `<!--` escaped so they cannot close the surrounding script.

### Upgrade notes
- Build Stimulus and the controllers you want with esbuild (see the README). Set `config.widget_script_path` to that file, for example `app/assets/builds/mcp_ui_widgets.js`. Leave it unset to keep the 0.2.0 script.
- Mark each repeatable row with `data-mcp-row`. Add `data-mcp-restore-order` on the editor when a data refresh should restore the connect order before binding. `tr` and `li` are not rows.
- TipTap, charts, remote search, and any `fetch()` inside a controller still cannot run: `connect-src` is `none`. Do not point `orderable_url` or `reorder_url` at the widget. Capture reorder in the DOM and send it on Save with `sections[][field]` names. Do not put those controllers in the bundle unless their imports are on disk.
- `sections[id][heading]` stays a hash keyed by id. Use empty brackets (`sections[][heading]`) when Save should receive an array in DOM order. Mark each value you want saved with `data-mcp-field`; unmarked hidden inputs are ignored.
- A name that previously relied on the last radio input winning, even when unchecked, now sends only the checked radio.

## [0.2.0] - 2026-10-12

### Added
- Widget CSS custom properties (`--mcp-ui-background`, `--mcp-ui-surface`, `--mcp-ui-surface-color`, and related tokens) so hosts can theme packaged documents without forking the gem.
- `configuration.compiled_css_path` accepts one local path or an array of local paths. Files are inlined in order after the gem (and Flatpack) CSS.

### Changed
- Packaged widget page (`html` / `body`) background defaults to transparent. A bare widget paints a light card (`--mcp-ui-surface: #fff`, `--mcp-ui-surface-color: #1f1f1f`). `#mcp-ui-root` is transparent only when a Flatpack card is its only child. Nested `.mcp-ui-card` / `.mcp-ui-form` inside that card stay transparent. Widget CSS paints Flatpack card classes from `--card-background-color` without host Tailwind.
- Widget documents declare `color-scheme: light dark` on `:root[data-theme]`. The page is transparent only when the OS/browser color preference matches the host's color scheme; otherwise the browser paints a solid canvas. Following the host theme is not implemented.
- Dummy project editor uses FlatPack Select for Status and FlatPack Buttons for Save (primary) and Cancel (secondary), still wired through `projects.update`.
- Dummy project editor form uses Tailwind `p-6` so the packaged widget has inset around the fields.
- Installer comments and README document host CSS overrides.

### Upgrade notes
- Widgets no longer paint an off-white page (`#f8f8f5`). The page is transparent; the card stays white with dark text. Override `--mcp-ui-surface` and `--mcp-ui-surface-color` in a local stylesheet and point `compiled_css_path` at it.
- `compiled_css_path` still accepts a single path. Pass an array when you already inline compiled CSS and need a second file that wins.

## [0.1.0] - 2026-10-09

### Added
- RecordingStudio MCP UI engine with in-memory widget registration (`register` / `find` / `list`).
- ViewComponent rendering and MCP Apps HTML packaging (`text/html;profile=mcp-app`).
- Shared JavaScript runtime (`mcpUI.execute`, dirty/loading/error state) on the official MCP Apps View SDK.
- Dummy Project preview and editor demos that persist through the registered `projects.update` tool.
- Integration spec for the RecordingStudio API and MCP changes this gem cannot ship.

### Changed
- Packaged documents vendor `@modelcontextprotocol/ext-apps` 2.0.3 (`App`, `PostMessageTransport`) instead of a custom JSON-RPC host.
- Packaged widget config includes the alias-to-tool-name map. `mcpUI.execute` calls `app.callServerTool` with the real tool name.
- `mcpUI.execute` rejects MCP tool results with `isError: true`.
- Dummy mounts API, Oauth, MCP, and Users so project widgets can be tried from an MCP Apps client over a tunnel.
- `mcpUI.execute` talks only to a connected View SDK host. Dummy and JS tests mock that host over `postMessage`.
- The runtime registers `ontoolresult` before `connect()` and applies `structuredContent` from the host tool-result notification.
- Boot binds every `[data-mcp-text]` node from `mcpUI.data()` after start and on each `onData`.
- `ontoolresult` and `execute` share one unwrap: `structuredContent`, then `data`. Dummy writes use `contextUpdate`.
- Editor fields re-bind only when widget data changes (`applyData` / `reset` / tool result). `markDirty` does not overwrite typed values.
- `Configuration#to_h` uses `RecordingStudio::Hooks#registered_counts`.
- Dummy pins `recording_studio_api` v0.6.11 and `recording_studio_mcp` v0.11.0.

### Removed
- Ruby `action_executor`, `visibility_checker`, and `RecordingStudio::MCP_UI.execute`. Widget writes are ordinary MCP tool calls.

[Unreleased]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.16.0...HEAD
[0.16.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.15.3...v0.16.0
[0.15.3]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.15.2...v0.15.3
[0.15.2]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.15.1...v0.15.2
[0.15.1]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.13.5...v0.14.0
[0.13.5]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.13.4...v0.13.5
[0.13.4]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.13.3...v0.13.4
[0.13.3]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.13.2...v0.13.3
[0.13.2]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.13.1...v0.13.2
[0.13.1]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.8.6...v0.9.0
[0.8.6]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.8.5...v0.8.6
[0.8.5]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.8.4...v0.8.5
[0.8.4]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.8.3...v0.8.4
[0.8.3]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.8.2...v0.8.3
[0.8.2]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.8.0...v0.8.2
[0.8.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/compare/v0.1.1...v0.2.0
[0.1.0]: https://github.com/bowerbird-app/RecordingStudio_MCP_UI/releases/tag/v0.1.0
