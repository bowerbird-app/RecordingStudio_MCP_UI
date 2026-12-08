# frozen_string_literal: true

require "test_helper"
require "fileutils"
require "nokogiri"
require "tmpdir"

class PackagerTest < Minitest::Test
  class UnsafeComponent < ViewComponent::Base
    def initialize(data:)
      super()
      @data = data
    end

    def call
      %(<p>#{ERB::Util.html_escape(@data['title'])}</p>).html_safe
    end
  end

  def setup
    RecordingStudio::MCP_UI.reset_registry!
    RecordingStudio::MCP_UI.register("projects.preview", component: UnsafeComponent, description: "card")
    @original_compiled_css_path = RecordingStudio::MCP_UI.configuration.compiled_css_path
    @original_resource_domains = RecordingStudio::MCP_UI.configuration.resource_domains
  end

  def teardown
    RecordingStudio::MCP_UI.configuration.compiled_css_path = @original_compiled_css_path
    RecordingStudio::MCP_UI.configuration.resource_domains = @original_resource_domains
    RecordingStudio::MCP_UI.reset_registry!
  end

  def test_package_builds_mcp_apps_document
    document = RecordingStudio::MCP_UI.package(
      "projects.preview",
      data: { title: "<script>alert(1)</script>", token: "secret-token", api_key: "abc" }
    )

    assert_equal "ui://projects/preview", document.uri
    assert_equal "text/html;profile=mcp-app", document.mime_type
    assert_includes document.html, "mcp-ui-root"
    assert_includes document.html, "Content-Security-Policy"
    policy = [
      "default-src 'none'",
      "script-src 'unsafe-inline'",
      "style-src 'unsafe-inline'",
      "img-src data: https:",
      "font-src data:",
      "connect-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-src 'none'",
      "form-action 'none'"
    ].join("; ")
    assert_includes document.html, %(content="#{policy}")
    assert_includes document.html, "mcpUI"
    assert_includes document.html, "McpApps"
    assert_includes document.html, "requestDisplayMode"
    assert_includes document.html, "[data-mcp-expand]"
    refute_includes document.html, "secret-token"
    refute_includes document.html, "<script>alert(1)</script>"
    assert_includes document.html, "&lt;script&gt;alert(1)&lt;/script&gt;"
    assert_equal "text/html;profile=mcp-app", document.to_mcp_resource[:mimeType]
    assert_equal(
      { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
      document.to_mcp_resource[:_meta][:ui][:csp]
    )
  end

  def test_to_mcp_resource_emits_configured_resource_domains
    RecordingStudio::MCP_UI.configuration.resource_domains = [
      "https://cdn.example.com",
      "https://cdn.example.com",
      "http://insecure.example.com"
    ]

    document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
    csp = document.to_mcp_resource[:_meta][:ui][:csp]

    assert_equal ["https://cdn.example.com"], csp[:resourceDomains]
    assert_equal [], csp[:connectDomains]
    assert_equal [], csp[:frameDomains]
    assert_equal [], csp[:baseUriDomains]
  end

  def test_to_mcp_resource_merges_widget_resource_domains
    RecordingStudio::MCP_UI.reset_registry!
    RecordingStudio::MCP_UI.configuration.resource_domains = ["https://cdn.example.com"]
    RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: UnsafeComponent,
      description: "card",
      resource_domains: ["https://images.example.com", "https://cdn.example.com"]
    )

    document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })

    assert_equal(
      ["https://cdn.example.com", "https://images.example.com"],
      document.to_mcp_resource[:_meta][:ui][:csp][:resourceDomains]
    )
  end

  def test_package_includes_alias_to_tool_name_map
    RecordingStudio::MCP_UI.register(
      "projects.editor",
      component: UnsafeComponent,
      mode: :edit,
      actions: { save: "projects.update" }
    )

    document = RecordingStudio::MCP_UI.package("projects.editor", data: { title: "Beach House" })
    config = JSON.parse(document.html[%r{id="mcp-ui-config">(?<json>.*?)</script>}m, :json])

    assert_equal "projects.update", config.fetch("actions").fetch("save")
    assert_equal "projects.editor", config.fetch("widgetId")
  end

  def test_package_includes_english_i18n_blob_for_js_runtime
    RecordingStudio::MCP_UI.register(
      "projects.editor",
      component: UnsafeComponent,
      mode: :edit,
      actions: { save: "projects.update" }
    )

    document = RecordingStudio::MCP_UI.package("projects.editor", data: { title: "Beach House" })
    config = JSON.parse(document.html[%r{id="mcp-ui-config">(?<json>.*?)</script>}m, :json])
    i18n = config.fetch("i18n")

    assert_equal "Saving…", i18n.dig("editor", "saving")
    assert_equal "Saved", i18n.dig("editor", "saved")
    assert_equal "Save failed", i18n.dig("editor", "save_failed")
    assert_equal "That field is missing.", i18n.dig("calls", "missing_field")
    assert_equal "That didn't work.", i18n.dig("calls", "failed")
    refute i18n.key?("runtime")
  end

  class RuntimeBindingComponent < ViewComponent::Base
    def initialize(data:)
      super()
      @data = data
    end

    def call
      <<~HTML.html_safe
        <p data-mcp-text="hero.title"></p>
        <img data-mcp-src-field="hero.image_url" data-mcp-alt-field="hero.alt" alt="">
        <ul>
          <template data-mcp-list-field="credits">
            <li>
              <span data-mcp-text="name"></span>
              <img data-mcp-src-field="photo.url" data-mcp-alt-field="photo.alt" alt="">
            </li>
          </template>
        </ul>
        <template data-mcp-list-field="sections">
          <article>
            <div data-mcp-html-field="body"></div>
            <template data-mcp-list-field="images">
              <img data-mcp-src-field="url" data-mcp-alt-field="alt" alt="">
            </template>
          </article>
        </template>
      HTML
    end
  end

  def test_package_keeps_empty_runtime_binding_placeholders
    RecordingStudio::MCP_UI.register(
      "generic.preview",
      component: RuntimeBindingComponent,
      description: "runtime bindings"
    )

    document = RecordingStudio::MCP_UI.package("generic.preview", data: {})
    config = JSON.parse(document.html[%r{id="mcp-ui-config">(?<json>.*?)</script>}m, :json])
    root = packaged_root(document.html)

    assert_equal({}, config.fetch("data"))
    assert_includes document.html, 'data-mcp-src-field="hero.image_url"'
    assert_includes document.html, 'data-mcp-alt-field="hero.alt"'
    assert_includes document.html, 'data-mcp-list-field="credits"'
    assert_includes document.html, 'data-mcp-src-field="photo.url"'
    assert_includes document.html, 'data-mcp-alt-field="photo.alt"'
    assert_includes document.html, 'data-mcp-list-field="sections"'
    assert_includes document.html, 'data-mcp-html-field="body"'
    assert_includes document.html, 'data-mcp-list-field="images"'
    assert_nil root.at_css("img[data-mcp-src-field='hero.image_url']")["src"]
    refute_includes document.html, "https://cdn.example"
  end

  def test_package_json_keeps_html_strings_without_sanitizing_or_double_escape
    document = RecordingStudio::MCP_UI.package(
      "projects.preview",
      data: { body: "<p>Hi &amp; <strong>band</strong></p>" }
    )
    config = JSON.parse(document.html[%r{id="mcp-ui-config">(?<json>.*?)</script>}m, :json])

    assert_equal "<p>Hi &amp; <strong>band</strong></p>", config.fetch("data").fetch("body")
  end

  def test_missing_identifier_raises
    assert_raises(RecordingStudio::MCP_UI::UnknownWidgetError) do
      RecordingStudio::MCP_UI.package("missing.widget", data: {})
    end
  end

  def test_render_outputs_component_html
    html = RecordingStudio::MCP_UI.render("projects.preview", data: { title: "Beach House" })

    assert_includes html, "Beach House"
  end

  def test_package_defaults_to_transparent_widget_background
    RecordingStudio::MCP_UI.configuration.compiled_css_path = nil

    document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })

    assert_includes document.html, "--mcp-ui-background: transparent"
    assert_includes document.html, "--mcp-ui-surface: #fff"
    assert_includes document.html, "--mcp-ui-surface-color: #1f1f1f"
    assert_includes document.html, "--mcp-ui-surface-scheme: light"
    assert_includes document.html, "color-scheme: var(--mcp-ui-surface-scheme)"
    assert_includes document.html, "color-scheme: light dark"
    assert_includes document.html, "--mcp-ui-display-mode: inline"
    assert_includes document.html, "--mcp-ui-display-mode: fullscreen"
    assert_includes document.html, "html:not([data-mcp-display-mode=\"inline\"]):not(.mcp-display-mode-inline)"
    assert_includes document.html, "[data-mcp-list-layout]"
    assert_includes document.html, "[data-mcp-list-layout=\"carousel\"]"
    assert_includes document.html, "min(260px, 80%)"
    assert_includes document.html, "--overflow-row-gap"
    assert_includes document.html, "#mcp-ui-root > [hidden]"
    assert_includes document.html, "[data-mcp-list-field=\"records\"][hidden]"
    assert_includes document.html, "[data-mcp-list-empty][hidden]"
    refute_includes document.html, "CanvasText"
    refute_includes document.html, "background: var(--surface-color, #f8f8f5)"
  end

  def test_package_paints_flatpack_card_tokens_without_host_css
    RecordingStudio::MCP_UI.configuration.compiled_css_path = nil

    document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
    css = packaged_css(document.html)

    assert_includes css, "background-color: var(--card-background-color)"
    assert_includes css, "background-color: var(--card-background-muted-color)"
  end

  def test_package_keeps_mixed_content_beside_a_component_card
    card = %(<div class="bg-[var(--card-background-color)]"><div class="mcp-ui-card">Inside</div></div>)

    only_child = RecordingStudio::MCP_UI.package("projects.preview", data: {}, body_html: card)
    only_root = packaged_root(only_child.html)
    assert_equal 1, only_root.element_children.size
    assert_includes only_root.element_children.first["class"], "card-background-color"

    mixed = RecordingStudio::MCP_UI.package(
      "projects.preview",
      data: {},
      body_html: %(<p class="outside">Header</p>#{card})
    )
    mixed_root = packaged_root(mixed.html)
    assert_equal 2, mixed_root.element_children.size
    assert_equal "outside", mixed_root.element_children.first["class"]
    assert_includes mixed.html, "--mcp-ui-surface: #fff"
  end

  def test_package_host_css_can_override_card_surface
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "mcp_ui_widget.css")
      File.write(host_css, ":root { --mcp-ui-surface: #c5e0ff; --mcp-ui-surface-color: #0b1f33; }")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css

      document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      gem_index = document.html.index("--mcp-ui-surface: #fff")
      host_index = document.html.index("--mcp-ui-surface: #c5e0ff")

      refute_nil gem_index
      refute_nil host_index
      assert gem_index < host_index
    end
  end

  def test_package_inlines_host_css_after_gem_widget_css
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "mcp_ui_widget.css")
      File.write(host_css, ".mcp-ui-body { background: rgb(12, 34, 56); }")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css

      document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      gem_index = document.html.index("--mcp-ui-background: transparent")
      host_index = document.html.index(".mcp-ui-body { background: rgb(12, 34, 56); }")

      refute_nil gem_index
      refute_nil host_index
      assert gem_index < host_index, "host CSS must follow gem widget.css"
    end
  end

  def test_package_keeps_token_overrides_from_later_host_file
    Dir.mktmpdir do |dir|
      first = File.join(dir, "utilities.css")
      second = File.join(dir, "tokens.css")
      File.write(first, "@keyframes bounce{0%{transform:none}to{transform:none}}.unused{color:red}")
      File.write(second, ":root { --mcp-ui-padding: 1.25rem; }")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = [first, second]

      document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })

      assert_includes document.html, "--mcp-ui-padding: 1.25rem"
      refute_includes document.html, ".unused{color:red}"
    end
  end

  def test_package_inlines_host_css_paths_in_order
    Dir.mktmpdir do |dir|
      first = File.join(dir, "first.css")
      second = File.join(dir, "second.css")
      File.write(first, ".mcp-ui-body { color: red; }")
      File.write(second, ".mcp-ui-body { color: blue; }")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = [first, second]

      document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      first_index = document.html.index(".mcp-ui-body { color: red; }")
      second_index = document.html.index(".mcp-ui-body { color: blue; }")

      refute_nil first_index
      refute_nil second_index
      assert first_index < second_index
    end
  end

  def test_package_skips_missing_and_blank_host_css_paths
    missing = "/tmp/recording-studio-mcp-ui-missing-#{Process.pid}.css"
    RecordingStudio::MCP_UI.configuration.compiled_css_path = [
      nil,
      "",
      missing
    ]
    warnings = []
    logger = Object.new
    logger.define_singleton_method(:warn) { |message| warnings << message }

    document = Rails.stub(:logger, logger) do
      RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
    end

    assert_includes document.html, "mcp-ui-body"
    assert_includes document.html, "--mcp-ui-background: transparent"
    refute_includes document.html, "recording-studio-mcp-ui-missing"
    missing_warning = "Recording Studio MCP UI compiled CSS is missing: #{missing}"
    matches = warnings.select { |message| message == missing_warning }
    assert_equal 1, matches.size
    refute(warnings.any? { |message| message.include?("widget script") })
  end

  def test_package_drops_unused_host_css_and_keeps_used_rules
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "host.css")
      unused = ".unused-host-rule{color:red}"
      unused += (".pad-#{'x' * 80}{margin:0}" * 4000)
      File.write(host_css, ".pk-title{color:rgb(18, 52, 86)}#{unused}")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css
      RecordingStudio::MCP_UI.reset_registry!
      RecordingStudio::MCP_UI.register("presskits.card", component: PresskitsLikeComponent)

      document = RecordingStudio::MCP_UI.package("presskits.card", data: { title: "Spring" })

      assert_includes document.html, ".pk-title{color:rgb(18, 52, 86)}"
      refute_includes document.html, ".unused-host-rule"
      refute_includes document.html, ".pad-x"
    end
  end

  def test_package_escapes_style_close_in_inlined_css
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "host.css")
      File.write(host_css, ".mcp-ui-body{content:'</style>'}")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css

      document = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })

      assert_includes document.html, "content:'<\\/style>'"
      refute_includes document.html, "<style>.mcp-ui-body{content:'</style>'}</style>"
    end
  end

  def test_package_host_css_cache_sees_rewritten_file
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "host.css")
      File.write(host_css, ".mcp-ui-body { color: red; }")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css

      first = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      assert_includes first.html, ".mcp-ui-body { color: red; }"

      File.write(host_css, ".mcp-ui-body { color: blue; }")
      later = Time.now + 2
      File.utime(later, later, host_css)

      second = RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      assert_includes second.html, ".mcp-ui-body { color: blue; }"
      refute_includes second.html, ".mcp-ui-body { color: red; }"
    end
  end

  def test_package_keeps_safelist_host_selectors
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "host.css")
      File.write(host_css, ".pk-title{color:rgb(1, 1, 1)}.presskits-late-open{display:block}.gone{color:red}")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css
      RecordingStudio::MCP_UI.reset_registry!
      RecordingStudio::MCP_UI.register(
        "presskits.card",
        component: PresskitsLikeComponent,
        safelist: [".presskits-late-open"]
      )

      document = RecordingStudio::MCP_UI.package("presskits.card", data: { title: "Spring" })

      assert_includes document.html, ".pk-title{color:rgb(1, 1, 1)}"
      assert_includes document.html, ".presskits-late-open{display:block}"
      refute_includes document.html, ".gone{color:red}"
    end
  end

  def test_package_inlines_register_stylesheet_after_host_css
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "host.css")
      widget_css = File.join(dir, "widget.css")
      File.write(host_css, ".pk-title{color:rgb(1, 1, 1)}")
      File.write(widget_css, ".pk-title{color:rgb(9, 9, 9)}")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css
      RecordingStudio::MCP_UI.reset_registry!
      RecordingStudio::MCP_UI.register(
        "presskits.card",
        component: PresskitsLikeComponent,
        stylesheet: widget_css
      )

      document = RecordingStudio::MCP_UI.package("presskits.card", data: { title: "Spring" })
      host_index = document.html.index(".pk-title{color:rgb(1, 1, 1)}")
      widget_index = document.html.index(".pk-title{color:rgb(9, 9, 9)}")

      refute_nil host_index
      refute_nil widget_index
      assert host_index < widget_index
    end
  end

  def test_presskits_like_packaged_document_stays_under_css_budget
    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "tailwind.css")
      File.write(host_css, fat_unused_host_css)
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css
      RecordingStudio::MCP_UI.reset_registry!
      RecordingStudio::MCP_UI.register("presskits.card", component: PresskitsLikeComponent)

      document = RecordingStudio::MCP_UI.package("presskits.card", data: { title: "Spring" })
      bytes = document.html.bytesize
      css_bytes = packaged_style_bytes(document.html)

      refute_includes document.html, FAT_UNUSED_MARKER
      assert_operator css_bytes, :<, 250_000
      assert_operator bytes, :<, 900_000
    end
  end

  def test_package_warns_on_missing_css_and_inlines_present_files
    Dir.mktmpdir do |dir|
      present = File.join(dir, "present.css")
      missing = File.join(dir, "missing.css")
      File.write(present, ".mcp-ui-body { color: green; }")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = [missing, present]
      warnings = []
      logger = Object.new
      logger.define_singleton_method(:warn) { |message| warnings << message }

      document = Rails.stub(:logger, logger) do
        RecordingStudio::MCP_UI.package("projects.preview", data: { title: "Beach House" })
      end

      assert_includes document.html, ".mcp-ui-body { color: green; }"
      assert_includes warnings, "Recording Studio MCP UI compiled CSS is missing: #{missing}"
    end
  end

  FAT_UNUSED_MARKER = "unused-fat-utility"

  private

  class PresskitsLikeComponent < ViewComponent::Base
    def initialize(data:)
      super()
      @data = data
    end

    def call
      <<~HTML.html_safe
        <style>
          .presskits-mcp-card-compact { display: block; }
          .presskits-mcp-card-detail { display: none; }
        </style>
        <div class="presskits-mcp-card">
          <div class="presskits-mcp-card-compact">
            <h3 class="pk-title h-full w-full object-cover" data-mcp-text="title">#{ERB::Util.html_escape(@data['title'].to_s)}</h3>
            <button type="button" data-mcp-expand>Open</button>
          </div>
          <section class="presskits-mcp-card-detail">
            <p class="pk-title">#{ERB::Util.html_escape(@data['title'].to_s)}</p>
          </section>
        </div>
      HTML
    end
  end

  def fat_unused_host_css
    used = ".pk-title{color:rgb(18, 52, 86)}.h-full{height:100%}.w-full{width:100%}.object-cover{object-fit:cover}"
    unused = (0...2_000).map { |i| ".#{FAT_UNUSED_MARKER}-#{i}{color:rgb(#{i % 255},0,0)}" }.join
    "#{used}#{unused}"
  end

  def packaged_style_bytes(html)
    html.scan(%r{<style>(.*?)</style>}m).sum { |match| match.first.bytesize }
  end

  def packaged_css(html)
    html[%r{<style>(.*?)</style>}m, 1]
  end

  def packaged_root(html)
    Nokogiri::HTML(html).at_css("#mcp-ui-root")
  end
end
