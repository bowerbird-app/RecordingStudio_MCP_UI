# RecordingStudio API and MCP integration spec

This gem does not modify RecordingStudio API or RecordingStudio MCP. Those gems need the following additions so MCP Apps can discover widgets.

## Ownership

- MCP UI owns widget definitions, rendering, and HTML packaging.
- RecordingStudio API owns operations, schemas, access grants, and versioning.
- RecordingStudio MCP owns MCP transport, tool exposure, and `resources/read`.

Do not auto-create an MCP tool because a widget was registered. An API operation must associate itself with a widget identifier.

## RecordingStudio API additions

Keep `RecordingStudioApi.register_endpoint` / `register_capability_action` / `register_recordable_type_api` as the only action registries.

### 1. Optional `ui:` on existing registrations

```ruby
RecordingStudioApi.register_endpoint(
  "presskits.edit",
  http_verb: :patch,
  path: "presskits/:id",
  handler: Presskits::Edit,
  ui: "presskits.editor"
)

RecordingStudioApi.register_capability_action(
  :update_presskit,
  capability: :presskits,
  handler: Presskits::Update,
  ui: "presskits.editor"
)
```

Store `ui` on the existing endpoint/action object as a string widget id. Do not store widget HTML or component classes in the API gem.

### 2. Lookup helpers

```ruby
RecordingStudioApi.ui_for(action_name, api: :public, version: nil)
# => "presskits.editor" or nil

RecordingStudioApi.actions_for_ui("presskits.editor", api: :public, version: nil)
# => registered action objects whose metadata.ui matches
```

Honor named API surfaces and version profiles the same way capability lookup already does.

### 3. Contribution contract

Third-party gems continue to register API operations in their own engines. They additionally pass `ui:`. MCP UI registration stays in the third-party engine:

```ruby
RecordingStudio::MCP_UI.register(
  "presskits.editor",
  component: Presskits::EditorComponent,
  mode: :edit,
  actions: { save: "presskits.update" }
)
```

The API string (`presskits.update`) is the MCP tool name the widget runtime sends to `app.callServerTool`.

## RecordingStudio MCP additions

### 1. Discover UI from API metadata

When building a tool from an API operation, if `RecordingStudioApi.ui_for(action)` is present and `RecordingStudio::MCP_UI.find(id)` succeeds, add MCP Apps tool metadata:

```json
{
  "_meta": {
    "ui": {
      "resourceUri": "ui://presskits/editor"
    }
  }
}
```

Do not invent a second association table.

### 2. Serve UI resources

Implement `resources/list` and `resources/read` for `ui://` URIs. Read by calling:

```ruby
document = RecordingStudio::MCP_UI.package(widget_id, data: structured_tool_result)
document.to_mcp_resource
```

MCP obtains the HTML from MCP UI in-process. Do not HTTP-proxy through RecordingStudio API to fetch the widget.

MIME type: `text/html;profile=mcp-app`.

`document.to_mcp_resource` already sets `_meta.ui.csp` using the standard MCP Apps keys. `resourceDomains` comes from `RecordingStudio::MCP_UI.configure { |c| c.resource_domains = [...] }` plus optional `resource_domains:` on `register`. Default is `[]`. Each entry must be an absolute `https:` origin (scheme, host, optional port). Invalid values are dropped with a warning. Wildcards are rejected on purpose; that is stricter than the MCP Apps spec. At the host, `resourceDomains` also governs script, style, and font sources. In-document `Packager::CSP` still blocks those (`script-src`/`style-src` `'unsafe-inline'` only, `font-src data:`). `connectDomains`, `frameDomains`, and `baseUriDomains` stay `[]`. Pass those `_meta` keys through on `resources/read`. Do not add host-specific or ChatGPT keys.

Hosts must set `compiled_css_path` to a Tailwind build whose content globs include every widget gem's components. That path is required for FlatPack-styled widgets: inlined FlatPack `variables.css` is tokens, not the utility classes. The packager keeps only selectors used by the rendered widget, so the host can still point at a full app Tailwind file. A widget gem can also pass `stylesheet:` on `register` for CSS that must not be purged. Relative `stylesheet:` paths are resolved from `Rails.root`. Pass `safelist:` for extra selectors the trim must keep. A missing path logs a warning and is skipped, which produces an unstyled widget. Cover images from ActiveStorage need the app origin and the storage or CDN origin in `resource_domains`.

