# RecordingStudio MCP UI

Reusable Rails engine that lets Recording Studio gems register interactive MCP Apps widgets. MCP UI owns the interface. RecordingStudio API owns the actions. RecordingStudio MCP exposes those actions and their interfaces to AI clients.

This gem does not add a second CRUD system, API registry, authorization stack, or MCP server.

## Architecture

```
Third-party gem
  → RecordingStudio::MCP_UI.register(...)   # widget definition
  → RecordingStudioApi.register_* (... ui:) # action + widget id  (API gem, not this repo)

RecordingStudio MCP
  → finds the widget id on the API operation
  → RecordingStudio::MCP_UI.package(...)    # HTML resource, in-process
  → tools/call → existing API handler
```

See [docs/api_mcp_integration.md](docs/api_mcp_integration.md) for the exact API and MCP additions still required in those repositories.

## Installation

```ruby
gem "recording_studio_mcp_ui", github: "bowerbird-app/RecordingStudio_MCP_UI", tag: "v0.16.0"
```

```bash
bundle install
bin/rails generate recording_studio_mcp_ui:install
```

The engine keeps Recording Studio conventions: `RecordingStudio::Hooks`, core Default Layout via `recording_studio_layout`, and strict recordable declarations. Pins from the gemspec and Gemfiles: gemspec `recording_studio` `>= 7.0, < 8.0`, `rails` `~> 8.1.0`, `view_component` `>= 3.0`; root Recording Studio GitHub tag `v7.17.0` and FlatPack GitHub tag `v0.5.42`; dummy GitHub tag `v7.17.0` (Recording Studio), dummy GitHub tag `v2.34.1` (Admin), dummy GitHub tag `v0.59.0` (Users), dummy GitHub tag `v0.70.0` (Accessible), dummy GitHub tag `v0.49.2` (Attachable), dummy GitHub tag `v0.58.0` (MCP), dummy GitHub tag `v1.3.4` (Trashable), dummy GitHub tag `v0.30.0` (Oauth), dummy GitHub tag `v0.22.1` (Root Switchable), dummy GitHub tag `v1.33.0` (API), dummy GitHub tag `v0.10.0` (Cache), dummy GitHub tag `v0.9.0` (Logs), dummy GitHub tag `v0.11.1` (Metrics), dummy GitHub tag `v0.7.1` (Site Settings), dummy GitHub tag `v6.1.1` (Moveable), dummy GitHub tag `v0.5.0` (Icons), dummy GitHub tag `v0.12.4` (Orderable), dummy GitHub tag `v0.5.42` (FlatPack). API `v1.33.0` depends on Moveable and Accessible, Moveable depends on Icons, and Admin `v2.34.1` depends on Orderable, so the dummy pins those GitHub tags too. MCP `v0.58.0`, Oauth `v0.30.0`, and Root Switchable `v0.22.1` accept Recording Studio 7.17.

## Public Ruby API

```ruby
RecordingStudio::MCP_UI.register(
  "presskits.preview",
  component: Presskits::PreviewComponent,
  description: "Displays a press kit",
  mode: :read,
  version: "1.0.0",
  resource_domains: ["https://cdn.example.com"],
  stylesheet: Presskits::Engine.root.join("app/assets/stylesheets/presskits_mcp_card.css"),
  safelist: [".presskits-mcp-card-detail"],
  actions: { show: "presskits.show" }
)

RecordingStudio::MCP_UI.register(
  "presskits.editor",
  component: Presskits::EditorComponent,
  description: "Edit a press kit",
  mode: :edit,
  version: "1.0.0",
  actions: { save: "presskits.update" },
  available_if: ->(access_grant:, **) { access_grant.present? }
)

RecordingStudio::MCP_UI.find("presskits.editor")
RecordingStudio::MCP_UI.list(mode: :edit, prefix: "presskits.")
RecordingStudio::MCP_UI.render("presskits.preview", data: payload)
document = RecordingStudio::MCP_UI.package("presskits.preview", data: payload)
document.to_mcp_resource
RecordingStudio::MCP_UI.available?("presskits.editor", access_grant: grant, api: :public)
```

`register` / `find` / `list` never instantiate the component. The registry is in-memory. Duplicate ids fail unless the contract is identical (reload-safe). Lookup metadata never includes record data. Registering a widget does not grant API access.

## First read-only widget

1. Create a ViewComponent that accepts `data:`.
2. Register it from your engine's `to_prepare`.
3. Ask MCP (once integrated) for `RecordingStudio::MCP_UI.package("your.preview", data: authorized_payload)`.

```ruby
class Projects::PreviewComponent < ViewComponent::Base
  def initialize(data:)
    @data = data
  end
end
```

## First editable widget

1. Register `mode: :edit` and `actions: { save: "your.api_action" }`.
2. Render fields with `data-mcp-field` and a `data-mcp-save="save"` button inside `data-controller="mcp-editor"`. Give repeated rows Rails-style names such as `sections[][title]` so Save sends an array in DOM order.
3. Call `await mcpUI.execute("save", payload)` from widget JS. The runtime maps `save` to the registered tool name and calls `app.callServerTool({ name, arguments })`.

The packaged document carries that alias-to-tool-name map. MCP treats the call as an ordinary tool invocation and applies the server's normal authorization.

## JavaScript API

Packaged documents define `window.mcpUI`:

