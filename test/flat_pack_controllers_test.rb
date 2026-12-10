# frozen_string_literal: true

require "test_helper"
require "flat_pack"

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

    refute RecordingStudio::MCP_UI.list_controllers.map(&:identifier).include?("flat-pack--tiptap")
    refute RecordingStudio::MCP_UI.list_controllers.map(&:identifier).include?("flat-pack--range-input-demo")
  end

  def test_opt_out_skips_flatpack_auto_registration
    RecordingStudio::MCP_UI.configuration.register_flatpack_controllers = false
    RecordingStudio::MCP_UI.register_flatpack_controllers!

    assert_empty RecordingStudio::MCP_UI.list_controllers
  end

  def test_without_flatpack_engine_register_is_a_noop
    RecordingStudio::MCP_UI.configuration.register_flatpack_controllers = true

    without_flatpack_engine do
      assert_empty RecordingStudio::MCP_UI::FlatPackControllers.each.to_a
      RecordingStudio::MCP_UI.register_flatpack_controllers!
    end

    assert_empty RecordingStudio::MCP_UI.list_controllers
  end

  private

  def without_flatpack_engine
    return yield unless defined?(::FlatPack) && ::FlatPack.const_defined?(:Engine, false)

    engine = ::FlatPack.send(:remove_const, :Engine)
    yield
  ensure
    if defined?(engine) && engine && defined?(::FlatPack) && !::FlatPack.const_defined?(:Engine, false)
      ::FlatPack.const_set(:Engine, engine)
    end
  end
end