The packaged HTML still includes `Packager::CSP` (`img-src data: https:`). That in-document policy is unchanged. MCP Apps hosts that sandbox the iframe use `_meta.ui.csp.resourceDomains`, not the HTML meta tag.

The packaged document already includes the widget's alias-to-tool-name map. Widget JS calls `mcpUI.execute("save", payload)`. The runtime looks up `save` and calls `app.callServerTool({ name: "presskits.update", arguments })`. That is an ordinary MCP `tools/call`. The server's normal tool authorization applies. MCP does not resolve action aliases and does not wire `action_executor` or `visibility_checker`.

`data-mcp-call` and `data-mcp-form` use `mcpUI.callTool`. The value must be an alias or a tool name in that widget's `actions` map. Anything else is rejected and no `tools/call` is sent. A tool that sits inside the access grant, and is not registered on the widget, cannot be invoked from the widget HTML. `mcpUI.execute` still accepts aliases only. When one string is both an alias and another action's tool name, `callTool` uses the alias.

`data-mcp-args` is a JSON object sent as the tool arguments. Malformed JSON, non-objects, and a top-level `__proto__`, `constructor`, or `prototype` key do not call. `data-mcp-pressed` and `aria-pressed` are written from a boolean `pressed` on the result, not on click, unless `data-mcp-pressed-path` names a different field. Read `structuredContent` when it is an object, otherwise the result. Prefer an own `data.pressed` when `data` is an object and that `pressed` is a boolean. Otherwise use an own boolean `pressed` on the outer object. Other values leave the previous attributes. On error, boot restores them. The control is disabled while the call is in flight.

### Attribute contract

These attributes are generic. They do not name a product tool, record type, or field.

| Attribute | Value | Behavior |
| --- | --- | --- |
| `data-mcp-call` | Alias or registered tool name | A click calls that tool through `mcpUI.callTool`. A name that is not in the widget `actions` map does not call. |
| `data-mcp-args` | JSON object | Tool arguments. Omit it to send `{}`. A whole string value that is exactly `$record.<path>` or `$item.<path>` is replaced when the call is sent. Every other string stays as written. A missing path does not call and does not send null. |
| `data-mcp-result` | Omitted | Willing to replace. The result replaces the open record only when it is that record (same `id`, or a root `records` collection while the widget has no `id`). |
| `data-mcp-result` | `local` | The result does not replace the open record. Pressed state updates on the triggering control only. |
| `data-mcp-result` | Region token | The result does not replace the open record. Boot paints the element whose `data-mcp-region` equals that token. The token starts with a letter and then uses letters, digits, `_`, or `-`. `local` is reserved. |
| `data-mcp-pressed-path` | Dotted field path | A real boolean at that path sets `data-mcp-pressed` and `aria-pressed`. Strings and numbers do not. When this attribute is set, `pressed` is not read. On a row, the same path sets the initial pressed state from the item. |
| `data-mcp-pressed-show` | `on` or `off` | Child of the control, or one non-call wrapper. `on` shows when `data-mcp-pressed` or `aria-pressed` is `true`. `off` shows otherwise. Packaged CSS only. |
| `data-mcp-pressed-class` | Class tokens | Added while pressed, removed otherwise. A token starts with a letter or `_`, then letters, digits, `_`, or `-`. Other tokens are ignored. |
| `data-mcp-call-pressed` | Alias or registered tool name | Used instead of `data-mcp-call` when the control is already pressed. Still has to be in `actions`. An error restores the previous pressed attributes. |
| `data-mcp-args-pressed` | JSON object | Used instead of `data-mcp-args` when the control is pressed and this attribute is present. Same JSON and `$record` / `$item` rules. |
| `data-mcp-refresh` | Region tokens separated by spaces | After a successful button or form call, re-run each `data-mcp-load` whose element or region matches a token. An invalid token does not call. An error does not refresh. The load does not replace the open record. |
| `data-mcp-reset-on-success` | Presence-only | On a `data-mcp-form`, a successful submit calls `form.reset()`, then closes the nearest enclosing `<details>` if one exists. An error does neither. |
| `data-mcp-close-on-success` | Presence-only | On a `data-mcp-form`, a successful submit hides the form and, if the card is fullscreen, requests `inline`. An error does neither. Works with or without `data-mcp-reset-on-success`. |
| `data-mcp-form-close` | Same token as `data-mcp-form` | A click hides that form and, if the card is fullscreen, requests `inline`. No tool call. |
| `data-mcp-pressed-any` | Region token | Sets this control's pressed attributes when any pressed control in that region is pressed. Recomputed after loads, toggles, rollbacks, and refreshes. |
| `data-mcp-load` | Alias or registered tool name | After start, boot calls that tool. It tries again when widget data changes until the call is sent. The result paints this element and does not replace the open record. Set `data-mcp-result` to paint a named region instead. List templates, empty copy, and forms are found inside this node first, then anywhere in the document that shares its `data-mcp-region` name. |
| `data-mcp-region` | Same token as `data-mcp-result` | The element that receives a named result. A list template, `[data-mcp-list-empty]` node, or `[data-mcp-form]` outside the load node matches when it has this name, or sits inside an element that does. Boot re-queries the name at paint time. |
| `data-mcp-skip` | Presence-only | Boot ignores this element and its subtree for bind/paint and for document click/submit/Enter delegation. The skip follows the node if it is moved, including onto `document.body`. `mcpUI` APIs still work. |