- `mcpUI.start()`
- `mcpUI.data()` / `mcpUI.applyData(data)` / `mcpUI.reset()` — `data()` is the current open record (at least `{ id }` when the widget has one). It follows the 0.13.1 replace rule. A later `callTool` result replaces it only when that result is the same record. `{ lists: […] }` and `{ applyRecord: false }` leave it in place. Controllers should read it, not mutate it.
- `mcpUI.markDirty()` / `mcpUI.isDirty()`
- `mcpUI.onData(listener)` — listener receives `(data, { dirty, dataChanged })`. `dataChanged` is true for `applyData`, `reset`, start, and accepted tool results. `markDirty` only flips `dirty`.
- `mcpUI.execute(alias, payload)` — looks up the real tool name and calls `app.callServerTool`; rejects unknown aliases without sending; rejects with `No action transport` when no host is connected. Aliases only. A registered tool name is not an alias. Uses the same open-record replace rule as `callTool`: a save that returns the same `id` still applies; `{ lists: […] }` and `{ ok: true, list_id: … }` do not.
- `mcpUI.callTool(name, payload, options)` — calls a registered alias or tool name with `app.callServerTool`. Resolves to `structuredContent` (the unwrapped tool payload). Rejects with a real `Error` whose `.message` is the same user-facing text `showCallError` would show: MCP `isError` text, `structuredContent.error` when that is a string, a transport `Error` message, or `That didn't work.` The message is that string only. It does not stringify the result object. Rejects with `Unknown action: <name>` when `name` is not in the widget `actions` map, and with `Invalid arguments` when `payload` is not an object or has a top-level `__proto__`, `constructor`, or `prototype` key. Does not fill blank `id` or `revision`. If the same string is both an alias and another action's tool name, the alias wins. A result replaces the open record only when it is that record: it has an `id` that matches the current widget `id`, or the widget has no `id` yet and the payload does (a root `records` collection matches the same way). `{ lists: […] }` and other action payloads do not. A result that is only `{ pressed: true }` does not replace the record. Pass `{ applyRecord: false }` to skip that replace. The HTML attributes below set this for you. `mcpUI.execute` uses the same open-record rule. `contextUpdate` is still published.
- `mcpUI.openLink(url)` calls `app.openLink({ url })`, the MCP Apps `ui/open-link` request. Pass an absolute `http:` or `https:` URL. The call sends the parsed URL. `javascript:`, `data:`, relative URLs, other schemes, and strings with surrounding whitespace or control characters reject with `URL must be an absolute http or https URL` before the request. When no host is connected, the call rejects with `No link transport`. When the host returns `isError`, the call rejects with `Host could not open the link`. The host may ask the user to confirm.
- `mcpUI.requestDisplayMode(mode)` calls `app.requestDisplayMode({ mode })`, the MCP Apps `ui/request-display-mode` request. Pass `inline` or `fullscreen`. The call always resolves with `{ mode }`. When the host does not list the mode in `availableDisplayModes`, is disconnected, or the request fails, the resolved mode stays the current one (default `inline`).
- `mcpUI.displayMode()` is the last applied host mode. `mcpUI.onDisplayMode(listener)` runs when that mode changes.

Host communication uses the official MCP Apps View SDK (`App` + `PostMessageTransport` from `@modelcontextprotocol/ext-apps`). The packaged document vendors that SDK, registers `ontoolresult` and `onhostcontextchanged` before `app.connect()`, and calls `app.callServerTool()`, `app.updateModelContext()`, `app.openLink({ url })`, and `app.requestDisplayMode({ mode })`. Connect advertises app `availableDisplayModes` of `inline` and `fullscreen`. The tool-result notification that opened the widget becomes the widget record. Later `ontoolresult` notifications for calls the widget made with `callServerTool` do not. `mcpUI.execute` and `mcpUI.callTool` apply a later result only when it is the open record. Both share one unwrap: use `structuredContent` when present, then `data` when that object has a `data` object. That is the widget record. A successful write may also include `contextUpdate` (camelCase) for `app.updateModelContext`. Boot writes widget data into every `[data-mcp-text]` node after start and on each `onData`. Nested paths use dots (`hero.title`). On those same updates, `data-mcp-link-field` copies a string field into `data-mcp-link`, `data-mcp-src-field` copies an absolute `https:` URL into `img src`, `data-mcp-alt-field` copies a string into `img alt`, `data-mcp-html-field` copies sanitized rich text, and `data-mcp-list-field` on a `<template>` clones one copy per array item. Nested templates bind relative to the current item. A root `records` array clones the item card and sets `data-mcp-list-layout` to `empty`, `single`, `row`, or `carousel`. That automatic layout CSS is deprecated. Prefer a gem-owned controller. Presskits still uses it, and the behavior is unchanged. The editor writes `[data-mcp-field]` values only when `dataChanged` is true, so typing then blurring Save does not restore the opening record. `execute` fills blank `id` and `revision` from current widget data so hidden fields that have not bound yet do not wipe the record. There is no per-client protocol, sniffing, or host-specific metadata. Clients that cannot load the UI keep the structured tool result.

### Open a link

A sandboxed widget cannot rely on `<a href>`. Mark the control and let boot forward the click, or call `mcpUI.openLink` yourself.

- `data-mcp-link="https://example.com/demos/1"` holds the URL.
- `<a data-mcp-link href="https://example.com/demos/1">` uses `href` when `data-mcp-link` is present and empty.
- `data-mcp-link-field="url"` names a string field on the current widget data. Each data update copies that string into `data-mcp-link`. It does not write `href`.

