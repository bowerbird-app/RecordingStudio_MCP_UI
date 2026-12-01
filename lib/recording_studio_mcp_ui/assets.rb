# frozen_string_literal: true

require "pathname"

module RecordingStudio
  module McpUi
    class Assets
      SDK_JS = "vendor/ext-apps.iife.js"
      RUNTIME_JS = %w[
        runtime.js
        controllers/editor_controller.js
        boot.js
      ].freeze

      def self.javascript
        escape_script([read_engine_js(SDK_JS), widget_script, runtime].join("\n"))
      end

      def self.runtime
        RUNTIME_JS.map { |relative| read_engine_js(relative) }.join("\n")
      end

      def self.widget_script
        read_host_script(RecordingStudio::MCP_UI.configuration.widget_script_path)
      end

      def self.css(html: "", widget: nil)
        Css.inline(html: html, widget: widget)
      end

      def self.css_filter_cache
        @css_filter_cache ||= CssFilterCache.new
      end

      def self.read_host_script(path)
        return "" if path.blank?

        file = Pathname.new(path)
        return file.read if file.file?

        warn_missing("widget script", path)
        ""
      end

      def self.warn_missing(label, path)
        rails_logger&.warn("Recording Studio MCP UI #{label} is missing: #{path}")
      end

      def self.warn_missing_once(label, path)
        seen = (@warned_missing ||= {})
        key = "#{label}:#{path}"
        return if seen[key]

        seen[key] = true
        warn_missing(label, path)
      end

      def self.rails_logger
        return unless defined?(Rails)

        Rails.logger
      end

      def self.escape_script(source)
        source.gsub(%r{</script}i, "<\\/script").gsub("<!--", "<\\!--")
      end

      def self.read_engine_js(relative)
        path = Engine.root.join("app/javascript/recording_studio_mcp_ui", relative)
        raise Error, "Missing JS asset: #{relative}" unless File.exist?(path)

        File.read(path)
      end

      class Css
        def self.inline(html:, widget:)
          new(html, widget).to_s
        end

        def initialize(html, widget)
          @widget = widget
          @usage = CssUsage.new(usage_html(html), safelist: widget&.safelist)
        end

        def to_s
          [
            widget_css,
            flatpack_variables_css,
            filtered_flatpack_application_css,
            filtered_host_css,
            widget_stylesheets
          ].compact.reject(&:blank?).join("\n")
        end

        private

        def usage_html(html)
          %(<body class="mcp-ui-body"><div id="mcp-ui-root">#{html}</div></body>)
        end

        def widget_css
          path = Engine.root.join("app/assets/stylesheets/recording_studio_mcp_ui/widget.css")
          File.exist?(path) ? File.read(path) : ""
        end

        def widget_stylesheets
          return "" unless @widget

          @widget.stylesheets.filter_map { |path| read_css_path(path, "widget stylesheet") }.join("\n").presence
        end

        def read_css_path(path, label)
          return if path.blank?

          file = Pathname.new(path)
          return File.read(file) if file.file?

          Assets.warn_missing_once(label, path)
          nil
        end

        def flatpack_variables_css
          read_flatpack("flat_pack/variables.css")
        end

        def read_flatpack(relative)
          return unless defined?(FlatPack::Engine)

          path = FlatPack::Engine.root.join("app/assets/stylesheets", relative)
          File.read(path) if File.exist?(path)
        end

        def filtered_flatpack_application_css
          return unless defined?(FlatPack::Engine)

          path = FlatPack::Engine.root.join("app/assets/stylesheets/flat_pack/application.css")
          filter_file(path)
        end

        def filtered_host_css
          Array(RecordingStudio::MCP_UI.configuration.compiled_css_path).filter_map do |path|
            filter_configured(path)
          end.join("\n").presence
        end

        def filter_configured(path)
          return if path.blank?

          file = Pathname.new(path)
          return filter_file(file) if file.file?

          Assets.warn_missing_once("compiled CSS", path)
          nil
        end

        def filter_file(path)
          return unless path && File.exist?(path)

          Assets.css_filter_cache.trimmed(path, @usage.digest) { |css| @usage.filter(css) }.presence
        end
      end
    end
  end
end
