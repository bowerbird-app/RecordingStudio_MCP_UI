# frozen_string_literal: true

require "test_helper"

class RegistryTest < Minitest::Test
  class PreviewComponent < ViewComponent::Base
    def call = "preview"
  end

  class OtherComponent < ViewComponent::Base
    def call = "other"
  end

  def setup
    RecordingStudio::MCP_UI.reset_registry!
  end

  def teardown
    RecordingStudio::MCP_UI.reset_registry!
  end

  def test_register_find_and_list
    widget = RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      description: "Displays a project",
      mode: :read,
      version: "1.0.0"
    )

    assert_equal widget, RecordingStudio::MCP_UI.find("projects.preview")
    assert_equal [widget], RecordingStudio::MCP_UI.list
    assert_equal [widget], RecordingStudio::MCP_UI.list(mode: :read, prefix: "projects.")
    assert_empty RecordingStudio::MCP_UI.list(mode: :edit)
    assert_empty RecordingStudio::MCP_UI.list(version: "2.0.0")
  end

  def test_lookup_does_not_instantiate_component
    instantiated = false
    component = Class.new(ViewComponent::Base) do
      define_method(:initialize) do |**|
        instantiated = true
        super()
      end
    end
    RecordingStudio::MCP_UI.register("projects.card", component: component)

    RecordingStudio::MCP_UI.find("projects.card")
    refute instantiated
  end

  def test_duplicate_registration_fails_when_contract_changes
    RecordingStudio::MCP_UI.register("projects.preview", component: PreviewComponent)
    error = assert_raises(RecordingStudio::MCP_UI::DuplicateWidgetError) do
      RecordingStudio::MCP_UI.register("projects.preview", component: OtherComponent, description: "changed")
    end
    assert_match(/already registered/, error.message)
  end

  def test_identical_reregistration_is_reload_safe
    first = RecordingStudio::MCP_UI.register("projects.preview", component: PreviewComponent, version: "1.0.0")
    second = RecordingStudio::MCP_UI.register("projects.preview", component: PreviewComponent, version: "1.0.0")

    assert_equal first.id, second.id
    assert_equal 1, RecordingStudio::MCP_UI.list.size
  end

  def test_invalid_identifier_and_mode
    assert_raises(RecordingStudio::MCP_UI::InvalidWidgetError) do
      RecordingStudio::MCP_UI.register("Preview", component: PreviewComponent)
    end
    assert_raises(RecordingStudio::MCP_UI::InvalidWidgetError) do
      RecordingStudio::MCP_UI.register("projects.preview", component: PreviewComponent, mode: :wizard)
    end
  end

  def test_unknown_widget
    assert_raises(RecordingStudio::MCP_UI::UnknownWidgetError) do
      RecordingStudio::MCP_UI.find("missing.widget")
    end
  end

  def test_resource_uri_and_metadata_omit_record_data
    widget = RecordingStudio::MCP_UI.register(
      "projects.editor",
      component: PreviewComponent,
      description: "Edit a project",
      mode: :edit,
      actions: { save: "projects.update" }
    )

    assert_equal "ui://projects/editor", widget.resource_uri
    refute_includes widget.metadata.inspect, "secret"
    assert_equal({ "save" => "projects.update" }, widget.metadata[:actions])
    refute widget.metadata.key?(:resource_domains)
  end

  def test_resource_domains_are_part_of_the_reload_contract
    widget = RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      resource_domains: ["https://CDN.example.com:443"]
    )
    assert_equal ["https://cdn.example.com"], widget.resource_domains
    assert_raises(FrozenError) { widget.resource_domains << "http://evil.example" }

    RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      resource_domains: ["https://cdn.example.com"]
    )

    error = assert_raises(RecordingStudio::MCP_UI::DuplicateWidgetError) do
      RecordingStudio::MCP_UI.register(
        "projects.preview",
        component: PreviewComponent,
        resource_domains: ["https://images.example.com"]
      )
    end
    assert_match(/already registered/, error.message)
  end

  def test_stylesheet_is_part_of_the_reload_contract
    RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      stylesheet: "/tmp/widget.css"
    )
    RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      stylesheet: "/tmp/widget.css"
    )

    error = assert_raises(RecordingStudio::MCP_UI::DuplicateWidgetError) do
      RecordingStudio::MCP_UI.register(
        "projects.preview",
        component: PreviewComponent,
        stylesheet: ["/tmp/widget.css", "/tmp/extra.css"]
      )
    end
    assert_match(/already registered/, error.message)
  end

  def test_safelist_is_part_of_the_reload_contract
    RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      safelist: [".is-open"]
    )
    RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      safelist: [".is-open"]
    )

    error = assert_raises(RecordingStudio::MCP_UI::DuplicateWidgetError) do
      RecordingStudio::MCP_UI.register(
        "projects.preview",
        component: PreviewComponent,
        safelist: [".is-open", "[data-state='open']"]
      )
    end
    assert_match(/already registered/, error.message)
  end

  def test_safelist_rejects_non_string_and_braces
    assert_raises(ArgumentError) do
      RecordingStudio::MCP_UI.register(
        "projects.preview",
        component: PreviewComponent,
        safelist: [{ pattern: ".is-open" }]
      )
    end
    assert_raises(ArgumentError) do
      RecordingStudio::MCP_UI.register(
        "projects.preview",
        component: PreviewComponent,
        safelist: [".is-open { display: block }"]
      )
    end
  end

  def test_relative_stylesheet_expands_from_rails_root
    widget = RecordingStudio::MCP_UI.register(
      "projects.preview",
      component: PreviewComponent,
      stylesheet: "app/assets/stylesheets/mcp_ui_widget.css"
    )

    assert_equal [Rails.root.join("app/assets/stylesheets/mcp_ui_widget.css").to_s], widget.stylesheets
  end
end