A click on `[data-mcp-link]` calls `preventDefault`, then `mcpUI.openLink`. A non-empty `data-mcp-link` wins over `href`. Put the record URL in the tool result. Escape other tool-result text in the component, and do not build HTML from the URL. If a node has both `data-mcp-link` and `data-mcp-expand`, the click opens the link and does not request fullscreen.

### Expand to fullscreen

A compact widget can ask the host for a larger view. Mark the control and let boot request fullscreen, or call `mcpUI.requestDisplayMode` yourself.

- `[data-mcp-expand]` on a clickable control requests `fullscreen`. On a root collection card (`data-mcp-list-item` from an opted-in `records` list), boot calls `mcpUI.execute("show", { id: item.id })` in parallel with the fullscreen request and falls back to `mcpUI.applyData(item)` if show fails. Only one expand is in flight; later item clicks are ignored until it settles. Going back to inline cancels that expand, and a late show re-applies the collection instead of the record. Expand on a single record, or inside any other list, still only requests fullscreen.
- After start, and when the host sends `ui/notifications/host-context-changed`, the runtime writes `data-mcp-display-mode` and a `mcp-display-mode-*` class on `html` and `#mcp-ui-root`.
- Listen for `mcp-display-mode` on `document`, or use `mcpUI.onDisplayMode`.
- JS writes `data-mcp-display-mode` and `mcp-display-mode-*` on `html` and `#mcp-ui-root`. It does not set `--mcp-ui-display-mode`. `widget.css` maps those hooks onto the variable, and a `min-height: 36rem` query sets it to `fullscreen` unless the root is already marked inline.
- Show compact markup when the mode is `inline`, and the detail markup when it is `fullscreen`. Do not hide the fullscreen layout using only the JS-set class. Branch on the variable:

```css
.presskits-mcp-card-compact { display: block; }
.presskits-mcp-card-detail { display: none; }

@container style(--mcp-ui-display-mode: fullscreen) {
  .presskits-mcp-card-compact { display: none; }
  .presskits-mcp-card-detail { display: block; }
}
```
Firefox does not support `style()` container queries, so that branch does not apply there. Pair it with a class or attribute fallback the runtime already paints (`data-mcp-display-mode` / `mcp-display-mode-*`) when the widget must look right in Firefox.
- Collapse back with `mcpUI.requestDisplayMode("inline")`, or let the host close fullscreen with its own control.

When the host does not list the mode in `availableDisplayModes`, the click does nothing and the widget stays inline. Do not detect hosts or add `_meta` keys.

### Call a tool from a button

Put `data-mcp-call` on a control. The value is a registered alias or the registered tool name. A click calls `mcpUI.callTool`, which is an ordinary `tools/call` under the server's normal authorization.

`data-mcp-args` is a JSON object. Leave it off to send `{}`. Invalid JSON, arrays, and other non-objects do not call. A top-level `__proto__`, `constructor`, or `prototype` key does not call.

A name outside the widget `actions` map does not call. That includes a tool that exists only inside the access grant. `mcpUI.execute` has the same gate for aliases. Register the tool on the widget or the click does nothing.

The control is disabled while the call is in flight. A second click does not send a second call.

`data-mcp-pressed` and `aria-pressed` are the toggle state. Boot writes them from the result. It does not change them on click. A child with `data-mcp-pressed-show="on"` or `"off"` is shown from those attributes by the packaged CSS. `data-mcp-pressed-class` adds its classes while the control is pressed and removes them otherwise.

Read `pressed` as a boolean:

1. Use `structuredContent` when it is an object. Otherwise use the result object.
2. If that object has an own `data` object and `data.pressed` is a boolean, use `data.pressed`.
3. Otherwise, if the outer object's own `pressed` is a boolean, use that.
4. Any other value leaves the previous attributes in place.

Boot sets both attributes to `true` or `false`. On error, and when `pressed` is missing or not a boolean, it restores the attributes from before the click.

Tool-result strings stay on the existing binders. Text uses `textContent`. Rich text uses `data-mcp-html-field`. `pressed` is only that boolean. The runtime does not write result strings into HTML.

Boot applies that result as the open record only when it is that record (same `id`, or a root `records` collection while the widget has no `id`). Return the record you want painted, with its `id`. A result that is only `{ "pressed": true }`, or an action payload such as `{ "lists": [] }`, updates the control or region and leaves the open record in place.

A click on `[data-mcp-link]` still opens the link and does not call a tool. A click on `[data-mcp-call]` does not request fullscreen.

### Attribute contract

