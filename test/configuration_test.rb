# frozen_string_literal: true

require "test_helper"

class ConfigurationTest < Minitest::Test
  INVALID_RESOURCE_DOMAINS = [
    "http://cdn.example.com",
    "https://cdn.example.com/covers",
    "https://cdn.example.com?x=1",
    "https://cdn.example.com#frag",
    "https://user:pass@cdn.example.com",
    "HTTPS://u@X.com",
    "user:pass@host",
    "https://*.example.com",
    "cdn.example.com",
    "/relative",
    123,
    " https://cdn.example.com",
    "https://cdn.example.com ",
    "https://cdn.example.com:443 ",
    "https://x.com;",
    "https://x.com;script-src",
    "https://x.com'",
    "https://x.com!",
    "https://x.com$",
    "https://x.com&",
    "https://x.com=",
    "https://x.com(",
    "https://x.com)",
    "https://x.com%20",
    "https://x.com:0",
    "https://x.com:65536",
    "https://x.com:99999"
  ].freeze

  def setup
    @configuration = RecordingStudio::MCP_UI::Configuration.new
  end

  def test_merge_updates_known_attributes
    @configuration.merge!(compiled_css_path: "/tmp/app.css")

    assert_equal "/tmp/app.css", @configuration.compiled_css_path
  end

  def test_compiled_css_path_accepts_an_array_of_paths
    @configuration.compiled_css_path = ["/tmp/app.css", "/tmp/widget.css"]

    assert_equal ["/tmp/app.css", "/tmp/widget.css"], @configuration.compiled_css_path
  end

  def test_merge_ignores_unknown_keys
    @configuration.merge!(unknown_key: "ignored", compiled_css_path: "/tmp/x.css")

    refute_respond_to @configuration, :unknown_key
    assert_equal "/tmp/x.css", @configuration.compiled_css_path
  end

  def test_merge_with_non_enumerable_is_noop
    original = @configuration.to_h
    @configuration.merge!(nil)
    assert_nil @configuration.compiled_css_path
    assert_equal original[:compiled_css_path], @configuration.compiled_css_path if original[:compiled_css_path]
  end

  def test_widget_script_path_defaults_to_nil
    assert_nil @configuration.widget_script_path
    assert_nil @configuration.to_h.fetch(:widget_script_path)
  end

  def test_widget_entrypoint_path_defaults_to_nil
    assert_nil @configuration.widget_entrypoint_path
    assert_nil @configuration.to_h.fetch(:widget_entrypoint_path)
  end

  def test_register_flatpack_controllers_defaults_to_true
    assert @configuration.register_flatpack_controllers
    assert @configuration.to_h.fetch(:register_flatpack_controllers)
  end

  def test_resource_domains_default_to_empty
    assert_equal [], @configuration.resource_domains
    assert_equal [], @configuration.to_h.fetch(:resource_domains)
    assert_raises(FrozenError) { @configuration.resource_domains << "http://evil.example" }
  end

  def test_resource_domains_keep_https_origins_and_dedupe
    @configuration.resource_domains = [
      "https://cdn.example.com",
      "https://CDN.example.com",
      "https://cdn.example.com:443",
      "https://cdn.example.com:8443",
      "https://127.0.0.1",
      "https://[::1]"
    ]

    assert_equal(
      [
        "https://cdn.example.com",
        "https://cdn.example.com:8443",
        "https://127.0.0.1",
        "https://[::1]"
      ],
      @configuration.resource_domains
    )
    assert_raises(FrozenError) { @configuration.resource_domains << "http://evil.example" }
  end

  def test_resource_domains_drop_invalid_entries
    warnings = []
    logger = Object.new
    logger.define_singleton_method(:warn) { |message| warnings << message }
    long_host = "https://#{'a' * 200}.example.com"

    Rails.stub(:logger, logger) do
      @configuration.resource_domains = ["https://cdn.example.com", *INVALID_RESOURCE_DOMAINS, long_host]
    end

    joined = warnings.join("\n")
    assert_equal ["https://cdn.example.com"], @configuration.resource_domains
    assert_includes joined, "http://cdn.example.com"
    assert_includes joined, "https://x.com;script-src"
    assert_includes joined, "https://x.com:65536"
    assert_includes joined, "credentials are not allowed"
    refute_includes joined, "user:pass"
    refute_includes joined, "u@X.com"
    refute_includes joined, long_host
    assert_includes joined, "..."
  end

  def test_merge_sets_resource_domains
    @configuration.merge!(resource_domains: ["https://cdn.example.com"])

    assert_equal ["https://cdn.example.com"], @configuration.to_h.fetch(:resource_domains)
  end

  def test_layout_defaults_to_nil
    assert_nil @configuration.layout
  end

  def test_layout_accepts_core_default_layout_name
    @configuration.layout = RecordingStudio::DEFAULT_LAYOUT

    assert_equal RecordingStudio::DEFAULT_LAYOUT, @configuration.layout
  end

  def test_layout_rejects_blank_string
    assert_raises(ArgumentError) { @configuration.layout = " " }
  end

  def test_merge_sets_widget_script_path
    @configuration.merge!(widget_script_path: "/tmp/mcp_ui_widgets.js")

    assert_equal "/tmp/mcp_ui_widgets.js", @configuration.to_h.fetch(:widget_script_path)
  end

  def test_to_h_reports_registered_hook_counts
    @configuration.hooks.before_initialize { nil }
    @configuration.hooks.before_initialize { nil }
    @configuration.hooks.after_service { nil }

    result = @configuration.to_h

    assert_equal 2, result.fetch(:hooks_registered).fetch(:before_initialize)
    assert_equal 1, result.fetch(:hooks_registered).fetch(:after_service)
    refute result.key?(:action_executor)
    refute result.key?(:visibility_checker)
  end

  def test_configure_without_block_is_safe
    RecordingStudio::MCP_UI.configure

    assert_kind_of RecordingStudio::MCP_UI::Configuration, RecordingStudio::MCP_UI.configuration
  end
end
