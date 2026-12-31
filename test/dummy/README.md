# Dummy App

This Rails app exists to validate RecordingStudio MCP UI in a real host application.

## What It Covers

- Devise authentication with a seeded admin user
- `Current.actor` wiring for Recording Studio events
- Root workspace plus seeded folder and page recordables
- Recording Studio default layout, FlatPack assets, and Tailwind source scanning
- Two MCP UI demos: a Project card and a Project editor (Status is FlatPack Select; Save/Cancel are FlatPack Buttons; the form uses `p-6`, styled by dummy Tailwind in `compiled_css_path`). The card's Open project button is a FlatPack button with `data-mcp-link-field="url"`. See it big is `[data-mcp-expand]`. Pin is `data-mcp-call="projects.pin"`. Leave a note is `data-mcp-form="projects.note"` and opens a FlatPack text field. The payload `url` is `https://example.com/demos/<id>`. Preview registers `show`, `pin`, `note`, `stamp`, `choices`, `choose`, `groups`, `star`, `unstar`, and `group`. The dummy host answers `projects.pin`, `projects.note`, `projects.stamp`, `projects.choices`, `projects.choose`, `projects.groups`, `projects.star`, `projects.unstar`, and `projects.group`. Star calls `projects.star` when off and `projects.unstar` when on. Add group refreshes the groups load. Any starred fills when a row is starred. Stamp it sends `$record.id` into a named region. Choices loads rows into the card and each Choose button toggles from the row without replacing the project. They are not API endpoints. It sets the iframe height from `ui/notifications/size-changed`, so the card's padding is not clipped by `min-h-96`. Preview needs Accessible `:view` on the current workspace; save needs `:edit`. The editor has no repeatable rows. A host that adds them marks each row with `data-mcp-row` and, when reset should restore connect order, puts `data-mcp-restore-order` on the editor. `npm run build:widgets` runs `recording_studio_mcp_ui:widgets:entrypoint` then esbuild, and writes `app/assets/builds/mcp_ui_widgets.js`, which packaged documents inline. The generated `app/javascript/mcp_ui_widgets.js` is git-ignored.
- Mounted `RecordingStudio::Engine` route behavior inside a host app. MCP UI widgets are packaged in-process; the dummy does not mount the MCP UI engine.
- Recording Studio Logs run tables (`bin/rails generate recording_studio_logs:migrations`) so MCP usage logging can write during dummy tests.
- MCP 0.57 event-delivery tables and MCP 0.58 usage-log columns (`api_key`, `error_code`, `error_class`, `error_message`). Attachable 0.49 rights confirmation and slot columns.
- Dummy-only `/docs/*` pages for gem-specific onboarding

## Quick Start

```bash
cd test/dummy
bundle install
bin/rails db:setup
bin/dev
```

Then open the app and sign in with:

- Email: `admin@admin.com`
- Password: `Password123!`

Dev defaults (override with env):

- `DUMMY_ADMIN_EMAIL` — default `admin@admin.com`
- `DUMMY_ADMIN_PASSWORD` — default `Password123!`

## MCP over a tunnel

The dummy mounts API, Oauth, MCP, Users, and the well-known discovery routes. The editor calls the real tool name `projects.update`. The card's pin, note, stamp, choices, and choose actions are answered by the demo host, not by API endpoints.

```bash
cd test/dummy
bundle install
bin/rails db:prepare
bin/rails db:seed
DUMMY_ALLOWED_HOST=your-subdomain.ngrok-free.app \
DUMMY_ALLOWED_ORIGINS=https://your-mcp-apps-client.example \
bin/rails server -b 0.0.0.0 -p 3000
```

In another terminal:

```bash
ngrok http 3000
```

Add the public MCP URL in any MCP Apps client (connector or Developer Mode):

```
https://your-subdomain.ngrok-free.app/recording_studio_mcp
```

Set `DUMMY_ALLOWED_HOST` to the ngrok hostname (no scheme). Set `DUMMY_ALLOWED_ORIGINS` to a comma-separated list of browser origins that may call MCP. Do not commit those values.

Sign in at `/users/sign_in`, then Connect **Seed MCP App** in Oauth so the client has an Accessible grant.

## Useful Routes

- `/` - dummy app home page and MCP UI demo links
- `/demos/:id` - read-only project card
- `/demos/:id/edit` - project editor
- `/recording_studio` - redirects to `/` while the mounted Recording Studio engine stays available under that prefix for non-root routes
- `/users/sign_in` - Devise sign-in page
- `/docs/install`, `/docs/config`, `/docs/recordable_types`, `/docs/recordings_tree`, `/docs/gem_views`, `/docs/methods` - dummy-only starter pages
- `/up` - Rails health check
- `/recording_studio_mcp` - Streamable HTTP MCP endpoint
- `/recording_studio_oauth` - Oauth Connect
- `/recording_studio_api` - same actions as MCP, over HTTP
- `/.well-known/oauth-protected-resource/recording_studio_mcp` - MCP protected-resource metadata