| Attribute | Value | Behavior |
| --- | --- | --- |
| `data-mcp-call` | Alias or registered tool name | A click calls that tool through `mcpUI.callTool`. A name that is not in the widget `actions` map does not call. |
| `data-mcp-args` | JSON object | Tool arguments. Omit it to send `{}`. A whole string value that is exactly `$record.<path>` or `$item.<path>` is replaced when the call is sent. Every other string stays as written. |
| `data-mcp-result` | Omitted | Willing to replace. The result replaces the open record only when it is that record (same `id`, or a root `records` collection while the widget has no `id`). |
| `data-mcp-result` | `local` | The result does not replace the open record. Pressed state updates on the triggering control only. |
| `data-mcp-result` | Region token | The result does not replace the open record. Boot paints the element whose `data-mcp-region` equals that token. The token is one letter, then letters, digits, `_`, or `-`. `local` is reserved. |
| `data-mcp-pressed-path` | Dotted field path | A real boolean at that path sets `data-mcp-pressed` and `aria-pressed`. Strings and numbers do not. When this attribute is set, `pressed` is not read. On a row, the same path sets the initial pressed state from the item. |
| `data-mcp-pressed-show` | `on` or `off` | A child of the control, or one wrapper that is not itself a call. `on` is shown when `data-mcp-pressed` or `aria-pressed` is `true`. `off` is shown otherwise. CSS does this. The script does not rewrite the slots. |
| `data-mcp-pressed-class` | Class tokens | Added while the control is pressed and removed otherwise. A token starts with a letter or `_`, then uses letters, digits, `_`, or `-`. Any other token is ignored. |
| `data-mcp-call-pressed` | Alias or registered tool name | When the control is already pressed, the click calls this tool instead of `data-mcp-call`. The actions map still has to contain it. An error restores the previous pressed attributes. |
| `data-mcp-args-pressed` | JSON object | Used instead of `data-mcp-args` only when the control is pressed and this attribute is present. Same JSON rules and the same `$record` / `$item` replacement. |
| `data-mcp-refresh` | Region tokens separated by spaces | After a successful button or form call, boot re-runs each `data-mcp-load` whose element or region matches a token. An invalid token does not call. An error does not refresh. The load does not replace the open record. |
| `data-mcp-reset-on-success` | Presence-only | On a `data-mcp-form`, a successful submit calls `form.reset()`, then closes the nearest enclosing `<details>` if one exists. An error does neither. |
| `data-mcp-close-on-success` | Presence-only | On a `data-mcp-form`, a successful submit hides the form and, if the card is fullscreen, requests `inline`. An error does neither. Works with or without `data-mcp-reset-on-success`. |
| `data-mcp-form-close` | Same token as `data-mcp-form` | A click hides that form and, if the card is fullscreen, requests `inline`. No tool call. |
| `data-mcp-pressed-any` | Region token | Sets this control's `data-mcp-pressed` and `aria-pressed` when any pressed control in that region is pressed. Boot recomputes after a load, a toggle, a rollback, and a refresh. |
| `data-mcp-load` | Alias or registered tool name | After start, boot calls that tool. It tries again when widget data changes until the call is sent. The result paints this element and does not replace the open record. Set `data-mcp-result` to paint a named region instead. List templates, empty copy, and forms for that paint are found inside this node first, then anywhere in the document that shares its `data-mcp-region` name. |
| `data-mcp-region` | Same token as `data-mcp-result` | The element that receives a named result. Text and sanitized HTML binders inside it read that result. A list template, `[data-mcp-list-empty]` node, or `[data-mcp-form]` outside the load node matches when it has this name, or sits inside an element that does. Boot re-queries the name at paint time. |
| `data-mcp-skip` | Presence-only | Boot ignores this element and its subtree: bind/paint (lists, text, pressed, regions, loads, refresh) and document click/submit/Enter delegation. No `preventDefault` and no tool calls. The skip follows the node if FlatPack `ensureMenuInBody` moves it, including onto `document.body`. `mcpUI` APIs still work. |

`$record` is the current widget data from `mcpUI.data()`, including data that arrived after the HTML was rendered. `$item` is the current row from a `<template data-mcp-list-field>`. The path is one or more segments separated by dots. A segment starts with a letter or `_` and then uses letters, digits, or `_`. The whole string must be the reference. `$record.id` resolves. `id=$record.id`, `$record`, and `$record.id ` stay literal.

On `data-mcp-args`, a missing path does not call and does not send null. On a form field, a missing path is omitted and the form still submits. A value that is present and null is sent as null. Numbers, booleans, strings, objects, and arrays are sent as JSON values. They are not written into HTML.

When the path is missing on `data-mcp-args`, or the tool call fails, `[data-mcp-status]` shows the error when that node exists. If it does not, boot writes a `role="alert"` `.mcp-ui-error` message next to the form or control. The text is assigned with `textContent`. A failed call restores the previous pressed attributes. The open record stays in place for `local` and for a named region.

A later record update does not clear a region painted by `data-mcp-load` or `data-mcp-result`. A row keeps the boolean written by `data-mcp-pressed-path`, so painting the row again keeps the toggle. A list membership row uses `data-mcp-pressed-path="contains"` so each `list_lists` item and each `add_to_list` / `remove_from_list` result that includes a boolean `contains` sets pressed state. Use `data-mcp-call-pressed` for the remove tool. A result with no boolean `contains` leaves the current pressed attributes. After a refresh rebuild, a missing or null pressed-path value restores the previous pressed state for that item `id`. An explicit boolean always wins. Items with no id do not carry over. That 0.13.5 pressed carry-over is deprecated in favor of a gem-owned controller. Presskits still uses it, and the behavior is unchanged. Those action payloads still do not replace the open record.

`$item` works on every list template. `data-mcp-item-id` and expand-to-show stay on root `records` cards only.

```html
<p data-mcp-text="title"></p>
<p data-mcp-region="stamp" data-mcp-text="stamp_label">Not stamped yet</p>
<button type="button" data-mcp-call="catalog.stamp" data-mcp-args='{"parent_id":"$record.id"}' data-mcp-result="stamp" data-mcp-pressed-path="stamped">Stamp it</button>
<ul data-mcp-load="catalog.choices" data-mcp-region="choices" data-mcp-args='{"parent_id":"$record.id"}'>
  <template data-mcp-list-field="items">
    <li>
      <span data-mcp-text="name"></span>
      <div data-mcp-html-field="note"></div>
      <button type="button" data-mcp-call="catalog.choose" data-mcp-args='{"parent_id":"$record.id","choice_id":"$item.id"}' data-mcp-result="local" data-mcp-pressed-path="selected">Choose</button>
    </li>
  </template>
</ul>
<p data-mcp-status class="mcp-ui-status" hidden></p>
```