`$record` reads `mcpUI.data()` at call time, not the data that was present when the HTML was rendered. `$item` reads the current row from a `<template data-mcp-list-field>`. A path segment starts with a letter or `_` and then uses letters, digits, or `_`. The whole string must be the reference. On `data-mcp-args`, a missing path does not call and does not send null. On a form field, a missing path is omitted and the rest of the payload is sent. A present null is sent as null. Resolved values stay JSON values. Text from a result still uses `textContent`. Rich text still uses `data-mcp-html-field`. Neither path assigns `innerHTML`. A membership row uses `data-mcp-pressed-path="contains"` with `data-mcp-call-pressed` for the remove tool. Boot reads that boolean from each list item on load or refresh, and from an add or remove result. A result without boolean `contains` leaves the current pressed attributes. After a list rebuild, a missing or null pressed-path value restores the previous pressed state for that item `id` (or `data-mcp-item-id`). An explicit boolean always wins. Items with no id do not carry over. That 0.13.5 carry-over is deprecated in favor of a gem-owned controller. Presskits still uses it, and the behavior is unchanged. Those results still follow the open-record rule.

Automatic `data-mcp-list-layout` applies only when the records template's parent holds that template, `[data-mcp-list-item]` rows, and `[data-mcp-list-empty]` copy. Mixed parents stay stacked. Dedicated collection hosts keep `empty` / `single` / `row` / `carousel`. That automatic layout CSS is deprecated. Prefer a gem-owned controller. Presskits still uses it, and the behavior is unchanged.

`[data-mcp-status]` shows a missing path or a failed call when that node exists. If it does not, boot writes a `role="alert"` `.mcp-ui-error` node next to the form or control and sets the message with `textContent`. A failed call restores the previous pressed attributes. `local` and a named region leave the open record in place. A later record update does not clear a region painted by a load or a named result. `$item` works on every list template. `data-mcp-item-id` and expand-to-show stay on root `records` cards only. List parts that live outside the load node still paint when they share that region's `data-mcp-region` name. Nodes inside the load node still win. Different region names never cross-bind.

