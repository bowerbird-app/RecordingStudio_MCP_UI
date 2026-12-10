# frozen_string_literal: true

require "recording_studio"
require "view_component"
require "recording_studio_mcp_ui/version"
require "recording_studio_mcp_ui/errors"
require "recording_studio_mcp_ui/widget"
require "recording_studio_mcp_ui/registry"
require "recording_studio_mcp_ui/controller_registry"
require "recording_studio_mcp_ui/entrypoint"
require "recording_studio_mcp_ui/flat_pack_controllers"
require "recording_studio_mcp_ui/configuration"
require "recording_studio_mcp_ui/renderer"
require "recording_studio_mcp_ui/css_scanner"
require "recording_studio_mcp_ui/css_selectors"
require "recording_studio_mcp_ui/css_filter_cache"
require "recording_studio_mcp_ui/css_usage_records"
require "recording_studio_mcp_ui/css_usage"
require "recording_studio_mcp_ui/assets"
require "recording_studio_mcp_ui/document"
require "recording_studio_mcp_ui/widget_i18n"
require "recording_studio_mcp_ui/packager"
require "recording_studio_mcp_ui/visibility"
require "recording_studio_mcp_ui/engine"
require "recording_studio_mcp_ui/capabilities/example"

module RecordingStudio
  module McpUi
    class << self
      def configuration
        @configuration ||= Configuration.new
      end

      def configure
        yield(configuration) if block_given?
        configuration
      end

      def register(id, **attributes)
        configuration.registry.register(id, **attributes)
      end

      def find(id)
        configuration.registry.find(id)
      end

      def list(**filters)
        configuration.registry.list(**filters)
      end

      def render(id, data: {}, **component_options)
        Renderer.new(find(id)).render(data: data, **component_options)
      end

      def package(id, data: {}, **component_options)
        Packager.new(find(id)).package(data: data, **component_options)
      end

      def available?(id, access_grant: nil, api: :public, version: nil)
        Visibility.new(find(id)).available?(access_grant: access_grant, api: api, version: version)
      end

      def reset_registry!
        configuration.registry.reset!
      end

      def register_controller(identifier, path:)
        configuration.controller_registry.register(identifier, path: path)
      end

      def find_controller(identifier)
        configuration.controller_registry.find(identifier)
      end

      def list_controllers
        configuration.controller_registry.list
      end

      def reset_controller_registry!
        configuration.controller_registry.reset!
      end

      def register_flatpack_controllers!
        return unless configuration.register_flatpack_controllers

        FlatPackControllers.each do |identifier, path|
          register_controller(identifier, path: path)
        end
      end

      def write_widget_entrypoint!(path = nil)
        Entrypoint.write!(path)
      end
    end
  end

  MCP_UI = McpUi
end
