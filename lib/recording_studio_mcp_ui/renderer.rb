# frozen_string_literal: true

require "action_controller"
require "action_view"

module RecordingStudio
  module McpUi
    class Renderer
      def initialize(widget)
        @widget = widget
      end

      def render(data: {}, **component_options)
        component = instantiate(data, component_options)
        view_context.render(component)
      end

      # ActionController::Base builds its view context with no host route set, so
      # mounted engine proxies are missing. A subclass created after boot receives
      # that route set, and each proxy keeps its mount prefix. Include the helpers
      # when the host did not, so the view context is built from the same route set.
      def self.widget_controller
        @widget_controller ||= Class.new(ActionController::Base).tap do |controller|
          routes = Rails.application.routes
          next if controller.respond_to?(:_routes) && controller._routes.equal?(routes)

          controller.include(routes.url_helpers)
        end
      end

      private

      def instantiate(data, component_options)
        component_class = @widget.component
        payload = data.respond_to?(:stringify_keys) ? data.stringify_keys : data
        component_class.new(data: payload, **component_options)
      end

      def view_context
        controller = self.class.widget_controller.new
        controller.request ||= ActionDispatch::TestRequest.create
        controller.view_context
      end
    end
  end
end