`mcpUI.callTool(name, payload, { applyRecord: false })` is the same opt-out for a programmatic call. Omitting the third argument is still willing to replace, but only when the unwrapped payload is the open record: it has an `id` that matches the current widget `id`, or the widget has no `id` yet and the payload does. A root `records` collection matches when the widget is empty or already a `records` collection. `mcpUI.execute` uses that same open-record rule, so a save that returns the same `id` still applies and an alias whose result is `{ lists: […] }` or `{ ok: true, list_id: … }` does not. `data-mcp-load`, `data-mcp-refresh`, and `{ applyRecord: false }` never replace. `ontoolresult` for a result the widget itself triggered with `callServerTool` does not replace either. The actions-map gate is unchanged.

`data-mcp-form` on a button requests `fullscreen`, then reveals the matching form. If the host does not list `fullscreen`, the form opens inline. Use the gem's existing web form partial with these attributes. Do not copy the form for the card. A click on the submit control, Enter in a field, or the form `submit` event reads `[data-mcp-field]` with the editor field collector and calls that tool. A field value that is exactly `$record.<path>` or `$item.<path>` is replaced. Any other string stays. A missing path is omitted from the payload and the form still submits. `data-mcp-args` still refuses when a path is missing. `data-mcp-result` on the form matches a button: omit it to replace the open record, `local` to keep it, or a region token to paint that region and keep the record. `data-mcp-reset-on-success` on the form, when present, calls `form.reset()` after a successful call and closes the nearest enclosing `<details>` if one exists. `data-mcp-close-on-success` hides the form after a successful call and, if the card is fullscreen, requests `inline`. An error does neither. A `[data-mcp-form-close]` control hides that form and returns to inline with no tool call. When the host returns to inline, boot hides any form that the opener revealed while going fullscreen. A form that opened inline stays until close or success. The click still sends when the frame sandbox blocks native form submission. Tool-result text stays on `textContent` or `data-mcp-html-field`. `pressed` is not copied into HTML as a string.

A tool result that opens or updates a widget uses this shape in `structuredContent`:

- Record fields at the top level (`id`, `title`, …), or
- `{ "ok": true, "data": { …record fields }, "contextUpdate": "…" }`

The view unwraps `data` when present and treats `contextUpdate` as the optional model-context string (camelCase, not `context_update`). Editor fields re-bind from that record only when data changes, not when the form is marked dirty.

