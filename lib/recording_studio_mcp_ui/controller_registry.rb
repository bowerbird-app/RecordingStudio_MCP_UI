# frozen_string_literal: true

module RecordingStudio
  module McpUi
    class ControllerRegistry
      IDENTIFIER = /\A[a-z][a-z0-9]*(-[a-z0-9]+)*(--[a-z][a-z0-9]*(-[a-z0-9]+)*)*\z/
      Registration = Struct.new(:identifier, :path, keyword_init: true)

      def initialize
        @controllers = {}
        @mutex = Mutex.new
      end

      def register(identifier, path:)
        registration = build_registration(identifier, path)

        @mutex.synchronize do
          existing = @controllers[registration.identifier]
          if existing && existing.path != registration.path
            raise DuplicateControllerError, "Controller already registered: #{registration.identifier}"
          end

          @controllers[registration.identifier] = registration
        end

        registration
      end

      def find(identifier)
        key = identifier.to_s
        registration = @mutex.synchronize { @controllers[key] }
        raise UnknownControllerError, "Unknown controller: #{identifier.inspect}" unless registration

        registration
      end

      def list
        @mutex.synchronize { @controllers.values }.sort_by(&:identifier)
      end

      def reset!
        @mutex.synchronize { @controllers.clear }
      end

      private

      def build_registration(identifier, path)
        id = identifier.to_s
        raise InvalidControllerError, "Invalid Stimulus identifier: #{identifier.inspect}" unless IDENTIFIER.match?(id)

        Registration.new(identifier: id, path: existing_js_file(path))
      end

      def existing_js_file(path)
        text = path.to_s
        unless File.absolute_path?(text) && File.file?(text) && File.extname(text) == ".js"
          raise InvalidControllerError, "Controller path must be an absolute .js file: #{path.inspect}"
        end

        File.realpath(text)
      end
    end
  end
end
