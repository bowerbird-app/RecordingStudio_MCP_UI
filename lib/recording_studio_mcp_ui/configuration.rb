# frozen_string_literal: true

require "uri"

module RecordingStudio
  module McpUi
    class Configuration
      attr_accessor :compiled_css_path, :widget_script_path
      attr_reader :hooks, :registry, :layout, :resource_domains

      def initialize
        @hooks = RecordingStudio::Hooks.new
        @registry = Registry.new
        @compiled_css_path = nil
        @widget_script_path = nil
        @layout = nil
        @resource_domains = []
      end

      def layout=(value)
        @layout = RecordingStudio::Layout.accept(value)
      end

      def resource_domains=(value)
        @resource_domains = self.class.https_origins(value)
      end

      def self.https_origins(value)
        Array(value).each_with_object([]) do |entry, memo|
          origin = https_origin(entry)
          next if origin.blank?
          next if memo.include?(origin)

          memo << origin
        end
      end

      def self.https_origin(entry)
        unless https_origin?(entry)
          warn_invalid_resource_domain(entry)
          return
        end

        entry
      end

      def self.https_origin?(entry)
        https_origin_text?(entry) && https_origin_uri?(entry)
      end

      def self.https_origin_text?(entry)
        entry.is_a?(String) && entry == entry.strip && !entry.empty? && !entry.match?(/[\s*]/)
      end

      def self.https_origin_uri?(entry)
        uri = URI.parse(entry)
        https_origin_parts?(uri) && reconstructed_https_origin(uri, entry) == entry
      rescue URI::InvalidURIError
        false
      end

      def self.https_origin_parts?(uri)
        https_origin_host?(uri) && https_origin_location?(uri)
      end

      def self.https_origin_host?(uri)
        uri.is_a?(URI::HTTPS) && uri.scheme == "https" && uri.userinfo.nil? &&
          uri.host.present? && !uri.host.include?("*")
      end

      def self.https_origin_location?(uri)
        uri.path == "" && uri.query.nil? && uri.fragment.nil?
      end

      def self.reconstructed_https_origin(uri, entry)
        origin = "https://#{uri.host}"
        origin += ":#{uri.port}" if entry.match?(/:\d+\z/)
        origin
      end

      def self.warn_invalid_resource_domain(entry)
        reason = credentialed_resource_domain?(entry) ? "credentials are not allowed" : entry.inspect
        Assets.rails_logger&.warn("Recording Studio MCP UI resource domain is invalid: #{reason}")
      end

      def self.credentialed_resource_domain?(entry)
        entry.is_a?(String) && entry.match?(%r{\Ahttps?://[^/]*@})
      end

      def to_h
        {
          compiled_css_path: compiled_css_path,
          widget_script_path: widget_script_path,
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
    end
  end
end
