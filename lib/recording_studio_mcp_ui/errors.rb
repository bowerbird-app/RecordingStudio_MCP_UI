# frozen_string_literal: true

module RecordingStudio
  module McpUi
    class Error < StandardError; end
    class DuplicateWidgetError < Error; end
    class UnknownWidgetError < Error; end
    class InvalidWidgetError < Error; end
    class UnknownActionError < Error; end
    class DuplicateControllerError < Error; end
    class UnknownControllerError < Error; end
    class InvalidControllerError < Error; end
  end
end