Register `catalog.stamp`, `catalog.choices`, and `catalog.choose` on the widget. A tool that exists only in the access grant still cannot be called.

### Open a form fullscreen

A press kit Contact button should open the existing web contact form, the way a modal opens on the web. Put the gem's existing form partial in the card with bridge attributes. Do not copy the form for the card.

```html
<button type="button" data-mcp-form="presskits.contact">Contact</button>
<form data-mcp-form="presskits.contact" data-mcp-close-on-success hidden>
  <!-- existing web partial: data-mcp-field, submit, and the rest -->
  <button type="button" data-mcp-form-close="presskits.contact">Close</button>
</form>
```

`data-mcp-form` on a non-form control names the tool. The click calls `mcpUI.requestDisplayMode("fullscreen")`, then shows the `form` whose `data-mcp-form` is that same value by removing `hidden`.

If the host does not list `fullscreen` in `availableDisplayModes`, the mode stays `inline` and the form still opens.

`data-mcp-form` on the `<form>` is the tool name or alias. A click on the submit control, Enter in a field, or the form `submit` event calls `mcpUI.callTool` with the `[data-mcp-field]` values. Reading those fields is the editor `collect` path: plain names, bracket names, checkboxes, and `data-mcp-type`. The click path still sends when the frame sandbox blocks native form submission. The form does not navigate. Submit controls are disabled while the call is in flight. A second submit does not send a second call. `data-mcp-reset-on-success` on that form, when present, calls `form.reset()` after a successful call and then sets the nearest enclosing `<details>` to closed. `data-mcp-close-on-success` hides the form after a successful call and, if the card is fullscreen, requests `inline`. An error keeps the typed fields, keeps the form open, and shows the 0.13.2 visible error. A `[data-mcp-form-close]` control hides the form and returns to inline with no tool call. When the host leaves fullscreen, boot hides any form that this opener revealed while going fullscreen. A form that opened inline stays until close or success.

The same `actions` gate applies. An unknown tool does not call.

After the form's `mcpUI.callTool` settles, boot dispatches a bubbling `CustomEvent` on the `<form>`:

- `mcp-ui:form-success` — after a successful call, once the result has been applied (`data-mcp-result`, refresh, `data-mcp-reset-on-success`, `data-mcp-close-on-success`). `event.detail` is `{ tool, result }`. `tool` is the form's `data-mcp-form` value. `result` is the same payload `callTool` resolves with (`structuredContent` when that is an object).
- `mcp-ui:form-error` — after a failed call, once the visible error has been shown. `event.detail` is `{ tool, error }`. `error` is the rejection value (`Error` with the same message boot would show). Success does not fire the error event, and a failure does not fire the success event.

A submit that never calls (busy form, missing collector, invalid result target, missing `mcpUI.callTool`) does not dispatch either event.

```javascript
form.addEventListener("mcp-ui:form-success", (event) => {
	const field = event.target.querySelector('[name="message"]')
	if (field) field.value = ""
	window.mcpUI.requestDisplayMode("inline")
})
```

Listen on the form, or on an ancestor — the events bubble. Do not wrap `window.mcpUI.callTool` to notice that the form finished.

A `[data-mcp-field]` value that is exactly `$record.<path>` or `$item.<path>` is replaced when the form is sent. Any other string stays as written. A missing path is left out of the payload and the form still submits. `data-mcp-args` on a click control still refuses when a path is missing and never sends null. `data-mcp-result` on the form means the same thing as on a button. Omit it to replace the open record. `local` keeps the record. A region token paints that region and keeps the record.

### Fill an image from data

Mark an `<img>` with `data-mcp-src-field="hero.image_url"`. Each data update copies that field into `src` when it is an absolute `https:` URL. `http:`, `javascript:`, `data:`, `blob:`, relative, protocol-relative (`//…`), malformed, whitespace-padded, credentialed (`user:pw@host`), and non-string values clear `src`. The binder does not throw.

Mark the same image with `data-mcp-alt-field="hero.alt"` to copy a string into `alt` with `setAttribute`. Nested paths use dots. Missing and non-string values leave the server-rendered `alt` alone. Markup in the string stays literal text.

Package the widget with empty `data` and an empty `src`. The tool result fills the image at runtime.

### Repeat a list template

Put the row markup in a `<template data-mcp-list-field="credits">`. Each array item becomes one clone after the template. Bindings inside the clone (`data-mcp-text`, `data-mcp-src-field`, `data-mcp-alt-field`, `data-mcp-link-field`, `data-mcp-html-field`, nested `data-mcp-list-field`) read that item, including dotted paths. Text is assigned with `textContent`. Images use the https-only rule. Missing, empty, and non-array values leave no copies. A later data update replaces the generated copies. A multi-root `<template>` renders nothing. Arrays of plain strings give empty clones.

A `data-mcp-load` result still paints templates inside that node first. If the host moves the menu (or the template, empty copy, or create form) elsewhere in the widget document, give those parts the same `data-mcp-region` name as the load node, or wrap them in an element that has it. Boot looks them up by that name on every paint, so a menu that appears after the first load still updates on the next refresh or named result. A different region name never receives that result.

A nested `<template data-mcp-list-field>` lives inside the row. Inner bindings resolve relative to the current item. They do not read or overwrite the outer record. Nesting can be any depth. Top-level templates still bind from the widget root.

