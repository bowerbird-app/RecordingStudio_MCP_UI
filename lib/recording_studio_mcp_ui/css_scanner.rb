# frozen_string_literal: true

module RecordingStudio
  module McpUi
    class CssScanner
      Rule = Struct.new(:prelude, :body, :at_rule, keyword_init: true)

      def initialize(css)
        @css = css.to_s
      end

      def rules
        parse(@css)
      end

      private

      def parse(css)
        rules = []
        i = 0
        length = css.length
        while i < length
          i = skip_noise(css, i)
          break if i >= length

          if css[i] == "@"
            rule, i = read_at_rule(css, i)
          else
            rule, i = read_style_rule(css, i)
          end
          rules << rule if rule
        end
        rules
      end

      def skip_noise(css, index)
        length = css.length
        while index < length
          if css[index] == "/" && css[index + 1] == "*"
            stop = css.index("*/", index + 2)
            return length unless stop

            index = stop + 2
          elsif css[index].match?(/\s/)
            index += 1
          else
            break
          end
        end
        index
      end

      def read_at_rule(css, index)
        prelude, index = read_until_brace_or_semicolon(css, index)
        return [nil, index] if prelude.nil?

        if css[index] == ";"
          [Rule.new(prelude: prelude, body: nil, at_rule: true), index + 1]
        else
          body, index = read_block(css, index)
          [Rule.new(prelude: prelude, body: body, at_rule: true), index]
        end
      end

      def read_style_rule(css, index)
        prelude, index = read_until_brace_or_semicolon(css, index)
        return [nil, index] if prelude.nil?
        return [nil, index + 1] if css[index] == ";"
        return [nil, index] unless css[index] == "{"

        body, index = read_block(css, index)
        [Rule.new(prelude: prelude, body: body, at_rule: false), index]
      end

      def read_until_brace_or_semicolon(css, index)
        start = index
        index = skip_string_and_comments(css, index) { |ch| ch != "{" && ch != ";" }
        return [nil, index] if index >= css.length

        [css[start...index], index]
      end

      def read_block(css, index)
        return ["", index] unless css[index] == "{"

        index += 1
        start = index
        depth = 1
        length = css.length
        while index < length && depth.positive?
          ch = css[index]
          if ch == "/" && css[index + 1] == "*"
            stop = css.index("*/", index + 2)
            index = stop ? stop + 2 : length
          elsif %w[" '].include?(ch)
            index = skip_string(css, index)
          elsif ch == "{"
            depth += 1
            index += 1
          elsif ch == "}"
            depth -= 1
            index += 1
          else
            index += 1
          end
        end
        stop = depth.zero? ? index - 1 : index
        [css[start...stop], index]
      end

      def skip_string_and_comments(css, index)
        length = css.length
        while index < length
          ch = css[index]
          if ch == "/" && css[index + 1] == "*"
            stop = css.index("*/", index + 2)
            index = stop ? stop + 2 : length
          elsif %w[" '].include?(ch)
            index = skip_string(css, index)
          elsif yield(ch)
            index += 1
          else
            break
          end
        end
        index
      end

      def skip_string(css, index)
        quote = css[index]
        index += 1
        length = css.length
        while index < length
          ch = css[index]
          break if ch == quote

          index += 1 if ch == "\\"
          index += 1
        end
        index < length ? index + 1 : index
      end
    end
  end
end
