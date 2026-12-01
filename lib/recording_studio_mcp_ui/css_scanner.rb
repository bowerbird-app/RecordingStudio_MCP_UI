# frozen_string_literal: true

require "strscan"

module RecordingStudio
  module McpUi
    class CssScanner
      Rule = Struct.new(:prelude, :body, :at_rule, keyword_init: true)
      OPENERS = %w[{ ;].freeze
      QUOTES = %w[" '].freeze

      def initialize(css)
        @css = css.to_s
      end

      def rules
        Parser.new(@css).rules
      end

      class Cursor
        def initialize(css)
          @bytes = css.to_s.b
          @scanner = StringScanner.new(@bytes)
        end

        def eos?
          @scanner.eos?
        end

        def peek
          @scanner.peek(1)
        end

        def peek2
          @scanner.peek(2)
        end

        def read_byte
          @scanner.get_byte
        end

        def pos
          @scanner.pos
        end

        def skip_noise
          loop do
            @scanner.skip(/[ \t\r\n\f]+/)
            break unless comment_start?

            skip_comment
          end
        end

        def skipped_comment_or_string?
          if comment_start?
            skip_comment
          elsif quote?
            skip_string
          elsif peek == "\\"
            2.times { read_byte }
          else
            return false
          end
          true
        end

        def skip_until_open
          until eos?
            next if skipped_comment_or_string?
            break if OPENERS.include?(peek)

            @scanner.pos += 1
          end
        end

        def skip_comment
          @scanner.skip_until(%r{\*/}) || @scanner.terminate
        end

        def slice(start, stop)
          return if start >= @bytes.bytesize || stop > @bytes.bytesize
          return utf8("") if stop < start

          utf8(@bytes.byteslice(start, stop - start))
        end

        def slice_body(start)
          stop = pos
          stop -= 1 if stop.positive? && @bytes.getbyte(stop - 1) == 125
          slice(start, stop) || utf8("")
        end

        private

        def comment_start?
          peek2 == "/*"
        end

        def quote?
          QUOTES.include?(peek)
        end

        def skip_string
          quote = read_byte
          consume_string(quote) if quote
        end

        def consume_string(quote)
          until eos?
            char = read_byte
            break if char == quote

            read_byte if char == "\\"
          end
        end

        def utf8(bytes)
          bytes.to_s.dup.force_encoding(Encoding::UTF_8)
        end
      end

      class Parser
        def initialize(css)
          @cursor = Cursor.new(css)
        end

        def rules
          collected = []
          until @cursor.eos?
            @cursor.skip_noise
            break if @cursor.eos?

            rule = next_rule
            collected << rule if rule
          end
          collected
        end

        private

        def next_rule
          @cursor.peek == "@" ? read_at_rule : read_style_rule
        end

        def read_at_rule
          prelude = read_prelude
          return if prelude.nil?

          finish_at_rule(prelude)
        end

        def finish_at_rule(prelude)
          if @cursor.peek == ";"
            @cursor.read_byte
            Rule.new(prelude: prelude, body: nil, at_rule: true)
          else
            Rule.new(prelude: prelude, body: read_block, at_rule: true)
          end
        end

        def read_style_rule
          prelude = read_prelude
          return if prelude.nil?
          return skip_semicolon if @cursor.peek == ";"
          return unless @cursor.peek == "{"

          Rule.new(prelude: prelude, body: read_block, at_rule: false)
        end

        def skip_semicolon
          @cursor.read_byte
          nil
        end

        def read_prelude
          start = @cursor.pos
          @cursor.skip_until_open
          return if @cursor.eos?

          @cursor.slice(start, @cursor.pos)
        end

        def read_block
          return @cursor.slice(0, 0) unless @cursor.peek == "{"

          @cursor.read_byte
          start = @cursor.pos
          close_block
          @cursor.slice_body(start)
        end

        def close_block
          depth = 1
          depth = step_block(depth) while !@cursor.eos? && depth.positive?
        end

        def step_block(depth)
          return depth if @cursor.skipped_comment_or_string?

          char = @cursor.read_byte
          return depth + 1 if char == "{"
          return depth - 1 if char == "}"

          depth
        end
      end
    end
  end
end
