# frozen_string_literal: true

module RecordingStudio
  module McpUi
    module CssSelectors
      module_function

      def split_top_level(prelude)
        CommaSplitter.new(prelude.to_s).parts
      end

      def classes(selector)
        scan_classes(without_functions(selector))
      end

      def ids(selector)
        scan_ids(without_functions(selector))
      end

      def attrs(selector)
        without_functions(selector).scan(/\[\s*([A-Za-z_:][\w:.-]*)/).flatten.map(&:downcase)
      end

      def elements(selector)
        without_functions(selector).scan(/(?:^|[\s>+~,(])([A-Za-z][A-Za-z0-9:-]*)/).flatten.map(&:downcase)
      end

      def scan_classes(selector)
        selector.scan(/\.((?:\\.|[^\s.#:\[>+~,])+)/).flatten.map { |name| unescape(name) }
      end

      def scan_ids(selector)
        selector.scan(/#((?:\\.|[^\s.#:\[>+~,])+)/).flatten.map { |name| unescape(name) }
      end

      def without_functions(selector)
        text = selector.to_s
        loop do
          stripped = text.gsub(/:(?:not|is|where|has|matches)\([^()]*\)/i, "")
          break stripped if stripped == text

          text = stripped
        end
      end

      def unescape(value)
        value.gsub(/\\([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?/) { pack_hex(Regexp.last_match(1)) }
             .gsub(/\\(.)/m, '\1')
      end

      def pack_hex(hex)
        [hex.to_i(16)].pack("U")
      end

      class CommaSplitter
        OPENERS = ["(", "["].freeze
        CLOSERS = [")", "]"].freeze

        def initialize(text)
          @text = text
          @parts = []
          @start = 0
          @depth = 0
        end

        def parts
          @text.length.times { |index| consume(index) }
          @parts << @text[@start..]
          @parts.map(&:strip).reject(&:empty?)
        end

        private

        def consume(index)
          char = @text[index]
          return bump_depth(char) unless char == "," && @depth.zero?

          @parts << @text[@start...index]
          @start = index + 1
        end

        def bump_depth(char)
          @depth += 1 if OPENERS.include?(char)
          @depth = [@depth - 1, 0].max if CLOSERS.include?(char)
        end
      end
    end
  end
end
