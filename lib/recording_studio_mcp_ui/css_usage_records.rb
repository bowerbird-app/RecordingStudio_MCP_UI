# frozen_string_literal: true

module RecordingStudio
  module McpUi
    module CssUsageRecords
      RUNTIME_CLASSES = %w[
        hidden
        is-dirty
        is-saving
        mcp-display-mode-fullscreen
        mcp-display-mode-inline
        mcp-ui-error
      ].freeze
      RECORDS_RUNTIME_ATTRS = %w[data-mcp-item-id data-mcp-list-empty data-mcp-list-layout].freeze
      PRESSED_CLASS_TOKEN = /\A[A-Za-z_][A-Za-z0-9_-]*\z/
      CALL_RUNTIME_ATTRS = %w[
        aria-pressed
        data-mcp-args-pressed
        data-mcp-call
        data-mcp-call-error
        data-mcp-call-pressed
        data-mcp-form
        data-mcp-form-close
        data-mcp-pressed
        data-mcp-pressed-any
        data-mcp-pressed-class
        data-mcp-pressed-show
        data-mcp-refresh
      ].freeze

      private

      def index_pressed_classes(tag)
        tag.scan(/\sdata-mcp-pressed-class\s*=\s*(?:"([^"]*)"|'([^']*)')/i) do |quoted, apos|
          (quoted || apos).to_s.split(/\s+/).each do |token|
            @classes << token if token.match?(PRESSED_CLASS_TOKEN)
          end
        end
      end
    end
  end
end
