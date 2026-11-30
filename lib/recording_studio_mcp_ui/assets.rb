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

      def self.read_host_script(path)
        return "" if path.blank?

        file = Pathname.new(path)
        return file.read if file.file?

        warn_missing_widget_script(path)
        ""
      end

      def self.warn_missing_widget_script(path)
        warn_missing("widget script", path)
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
      private_class_method :warn_missing_once

      def self.rails_logger
        return unless defined?(Rails)

        Rails.logger
      end

      def self.escape_script(source)
        source.gsub(%r{</script}i, "<\\/script").gsub("<!--", "<\\!--")
      end

      def self.css(html: "", widget: nil)
        usage = CssUsage.new(usage_html(html))
        [
          widget_css,
          flatpack_variables_css,
          usage.filter(flatpack_application_css.to_s),
          filtered_host_css(usage),
          widget_stylesheets(widget)
        ].compact.reject(&:blank?).join("\n")
      end

      def self.usage_html(html)
        %(<body class="mcp-ui-body"><div id="mcp-ui-root">#{html}</div></body>)
      end
      private_class_method :usage_html

      def self.widget_stylesheets(widget)
        return "" unless widget

        widget.stylesheets.filter_map { |path| read_css_path(path, label: "widget stylesheet") }.join("\n").presence
      end
      private_class_method :widget_stylesheets

      def self.read_css_path(path, label: "compiled CSS")
        return if path.blank?

        file = Pathname.new(path)
        unless file.file?
          warn_missing_once(label, path)
          return
        end

        file.read
      end
      private_class_method :read_css_path

      def self.read_engine_js(relative)
        path = Engine.root.join("app/javascript/recording_studio_mcp_ui", relative)
        raise Error, "Missing JS asset: #{relative}" unless File.exist?(path)

        File.read(path)
      end

      def self.widget_css
        path = Engine.root.join("app/assets/stylesheets/recording_studio_mcp_ui/widget.css")
        File.exist?(path) ? File.read(path) : ""
      end

      def self.flatpack_css
        [flatpack_variables_css, flatpack_application_css].compact.reject(&:blank?).join("\n")
      end

      def self.flatpack_variables_css
        read_flatpack_css("flat_pack/variables.css")
      end
      private_class_method :flatpack_variables_css

      def self.flatpack_application_css
        read_flatpack_css("flat_pack/application.css")
      end
      private_class_method :flatpack_application_css

      def self.read_flatpack_css(relative)
        return unless defined?(FlatPack::Engine)

        path = FlatPack::Engine.root.join("app/assets/stylesheets", relative)
        File.read(path) if File.exist?(path)
      end
      private_class_method :read_flatpack_css

      def self.compiled_host_css
        Array(RecordingStudio::MCP_UI.configuration.compiled_css_path).filter_map do |path|
          read_css_path(path)
        end.join("\n").presence
      end

      def self.filtered_host_css(usage)
        Array(RecordingStudio::MCP_UI.configuration.compiled_css_path).filter_map do |path|
          css = read_css_path(path)
          next if css.blank?

          usage.filter(css).presence
        end.join("\n").presence
      end
      private_class_method :filtered_host_css
    end
  end
end