```html
<template data-mcp-list-field="sections">
	<article>
		<h2 data-mcp-text="title"></h2>
		<div data-mcp-html-field="body"></div>
		<template data-mcp-list-field="images">
			<img data-mcp-src-field="url" data-mcp-alt-field="alt" alt="">
		</template>
		<template data-mcp-list-field="quotes">
			<figure>
				<p data-mcp-text="text"></p>
				<cite data-mcp-text="author.name"></cite>
			</figure>
		</template>
	</article>
</template>
```

`images` and `author.name` read the section item, not the press kit root. A root `[data-mcp-text="title"]` beside this list still binds the kit title.

### Repeat a collection of records

A list tool result `{ records: [ … ] }` paints one card per record only when the widget opts in. Put `<template data-mcp-list-field="records">` around the card, or put `data-mcp-list-field="records"` on the root child. A payload with a `records` key and no such mark still binds the packaged card as a single record.

Empty `records` shows a host `[data-mcp-list-empty]` node when one exists, or “Nothing here yet.” Hidden empty copy matches `[data-mcp-list-empty][hidden]`. Boot sets `data-mcp-list-layout` only when that template's parent holds the template, the generated `[data-mcp-list-item]` rows, and `[data-mcp-list-empty]` copy. Automatic `data-mcp-list-layout` is deprecated in favor of a gem-owned controller. Presskits still uses it. The 0.13.4 mixed-parent rule is unchanged. 3 or more items in that dedicated host become a horizontal scroll row (`data-mcp-list-layout="carousel"`) with the next card peeking (`flex-basis: min(260px, 80%)`), including on desktop. 2 items are a short row. 1 item is a single card. A parent that also holds a divider, form, or other controls is left stacked, so a picker menu does not lay out sideways. Nested lists such as credits stay ordinary lists. A hidden records template matches `[data-mcp-list-field="records"][hidden]`.

The carousel rules in `widget.css` are a stopgap. Hosts with an explicit records template should wrap it in FlatPack::OverflowRow (v0.2.13). Gap uses `--overflow-row-gap` when present, otherwise `--mcp-ui-gap`.

### Fill rich text from data

Mark a node with `data-mcp-html-field="body"`. Each data update parses the string in an inert document (`DOMParser`, or a `<template>` if that constructor is missing), then copies allowlisted nodes into the live element. The binder never assigns `innerHTML` on the live node.

Allowed tags are `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, `a`, `h2`, `h3`, `h4`, and `blockquote`. On `a`, only `href` is kept, and only when `mcpUI.httpsUrl` accepts it (absolute `https:` with no credentials). A kept https `href` also gets empty `data-mcp-link`, so a click calls `mcpUI.openLink` with that href. Every other attribute is stripped. `script`, `style`, `iframe`, `object`, `embed`, `svg`, `math`, `template`, `form`, `input`, and other dropped tags are removed with their content. Unknown tags unwrap to their children. Non-string values leave the node unchanged.

Package an empty node. The tool result fills it at runtime. Packaged JSON keeps the original string. Sanitizing happens in the widget, not in `Packager`.

## How Flatpack CSS and Stimulus get into widget HTML

`RecordingStudio::MCP_UI::Packager` inlines:

1. `app/assets/stylesheets/recording_studio_mcp_ui/widget.css`
2. FlatPack `variables.css` in full, then the rules in `application.css` whose selectors the rendered widget uses. `@import` in `application.css` does not load in the iframe and is dropped.
3. Host CSS from `configuration.compiled_css_path` — one local path or an array of local paths, in order (dummy uses Tailwind then `app/assets/stylesheets/mcp_ui_widget.css`). Only rules the widget HTML uses are kept, so a full Tailwind build is not copied into every resource.
4. Optional `stylesheet:` files from `register`. Those files are not purged. Later files win. Missing paths log a warning and are skipped. Relative paths are resolved from `Rails.root`. Pass an absolute path for files that live in another gem. Optional `safelist:` keeps extra host/FlatPack selectors that JavaScript may add after paint. Each `safelist:` entry must be a String or Symbol and cannot include `{` or `}`.
5. The official SDK IIFE (`vendor/ext-apps.iife.js`)
6. The host's prebuilt widget script from `configuration.widget_script_path`, when that file exists
7. `runtime.js`, `controllers/editor_controller.js`, and `boot.js`

Host CSS and the widget script are read from disk at package time. A missing CSS path is skipped. A configured `widget_script_path` that is not a file logs a warning and is skipped. `nil` leaves the script out and stays quiet. Do not pass URLs; CSP allows only inline style and script.

The document is a self-contained HTML page. It does not fetch host importmaps or layout assets at view time. The editor controller is Stimulus-shaped (`data-controller="mcp-editor"`) and talks only through `mcpUI`.

### Stimulus in the widget

The gem does not bundle Stimulus. Gems and the host register controller files. A rake task writes the esbuild entrypoint. The host builds one classic IIFE and points `widget_script_path` at that built file. `nil` leaves Stimulus out of the widget. The built file is copied in before the editor runtime.

From a gem `to_prepare` (or the host, for host-only controllers):

```ruby
RecordingStudio::MCP_UI.register_controller(
  "lists--board",
  path: Lists::Engine.root.join("app/javascript/lists/board_controller.js")
)
```

The identifier must be a Stimulus identifier (`lists--board`). The path must be an absolute path to an existing `.js` file. Registering the same identifier with the same path is reload-safe. A different path raises. Git-ignore `app/javascript/mcp_ui_widgets.js` and generate it before esbuild:

```bash
bin/rails recording_studio_mcp_ui:widgets:entrypoint
```

That task writes imports as absolute filesystem paths for esbuild, not importmap pins. It registers each identifier and sets `window.Stimulus`. Change the write path with `config.widget_entrypoint_path` (must resolve under `Rails.root`). When `FlatPack::Engine` is present, MCP UI registers FlatPack's `*_controller.js` files from the installed gem (demo controllers are skipped; TipTap, ApexCharts, and the Google Charts loader are skipped when the controller or one relative import uses those packages, including dynamic `import()`). Set `config.register_flatpack_controllers = false` to opt out.

```javascript
// esbuild.config.mjs
import * as esbuild from "esbuild"
import { execSync } from "node:child_process"
import path from "node:path"

