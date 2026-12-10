# frozen_string_literal: true

require "test_helper"
require "flat_pack"
require "open3"
require "rbconfig"

class FlatPackControllersTest < Minitest::Test
  def setup
    RecordingStudio::MCP_UI.reset_controller_registry!
    @original = RecordingStudio::MCP_UI.configuration.register_flatpack_controllers
  end

  def teardown
    RecordingStudio::MCP_UI.configuration.register_flatpack_controllers = @original
    RecordingStudio::MCP_UI.reset_controller_registry!
  end

  def test_registers_installed_flatpack_controllers_when_enabled
    skip "FlatPack::Engine is not loaded" unless defined?(::FlatPack::Engine)

    RecordingStudio::MCP_UI.configuration.register_flatpack_controllers = true
    RecordingStudio::MCP_UI.register_flatpack_controllers!

    tabs = RecordingStudio::MCP_UI.find_controller("flat-pack--tabs")
    assert_equal File.realpath(::FlatPack::Engine.root.join(
      "app/javascript/flat_pack/controllers/tabs_controller.js"
    ).to_s), tabs.path

    tiptap = ::FlatPack::Engine.root.join("app/javascript/flat_pack/controllers/tiptap_controller.js")
    assert File.file?(tiptap.to_s), "expected installed FlatPack to ship tiptap_controller.js"

    refute RecordingStudio::MCP_UI.list_controllers.map(&:identifier).include?("flat-pack--tiptap")
    refute RecordingStudio::MCP_UI.list_controllers.map(&:identifier).include?("flat-pack--range-input-demo")
  end

  def test_opt_out_skips_flatpack_auto_registration
    RecordingStudio::MCP_UI.configuration.register_flatpack_controllers = false
    RecordingStudio::MCP_UI.register_flatpack_controllers!

    assert_empty RecordingStudio::MCP_UI.list_controllers
  end

  def test_skips_dynamic_and_relative_blocked_imports_from_fixtures
    root = File.expand_path("fixtures/flat_pack_controllers", __dir__)
    identifiers = RecordingStudio::MCP_UI::FlatPackControllers.each(root: root).map { |identifier, _path| identifier }

    assert_includes identifiers, "flat-pack--plain"
    refute_includes identifiers, "flat-pack--dynamic-tiptap"
    refute_includes identifiers, "flat-pack--dynamic-tiptap-single"
    refute_includes identifiers, "flat-pack--relative-tiptap"
    refute_includes identifiers, "flat-pack--dynamic-apex"
  end

  def test_without_flatpack_engine_register_is_a_noop
    root = File.expand_path("..", __dir__)
    script = <<~RUBY
      require "bundler/setup"
      require "rails"
      require "recording_studio_mcp_ui"
      abort "loaded" if defined?(::FlatPack::Engine)
      abort "each" unless RecordingStudio::MCP_UI::FlatPackControllers.each.to_a.empty?
      RecordingStudio::MCP_UI.register_flatpack_controllers!
      abort "registered" unless RecordingStudio::MCP_UI.list_controllers.empty?
    RUBY

    output, status = Open3.capture2e(
      { "BUNDLE_GEMFILE" => File.join(root, "Gemfile") },
      RbConfig.ruby,
      "-I#{File.join(root, 'lib')}",
      "-e",
      script,
      chdir: root
    )

    assert status.success?, output
  end
end
