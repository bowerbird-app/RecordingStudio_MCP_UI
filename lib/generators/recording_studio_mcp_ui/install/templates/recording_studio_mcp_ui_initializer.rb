# frozen_string_literal: true

RecordingStudio::MCP_UI.configure do |config|
  # nil uses RecordingStudio.configuration.layout, then recording_studio/default_layout.
  # config.layout = RecordingStudio::DEFAULT_LAYOUT

  # Local CSS file(s) inlined after the gem's widget.css (and Flatpack CSS, when
  # Flatpack is installed). Later files win. Missing paths log a warning and are
  # skipped. Never a URL. Point this at a Tailwind build whose content globs
  # scan every widget gem's components. Only selectors the widget HTML uses are
  # kept. Widget gems that ship their own sheet should pass stylesheet: on
  # register instead of relying on this file remaining un-purged.
  # Relative stylesheet: paths on register resolve from Rails.root. Pass
  # safelist: for extra selectors JavaScript may add after paint.
  #
  # Widget tokens (override in host CSS):
  #   --mcp-ui-background      (page, default: transparent)
  #   --mcp-ui-surface         (card, default: #fff)
  #   --mcp-ui-surface-color   (card text, default: #1f1f1f)
  #   --mcp-ui-surface-scheme  (native controls, default: light)
  #
  # config.compiled_css_path = Rails.root.join("app/assets/stylesheets/mcp_ui_widget.css")
  # config.compiled_css_path = [
  #   Rails.root.join("app/assets/builds/tailwind.css"),
  #   Rails.root.join("app/assets/stylesheets/mcp_ui_widget.css")
  # ]
  #
  # Prebuilt widget script, inlined before the editor runtime. Gems register
  # Stimulus controllers with RecordingStudio::MCP_UI.register_controller.
  # Run `bin/rails recording_studio_mcp_ui:widgets:entrypoint` before esbuild
  # to write app/javascript/mcp_ui_widgets.js (git-ignore that file). Point this
  # at the built IIFE. nil leaves Stimulus out. A missing file logs a warning
  # and is skipped. Never a URL.
  #
  # config.widget_script_path = Rails.root.join("app/assets/builds/mcp_ui_widgets.js")
  # config.widget_entrypoint_path = Rails.root.join("app/javascript/mcp_ui_widgets.js")
  # Must resolve under Rails.root.
  # config.register_flatpack_controllers = false
  #
  # Absolute https origins allowed in _meta.ui.csp.resourceDomains so MCP Apps
  # hosts can load cover images. Default is []. No path, query, fragment,
  # credentials, or wildcards (wildcards are rejected on purpose; narrower than
  # the spec). The host also uses this list for script, style, and font sources.
  # Packager::CSP in the HTML still blocks those. ActiveStorage redirect URLs
  # need the app origin and the storage/CDN origin.
  #
  # config.resource_domains = [
  #   "https://cdn.example.com",
  #   "https://app.example.com"
  # ]
end
