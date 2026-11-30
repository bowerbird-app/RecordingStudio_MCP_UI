# frozen_string_literal: true

module RecordingStudio
  module McpUi
    class CssUsage
      NESTED_AT = /\A@(?:media|supports|layer|container|scope|document|starting-style)\b/i
      KEEP_AT = /\A@(?:font-face|property|keyframes|counter-style|font-feature-values|page|color-profile|theme)\b/i

      def initialize(html)
        @classes = Set.new
        @ids = Set.new
        @attrs = Set.new
        @tags = Set.new
        index_html(html.to_s)
      end

      def filter(css)
        serialize(CssScanner.new(css).rules)
      end

      private

      def index_html(html)
        html.scan(/class\s*=\s*"([^"]*)"/i) { |value| add_classes(value.first) }
        html.scan(/class\s*=\s*'([^']*)'/i) { |value| add_classes(value.first) }
        html.scan(/\sid\s*=\s*"([^"]*)"/i) { |value| @ids << value.first }
        html.scan(/\sid\s*=\s*'([^']*)'/i) { |value| @ids << value.first }
        html.scan(/<([A-Za-z][A-Za-z0-9:-]*)/) { |value| @tags << value.first.downcase }
        html.scan(/<[^>]+>/) do |tag|
          tag.scan(/\s([A-Za-z_:][\w:.-]*)/) { |value| @attrs << value.first.downcase }
        end
      end

      def add_classes(value)
        value.to_s.split(/\s+/).each { |name| @classes << name unless name.empty? }
      end

      def serialize(rules)
        rules.filter_map { |rule| render(rule) }.join
      end

      def render(rule)
        if rule.at_rule
          render_at(rule)
        elsif keep_style?(rule.prelude)
          "#{rule.prelude}{#{rule.body}}"
        end
      end

      def render_at(rule)
        prelude = rule.prelude
        name = prelude.to_s.strip
        return if name.match?(/\A@import\b/i)
        return "#{prelude};" if rule.body.nil? && keep_bare_at?(name)
        return "#{prelude}{#{rule.body}}" if KEEP_AT.match?(name)

        if NESTED_AT.match?(name)
          inner = serialize(CssScanner.new(rule.body.to_s).rules)
          return if inner.blank?

          return "#{prelude}{#{inner}}"
        end

        "#{prelude}{#{rule.body}}" if keep_style?(name)
      end

      def keep_bare_at?(prelude)
        prelude.match?(/\A@charset\b/i)
      end

      def keep_style?(prelude)
        prelude.to_s.split(",").any? { |selector| keep_selector?(selector) }
      end

      def keep_selector?(selector)
        text = selector.to_s.strip
        return false if text.empty?
        return true if rootish?(text)

        classes = selector_classes(text)
        ids = selector_ids(text)
        attrs = selector_attrs(text)
        return true if classes.any? { |name| @classes.include?(name) }
        return true if ids.any? { |name| @ids.include?(name) }
        return true if attrs.any? { |name| @attrs.include?(name) }
        return false if classes.any? || ids.any? || attrs.any?

        elements = selector_elements(text)
        return true if elements.empty?

        elements.any? { |name| @tags.include?(name) }
      end

      def rootish?(selector)
        selector.match?(/:root|:host|(?<![\w-])(?:html|body)(?![\w-])|\*/)
      end

      def selector_classes(selector)
        selector.scan(/\.((?:\\.|[^\s.#:\[>+~,])+)/).flatten.map { |name| unescape(name) }
      end

      def selector_ids(selector)
        selector.scan(/#((?:\\.|[^\s.#:\[>+~,])+)/).flatten.map { |name| unescape(name) }
      end

      def selector_attrs(selector)
        selector.scan(/\[\s*([A-Za-z_:][\w:.-]*)/).flatten.map(&:downcase)
      end

      def selector_elements(selector)
        selector.scan(/(?:^|[\s>+~,(])([A-Za-z][A-Za-z0-9:-]*)/).flatten.map(&:downcase)
      end

      def unescape(value)
        value.gsub(/\\([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?/) { [Regexp.last_match(1).to_i(16)].pack("U") }
             .gsub(/\\(.)/m, '\1')
      end
    end
  end
end
