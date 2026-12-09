# frozen_string_literal: true

require "test_helper"

class WidgetRouteCard < ViewComponent::Base
  def initialize(data:)
    super()
    @id = data["id"].to_s
  end

  def call
    helpers.safe_join([
      helpers.widget_routes.item_path(@id),
      helpers.render(partial: "widget_routes/item_path", locals: { id: @id })
    ], " ")
  end
end

class McpUiMountedEngineRoutesTest < ActiveSupport::TestCase
  test "widget html includes each mounted engine prefix and a main app path" do
    widget = RecordingStudio::McpUi::Widget.new(
      id: "widget.routes",
      component: WidgetRouteCard,
      description: "Mounted engine paths"
    )

    html = RecordingStudio::McpUi::Renderer.new(widget).render(data: { "id" => "7" })

    assert_includes html, "/widget-routes/items/7"
    assert_includes html, "/widget-routes-alt/items/7"
    assert_includes html, "/docs/install"
  end
end