const flatPack = execSync("bundle info --path flat_pack", { encoding: "utf8" }).trim()
const javascript = path.join(flatPack, "app/javascript/flat_pack")

await esbuild.build({
  entryPoints: ["app/javascript/mcp_ui_widgets.js"],
  bundle: true,
  format: "iife",
  platform: "browser",
  outfile: "app/assets/builds/mcp_ui_widgets.js",
  nodePaths: [path.resolve("node_modules")],
  alias: {
    flat_pack: javascript,
    "controllers/flat_pack": path.join(javascript, "controllers")
  }
})
```

Gem controllers that import with relative paths do not need an alias. FlatPack controllers still import `flat_pack/...` and `controllers/flat_pack/...`, so those two aliases stay until FlatPack uses relative imports. Install `@hotwired/stimulus` and `esbuild` in the host.

```ruby
config.widget_script_path = Rails.root.join("app/assets/builds/mcp_ui_widgets.js")
```

TipTap (`@tiptap/core`), ApexCharts, the Google Charts loader, remote search, and any controller `fetch()` still cannot run: the sandbox CSP has `connect-src 'none'`. Drag-reorder that only changes the DOM still runs. A PATCH to `orderable_url` or `reorder_url` does not. Send the new order on Save.

### Gem-owned controllers in the card

A gem such as lists keeps one web markup tree and its own Stimulus controller. It registers that file with `register_controller`. The host generates the entrypoint, bundles it with esbuild, and points `configuration.widget_script_path` at the IIFE. MCP UI inlines that file before `runtime.js` and `boot.js`.

Card mode is `window.mcpUI` being present. Do not sniff the host or the client.

Wait until the runtime is usable, then connect. Boot sets `data-mcp-ui-ready` on `document.documentElement` and dispatches `mcp-ui:ready` on `document` exactly once, after `mcpUI.start()` finishes initializing.

```javascript
function whenMcpReady(connect) {
	if (window.mcpUI && document.documentElement.hasAttribute("data-mcp-ui-ready")) {
		connect()
		return
	}
	document.addEventListener("mcp-ui:ready", connect, { once: true })
}
```

`window.mcpUI.data()` is the current open record. It includes `id` when the widget has one. It follows the 0.13.1 rule: a tool result replaces it only when that result is the same record. Read it. Do not mutate it.

Call tools through `mcpUI.callTool`. Do not `fetch`, post a form, or send a CSRF token. The iframe CSP does not allow those requests.

```javascript
const payload = await window.mcpUI.callTool("list_lists", { id: window.mcpUI.data().id }, { applyRecord: false })
```

That promise resolves to `structuredContent`. It rejects with a real `Error` whose `.message` is the user-facing text boot would show, including `isError` results, transport errors, and `Unknown action: <name>` for an alias or tool that is not in the widget `actions` map. The server still authorizes the mapped tool. Build DOM from the payload with `textContent` or `cloneNode`. Never assign `innerHTML`.

Put `data-mcp-skip` on the gem root, and on a FlatPack menu panel that `ensureMenuInBody` may move to `document.body`. The attribute is presence-only. Boot does not bind that subtree and does not handle clicks or submits inside it. `mcpUI.callTool` still runs.

### Structured save fields

Save reads `[data-mcp-field]` elements only.

- A plain name (`title`, or `data-mcp-field` without brackets) stays a string. Checkboxes are booleans. Unchecked radios are omitted.
- Bracket names follow form semantics, in DOM order: `sections[][title]` becomes an array of objects, `tags[]` becomes an array, and `user[name]` becomes an object. A new object starts when the same child key appears again on the last array element, so a drag that moves the row moves that object.
- `data-mcp-type="json"`, `"array"`, or `"object"` JSON-parses the value. Empty input becomes `null`, `[]`, or `{}`. A parse failure keeps the raw string.
- Disabled fields, file inputs, and buttons are skipped.

Hidden FlatPack inputs such as `id` and `_destroy` are collected only when they also have `data-mcp-field`. Names `__proto__`, `constructor`, and `prototype` are ignored.

A repeatable row opts in with `data-mcp-row` on the element that should move as a unit. `tr` and `li` are ordinary markup. Put `data-mcp-restore-order` on the editor (`data-controller="mcp-editor"`) when a data refresh should move those rows back to the order from connect, then write values by that position. Without the attribute, rows stay where they are and values bind in the current DOM order.

### Widget CSS tokens

A pressed Flatpack button (`.fp-button` with `data-mcp-pressed="true"` or `aria-pressed="true"`) uses the selected surface colors. The inset ring stays.

The packaged page (`html` / `body`) is transparent so the host shows through. A bare widget paints `--mcp-ui-surface` on `#mcp-ui-root` and on `.mcp-ui-card` / `.mcp-ui-form`. `#mcp-ui-root` is transparent only when a Flatpack card (`--card-background-color`) is its only child, so headers and actions beside a card stay on the light surface. Nested `.mcp-ui-card` / `.mcp-ui-form` inside that card are transparent so the card colour shows through. Widget CSS paints those Flatpack card classes from `--card-background-color` even when the host has not inlined Tailwind. Inputs keep a readable `--mcp-ui-surface` fill. A component that sets its own background still wins on that element.

