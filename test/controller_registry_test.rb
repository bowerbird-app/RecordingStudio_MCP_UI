# frozen_string_literal: true

require "test_helper"
require "tmpdir"

class ControllerRegistryTest < Minitest::Test
  def setup
    RecordingStudio::MCP_UI.reset_controller_registry!
    @dir = Dir.mktmpdir
    @first = File.join(@dir, "one_controller.js")
    @second = File.join(@dir, "two_controller.js")
    File.write(@first, "export default class {}")
    File.write(@second, "export default class {}")
  end

  def teardown
    RecordingStudio::MCP_UI.reset_controller_registry!
    FileUtils.remove_entry(@dir)
  end

  def test_register_find_and_list_sorts_by_identifier
    RecordingStudio::MCP_UI.register_controller("zeta", path: @second)
    RecordingStudio::MCP_UI.register_controller("alpha", path: @first)

    listed = RecordingStudio::MCP_UI.list_controllers

    assert_equal %w[alpha zeta], listed.map(&:identifier)
    assert_equal File.realpath(@first), RecordingStudio::MCP_UI.find_controller("alpha").path
    assert_equal File.realpath(@second), listed.last.path
  end

  def test_identical_reregistration_is_reload_safe
    first = RecordingStudio::MCP_UI.register_controller("host--widget", path: @first)
    second = RecordingStudio::MCP_UI.register_controller("host--widget", path: @first)

    assert_equal first.identifier, second.identifier
    assert_equal first.path, second.path
    assert_equal 1, RecordingStudio::MCP_UI.list_controllers.size
  end

  def test_duplicate_registration_fails_when_path_changes
    RecordingStudio::MCP_UI.register_controller("host--widget", path: @first)
    error = assert_raises(RecordingStudio::MCP_UI::DuplicateControllerError) do
      RecordingStudio::MCP_UI.register_controller("host--widget", path: @second)
    end

    assert_match(/already registered/, error.message)
    assert_equal File.realpath(@first), RecordingStudio::MCP_UI.find_controller("host--widget").path
  end

  def test_invalid_identifier_and_path
    assert_raises(RecordingStudio::MCP_UI::InvalidControllerError) do
      RecordingStudio::MCP_UI.register_controller("HostWidget", path: @first)
    end
    assert_raises(RecordingStudio::MCP_UI::InvalidControllerError) do
      RecordingStudio::MCP_UI.register_controller("host_widget", path: @first)
    end
    assert_raises(RecordingStudio::MCP_UI::InvalidControllerError) do
      RecordingStudio::MCP_UI.register_controller("host--widget", path: "relative.js")
    end
    missing = File.join(@dir, "missing.js")
    assert_raises(RecordingStudio::MCP_UI::InvalidControllerError) do
      RecordingStudio::MCP_UI.register_controller("host--widget", path: missing)
    end
    other = File.join(@dir, "notes.txt")
    File.write(other, "nope")
    assert_raises(RecordingStudio::MCP_UI::InvalidControllerError) do
      RecordingStudio::MCP_UI.register_controller("host--widget", path: other)
    end
  end

  def test_unknown_controller
    assert_raises(RecordingStudio::MCP_UI::UnknownControllerError) do
      RecordingStudio::MCP_UI.find_controller("missing")
    end
  end
end
