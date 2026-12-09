# frozen_string_literal: true

require "test_helper"

class McpUiRendererProbeCard < ViewComponent::Base
  def initialize(data:)
    super()
    @id = data["id"].to_s
  end

  def call
    helpers.safe_join(
      [
        helpers.probe_shelf.item_path(@id),
        helpers.render(
          inline: "<%= probe_shelf.item_path(id) %> <%= renderer_probe_demo_path(id) %>",
          locals: { id: @id }
        )
      ],
      " "
    )
  end
end

class RendererTest < Minitest::Test
  def setup
    mount_probe_engine
  end

  def test_widget_html_includes_the_mount_prefix_and_a_main_app_path
    widget = RecordingStudio::McpUi::Widget.new(
      id: "widget.routes",
      component: McpUiRendererProbeCard,
      description: "Mounted engine paths"
    )

    html = RecordingStudio::McpUi::Renderer.new(widget).render(data: { "id" => "7" })

    assert_includes html, "/probe-shelf/items/7"
    assert_includes html, "/renderer-probe/demos/7"
  end

  private

  def mount_probe_engine
    require_relative "fixtures/mcp_ui_renderer_probe/lib/mcp_ui_renderer_probe/engine"

    draw_probe_engine_routes
    return if Rails.application.routes.mounted_helpers.method_defined?(:probe_shelf)

    routes = Rails.application.routes
    routes.disable_clear_and_finalize = true
    routes.draw do
      get "/renderer-probe/demos/:id", to: "demos#show", as: :renderer_probe_demo
      mount McpUiRendererProbe::Engine, at: "/probe-shelf", as: :probe_shelf
    end
  ensure
    Rails.application.routes.disable_clear_and_finalize = false if defined?(Rails)
  end

  def draw_probe_engine_routes
    return if McpUiRendererProbe::Engine.routes.named_routes.names.map(&:to_s).include?("item")

    McpUiRendererProbe::Engine.routes.draw do
      get "/items/:id", to: "items#show", as: :item
    end
  end
end
