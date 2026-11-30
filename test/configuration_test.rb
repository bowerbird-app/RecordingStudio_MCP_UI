# frozen_string_literal: true

require "test_helper"

class ConfigurationTest < Minitest::Test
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

  def test_resource_domains_default_to_empty
    assert_equal [], @configuration.resource_domains
    assert_equal [], @configuration.to_h.fetch(:resource_domains)
  end

  def test_resource_domains_keep_https_origins_and_dedupe
    @configuration.resource_domains = [
      "https://cdn.example.com",
      "https://cdn.example.com:8443",
      "https://cdn.example.com"
    ]

    assert_equal(
      ["https://cdn.example.com", "https://cdn.example.com:8443"],
      @configuration.resource_domains
    )
  end

  def test_resource_domains_drop_invalid_entries
    warnings = []
    logger = Object.new
    logger.define_singleton_method(:warn) { |message| warnings << message }

    Rails.stub(:logger, logger) do
      @configuration.resource_domains = [
        "https://cdn.example.com",
        "http://cdn.example.com",
        "https://cdn.example.com/covers",
        "https://cdn.example.com?x=1",
        "https://cdn.example.com#frag",
        "https://user:pass@cdn.example.com",
        "https://*.example.com",
        "cdn.example.com",
        "/relative",
        123,
        " https://cdn.example.com",
        "https://cdn.example.com ",
        "https://cdn.example.com:443 "
      ]
    end

    assert_equal ["https://cdn.example.com"], @configuration.resource_domains
    assert(warnings.any? { |message| message.include?("http://cdn.example.com") })
    assert(warnings.any? { |message| message.include?("credentials are not allowed") })
    refute(warnings.any? { |message| message.include?("user:pass") })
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
