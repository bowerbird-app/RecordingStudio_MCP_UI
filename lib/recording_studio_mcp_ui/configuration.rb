# frozen_string_literal: true

require "ipaddr"
require "uri"

module RecordingStudio
  module McpUi
    class Configuration
      attr_accessor :compiled_css_path, :widget_script_path, :widget_entrypoint_path,
                    :register_flatpack_controllers
      attr_reader :hooks, :registry, :controller_registry, :layout, :resource_domains

      def initialize
        @hooks = RecordingStudio::Hooks.new
        @registry = Registry.new
        @controller_registry = ControllerRegistry.new
        @compiled_css_path = nil
        @widget_script_path = nil
        @widget_entrypoint_path = nil
        @register_flatpack_controllers = true
        @layout = nil
        @resource_domains = self.class.https_origins(nil)
      end

      def layout=(value)
        @layout = RecordingStudio::Layout.accept(value)
      end

      def resource_domains=(value)
        @resource_domains = self.class.https_origins(value)
      end

      def self.https_origins(value)
        HttpsOrigins.call(value)
      end

      def to_h
        {
          compiled_css_path: compiled_css_path,
          widget_script_path: widget_script_path,
          widget_entrypoint_path: widget_entrypoint_path,
          register_flatpack_controllers: register_flatpack_controllers,
          resource_domains: resource_domains,
          hooks_registered: hooks.registered_counts
        }
      end

      def merge!(hash)
        return unless hash.respond_to?(:each)

        hash.each do |key, value|
          setter = "#{key}="
          public_send(setter, value) if respond_to?(setter)
        end
      end

      module HttpsOrigins
        HOST_LDH = /\A(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\z/i
        INSPECT_LIMIT = 100

        module_function

        def call(value)
          Array(value).each_with_object([]) do |entry, memo|
            origin = origin_from(entry)
            next if origin.blank?
            next if memo.include?(origin)

            memo << origin
          end.freeze
        end

        def origin_from(entry)
          uri = parse_https_origin(entry)
          unless uri
            warn_invalid(entry)
            return
          end

          canonical(uri)
        end

        def parse_https_origin(entry)
          return unless origin_text?(entry)

          uri = URI.parse(entry)
          return unless origin_uri?(uri)

          uri
        rescue URI::InvalidURIError
          nil
        end

        def origin_text?(entry)
          entry.is_a?(String) && entry == entry.strip && !entry.empty? && !entry.match?(/[\s*]/)
        end

        def origin_uri?(uri)
          origin_scheme?(uri) && origin_location?(uri) && origin_host?(uri.host) &&
            (1..65_535).cover?(uri.port)
        end

        def origin_scheme?(uri)
          uri.is_a?(URI::HTTPS) && uri.scheme == "https" && uri.userinfo.nil?
        end

        def origin_location?(uri)
          uri.path == "" && uri.query.nil? && uri.fragment.nil?
        end

        def origin_host?(host)
          return false if host.blank?
          return true if HOST_LDH.match?(host)

          addr = IPAddr.new(host.sub(/\A\[(.*)\]\z/, "\\1"))
          addr.ipv4? || addr.ipv6?
        rescue IPAddr::Error
          false
        end

        def canonical(uri)
          origin = "https://#{uri.host.downcase}"
          origin += ":#{uri.port}" unless uri.port == 443
          origin
        end

        def warn_invalid(entry)
          Assets.rails_logger&.warn(
            "Recording Studio MCP UI resource domain is invalid: #{invalid_reason(entry)}"
          )
        end

        def invalid_reason(entry)
          return "credentials are not allowed" if credentialed?(entry)

          shown = entry.inspect
          return shown if shown.length <= INSPECT_LIMIT

          "#{shown[0, INSPECT_LIMIT]}..."
        end

        def credentialed?(entry)
          entry.is_a?(String) && entry.include?("@")
        end
      end
      private_constant :HttpsOrigins
    end
  end
end
