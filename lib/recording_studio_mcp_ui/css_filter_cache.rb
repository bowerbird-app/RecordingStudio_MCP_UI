# frozen_string_literal: true

module RecordingStudio
  module McpUi
    class CssFilterCache
      def initialize
        @mutex = Mutex.new
        @entries = {}
      end

      def trimmed(path, digest)
        key = cache_key(path, digest)
        @mutex.synchronize do
          return @entries[key] if @entries.key?(key)

          path_s = path.to_s
          mtime = key[1]
          @entries.delete_if { |cached, _| cached[0] == path_s && cached[1] < mtime }
          @entries[key] = yield(File.read(path))
        end
      end

      private

      def cache_key(path, digest)
        [path.to_s, File.mtime(path).to_f, digest]
      end
    end
  end
end