A packaged widget may ship empty `data` and bind the record at runtime. `data-mcp-text`, `data-mcp-link-field`, `data-mcp-src-field`, `data-mcp-alt-field`, and `data-mcp-html-field` take a dotted field path. `data-mcp-src-field` on `<img>` writes `src` only for absolute `https:` URLs. `data-mcp-alt-field` writes `alt` with `setAttribute` only when the value is a string. `data-mcp-html-field` copies allowlisted rich text (`p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, `a`, `h2`, `h3`, `h4`, `blockquote`). On `a`, only an absolute `https:` `href` is kept, and a kept href also gets empty `data-mcp-link`. Parse is inert (`DOMParser` or `<template>`). The live node is filled from copied nodes, not `innerHTML`. `<template data-mcp-list-field>` clones once per array item. Nested templates bind relative to the current item. An opted-in root `records` list (`data-mcp-list-field="records"` on a template or the root child) clones the item card and lays the copies out as a single card, a short row, or a peeking horizontal carousel. Empty `records` show a host `[data-mcp-list-empty]` node when one exists, or “Nothing here yet.” The carousel CSS is a stopgap; hosts with an explicit template should wrap it in FlatPack::OverflowRow (v0.2.13). Text uses `textContent`. This gem does not include press-kit screens.

### Gem-owned controllers in the card

A gem such as lists keeps one web markup tree and its own Stimulus controller. The host bundles that controller into the same esbuild IIFE as FlatPack's dropdown, then sets `configuration.widget_script_path` to that file. MCP UI inlines it before `runtime.js` and `boot.js`. See the README Stimulus section for the esbuild IIFE shape.

Card mode is `window.mcpUI` being present. Do not sniff the host or the client.

Once `window.mcpUI` is fully usable, boot sets `data-mcp-ui-ready` on `document.documentElement` and dispatches `mcp-ui:ready` on `document` exactly once. A controller that connects later can read the attribute. Wait for `window.mcpUI` plus the attribute, or listen for the event:

```javascript
function whenMcpReady(connect) {
	if (window.mcpUI && document.documentElement.hasAttribute("data-mcp-ui-ready")) {
		connect()
		return
	}
	document.addEventListener("mcp-ui:ready", connect, { once: true })
}
```

`window.mcpUI.data()` is the current open record (at least `{ id }` when the widget has one). It follows the 0.13.1 replace rule. Read it. Do not mutate it.

```javascript
const payload = await window.mcpUI.callTool("list_lists", { id: window.mcpUI.data().id }, { applyRecord: false })
```

The promise resolves to `structuredContent`. It rejects with a real `Error` whose `.message` is the same user-facing text `showCallError` would show (`isError` results, transport errors, or `Unknown action: <name>`). Do not put secret-looking data in that message. The name must be in the widget `actions` map. The server still runs its normal authorization. Do not `fetch`, post a form, or send a CSRF token. The iframe CSP does not allow those requests. Build DOM from the payload with `textContent` or `cloneNode`. Never assign `innerHTML`.

`data-mcp-skip` is presence-only. Put it on the gem root and on a menu panel that may move to `document.body`. Boot does not bind that subtree and does not handle clicks or submits inside it. `mcpUI.callTool` still runs.

### 3. Visibility

```ruby
RecordingStudio::MCP_UI.available?(
  widget_id,
  access_grant: grant,
  api: :public,
  version: "v1"
)
```

`available?` honors the widget's `available_if` hook. A registered widget is not globally visible. Displaying a field is not write permission. Writes go through the mapped tool and the server's existing access grant, named API, version, and Accessible checks.

### 4. Clients without MCP Apps

Keep structured tool results. If the client cannot load `ui://` resources, return the existing text/structured result. Do not fail the tool because UI packaging is unavailable.

### 5. Official MCP Apps SDK

Hosts and views use the official MCP Apps SDK (`@modelcontextprotocol/ext-apps`). This gem vendors the published View SDK and uses `App.connect`, `App.callServerTool`, `App.updateModelContext`, `App.openLink`, `App.requestDisplayMode`, `App.getHostContext`, and `App.onhostcontextchanged`. `App.openLink({ url })` is the `ui/open-link` request. Widget code calls `mcpUI.openLink`, which allows only absolute `http:` and `https:` URLs. `App.requestDisplayMode({ mode })` is the `ui/request-display-mode` request. Widget code calls `mcpUI.requestDisplayMode`, a click on `[data-mcp-expand]` requests `fullscreen`, and a click on `[data-mcp-form]` (the opener, not the form) requests `fullscreen` before the form is shown. After a successful submit, `data-mcp-close-on-success` hides the form and may request `inline`. `[data-mcp-form-close]` does the same with no tool call. When the host returns to inline, boot hides forms that opener revealed in fullscreen. On a root `records` card, boot calls `mcpUI.execute("show", { id })` in parallel with that request and falls back to `mcpUI.applyData(item)` if show fails. The collection is restored when the host stays inline or returns to inline. The runtime paints the host mode from `hostContext.displayMode` and host-context-changed notifications. When the host does not list the mode in `availableDisplayModes`, the call is a no-op and the widget stays inline. Do not add client sniffing, per-host branches, host-specific `_meta` keys, or protocol workarounds. If a client cannot render `text/html;profile=mcp-app`, return the structured tool result.

## Route helpers in rendered HTML

`RecordingStudio::MCP_UI.render` and `package` build the widget view from the host route set. Mounted engine proxies are included. Each path uses that engine's mount prefix. A partial inside the widget can call `recording_studio_lists.some_path` when the host mounted that engine under that name. Main app path helpers work in the same view. This generates URLs in the HTML only. The widget must not fetch those URLs. CSP and `openLink` checks are unchanged. There is no configuration hook.

## Circular dependencies

- MCP UI must not require `recording_studio_api` or `recording_studio_mcp`.
- API stores a string widget id only.
- MCP depends on both API and MCP UI.

## Dummy stand-in

`POST /demos/:id/save` exists only in `test/dummy`. It calls `Demo::ProjectUpdate`, the same persistence path a conventional request would use. It is not a second API registry.