The page is transparent only when the OS/browser color preference matches the host's color scheme; otherwise the browser paints a solid canvas (white on a dark host, black on a light host). Following the host theme is not implemented. Hosts that override `color-scheme` must target `:root[data-theme]` (the packager sets `data-theme` on `html`).

Override tokens (or any widget rule) in the host stylesheet:

```css
:root {
  --mcp-ui-background: transparent; /* page, default */
  --mcp-ui-surface: #fff;           /* card, default */
  --mcp-ui-surface-color: #1f1f1f;  /* card text, default */
  --mcp-ui-surface-scheme: light;   /* native controls on the card */
  --mcp-ui-padding: 1rem;
  --mcp-ui-font-family: ui-sans-serif, system-ui, sans-serif;
}
```

```ruby
RecordingStudio::MCP_UI.configure do |config|
  config.compiled_css_path = Rails.root.join("app/assets/stylesheets/mcp_ui_widget.css")
  config.widget_script_path = Rails.root.join("app/assets/builds/mcp_ui_widgets.js")
  config.resource_domains = ["https://cdn.example.com"]
end
```

`compiled_css_path` is required for FlatPack-styled widgets. Point it at a Tailwind build whose content globs scan every widget gem's ViewComponents. The packager copies only the utilities that appear in that widget's HTML. Inlined FlatPack `variables.css` supplies tokens. Missing files log a warning and are skipped. Later files win. A gem that ships its own widget CSS should pass `stylesheet:` on `register` instead of asking the host to inline a second full sheet. To keep a compiled app stylesheet and still tweak the widget, pass both:

```ruby
config.compiled_css_path = [
  Rails.root.join("app/assets/builds/tailwind.css"),
  Rails.root.join("app/assets/stylesheets/mcp_ui_widget.css")
]
```

MCP Apps hosts build the iframe CSP from `_meta.ui.csp.resourceDomains`. Default is `[]`, which blocks remote images. Set `resource_domains` to absolute `https:` origins (scheme, host, optional port only). `http:`, paths, queries, fragments, credentials, and wildcards are dropped with a warning. ActiveStorage redirect URLs need both the app origin and the storage or CDN origin.

A widget can add origins with `resource_domains:` on `register`. They merge with the host list, de-duplicated. Lookup metadata does not include them.

`connectDomains`, `frameDomains`, and `baseUriDomains` stay `[]`. The in-document `Content-Security-Policy` (`Packager::CSP`) still allows `img-src data: https:` and is unchanged: that policy is inside the HTML. ChatGPT and other MCP Apps hosts enforce the `_meta` list on the iframe.

## Internationalization

The gem ships English only under `recording_studio.mcp_ui.editor.*` in `config/locales/en.yml` for editor status copy. Packaged documents copy those strings into `#mcp-ui-config` as `i18n.editor` so the CSP-isolated editor controller can read them. Hosts override by defining the same keys in their own `config/locales`. JS keeps the previous English literals as fallbacks when a key is missing. Runtime `Error` messages from `mcpUI.execute` stay English literals.

## Data, editing, and security

- One widget definition is reused for many records.
- Local form state is temporary. Recording Studio remains the source of truth.
- Validation and authorization failures return structured errors. Successful saves replace widget data.
- If the API supplies a revision, a stale save returns a conflict instead of overwriting.
- Packaged HTML strips keys matching token/secret/password/authorization/api_key/credential.
- CSP defaults to no network, no frames, inline script/style only. Opening a link does not change CSP. The host opens it. Remote images need `resource_domains` in `_meta.ui.csp.resourceDomains`.
- Treat tool-result data as untrusted. Escape it in components unless you bind it with `data-mcp-html-field`, which sanitizes to the allowlist above. `pressed` is accepted only as a boolean. `mcpUI.openLink` allows only absolute `http:` and `https:` URLs.

## Dummy app

Sign in at `/users/sign_in` with `admin@admin.com` / `Password123!`.

- Demo A: `/demos/:id` — project card in an MCP Apps iframe (Accessible `:view` on the current workspace). Open project reads `url` from the tool result (`https://example.com/demos/<id>`) and asks the host to open it. Pin calls `projects.pin`. Stamp it sends `$record.id` and paints a named region. Choices loads rows when the card opens, and each Choose button toggles that row without replacing the project. Leave a note opens the `projects.note` form in fullscreen, or inline when the host does not list fullscreen. The dummy host answers those tools. They are not API endpoints.
- Demo B: `/demos/:id/edit` — editor that POSTs to `Demo::ProjectUpdate` (Accessible `:edit` on the current workspace). Status, Save, and Cancel are FlatPack components; the form uses `p-6`. Dummy Tailwind in `compiled_css_path` styles them in the packaged document.
- Packaged document: `/demos/:id/document?widget=projects.preview`

The demo save path is a test stand-in. It never reports a successful save unless the Project row was updated. Access does not come from request params.

## Testing

```bash
bundle exec rake test
bundle exec rake test:dummy
node --test test/javascript/*_test.js
```

## Required external work

Documented in [docs/api_mcp_integration.md](docs/api_mcp_integration.md): `ui:` on API registrations, MCP `resources/list` and `resources/read` for `ui://`, and ordinary tool authorization for widget calls.
