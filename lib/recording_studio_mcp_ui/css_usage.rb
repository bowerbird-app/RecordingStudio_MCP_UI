# frozen_string_literal: true

require "digest"

module RecordingStudio
  module McpUi
    class CssUsage
      NESTED_AT = /\A@(?:media|supports|layer|container|scope|document|starting-style)\b/i
      KEEP_AT = /\A@(?:font-face|property|keyframes|counter-style|font-feature-values|page|color-profile|theme)\b/i

      def initialize(html = "", safelist: [], index: nil)
        @index = index || Index.new(html.to_s, safelist)
      end

      def filter(css)
        serialize(CssScanner.new(css).rules)
      end

      def digest
        @index.digest
      end

      private

      def serialize(rules)
        rules.filter_map { |rule| render(rule) }.join
      end

      def render(rule)
        if rule.at_rule
          AtRule.new(@index, rule).render
        elsif @index.keep_style?(rule.prelude)
          "#{rule.prelude}{#{rule.body}}"
        end
      end

      class AtRule
        def initialize(index, rule)
          @index = index
          @rule = rule
          @name = rule.prelude.to_s.strip
        end

        def render
          return if import?
          return "#{@rule.prelude};" if charset?
          return "#{@rule.prelude}{#{@rule.body}}" if KEEP_AT.match?(@name)

          nested_or_style
        end

        private

        def import?
          @name.match?(/\A@import\b/i)
        end

        def charset?
          @rule.body.nil? && @name.match?(/\A@charset\b/i)
        end

        def nested_or_style
          return nested if NESTED_AT.match?(@name)
          return unless @index.keep_style?(@name)

          "#{@rule.prelude}{#{@rule.body}}"
        end

        def nested
          inner = CssUsage.new(index: @index).filter(@rule.body.to_s)
          return if inner.blank?

          "#{@rule.prelude}{#{inner}}"
        end
      end

      module IndexHtml
        private

        def index_html(html)
          index_classes(html)
          index_ids(html)
          index_tags(html)
        end

        def index_classes(html)
          html.scan(/class\s*=\s*"([^"]*)"/i) { |value| add_classes(value.first) }
          html.scan(/class\s*=\s*'([^']*)'/i) { |value| add_classes(value.first) }
        end

        def index_ids(html)
          html.scan(/\sid\s*=\s*"([^"]*)"/i) { |value| @ids << value.first }
          html.scan(/\sid\s*=\s*'([^']*)'/i) { |value| @ids << value.first }
        end

        def index_tags(html)
          html.scan(/<([A-Za-z][A-Za-z0-9:-]*)/) { |value| @tags << value.first.downcase }
          html.scan(/<[^>]+>/) { |tag| index_tag_attrs(tag) }
        end

        def index_tag_attrs(tag)
          tag.scan(/\s([A-Za-z_:][\w:.-]*)/) { |value| @attrs << value.first.downcase }
        end

        def add_classes(value)
          value.to_s.split(/\s+/).each { |name| @classes << name unless name.empty? }
        end
      end

      class Index
        include IndexHtml

        SANITIZE_TAGS = %w[
          a
          blockquote
          br
          em
          h2
          h3
          h4
          li
          ol
          p
          strong
          ul
        ].freeze
        RUNTIME_CLASSES = %w[
          hidden
          is-dirty
          is-saving
          mcp-display-mode-fullscreen
          mcp-display-mode-inline
        ].freeze
        RUNTIME_ATTRS = %w[
          data-kind
          data-mcp-display-mode
          data-mcp-item-id
          data-mcp-link
          data-mcp-list-empty
          data-mcp-list-item
          data-mcp-list-layout
          hidden
        ].freeze

        def initialize(html, safelist)
          @classes = Set.new
          @ids = Set.new
          @attrs = Set.new
          @tags = Set.new
          @safelist = Set.new
          index_html(html.to_s)
          seed_runtime
          apply_safelist(safelist)
        end

        def digest
          Digest::SHA256.hexdigest(digest_parts.join("\n"))
        end

        def keep_style?(prelude)
          CssSelectors.split_top_level(prelude).any? { |selector| keep_selector?(selector) }
        end

        private

        def digest_parts
          [@classes, @ids, @attrs, @tags, @safelist].map { |set| set.to_a.sort.join(",") }
        end

        def seed_runtime
          RUNTIME_CLASSES.each { |name| @classes << name }
          RUNTIME_ATTRS.each { |name| @attrs << name }
          SANITIZE_TAGS.each { |name| @tags << name }
        end

        def apply_safelist(selectors)
          Array(selectors).each { |selector| index_safelist(selector.to_s.strip) }
        end

        def index_safelist(text)
          return if text.empty?

          @safelist << text
          CssSelectors.classes(text).each { |name| @classes << name }
          CssSelectors.ids(text).each { |name| @ids << name }
          CssSelectors.attrs(text).each { |name| @attrs << name }
          CssSelectors.elements(text).each { |name| @tags << name }
        end

        def keep_selector?(selector)
          text = selector.to_s.strip
          return false if text.empty?
          return true if @safelist.include?(text) || rootish?(text)

          keep_tokens?(text)
        end

        def keep_tokens?(text)
          classes = CssSelectors.classes(text)
          ids = CssSelectors.ids(text)
          attrs = CssSelectors.attrs(text)
          return true if hit?(classes, @classes) || hit?(ids, @ids) || hit?(attrs, @attrs)
          return false if classes.any? || ids.any? || attrs.any?

          keep_elements?(text)
        end

        def hit?(names, set)
          names.any? { |name| set.include?(name) }
        end

        def keep_elements?(text)
          elements = CssSelectors.elements(text)
          elements.empty? || hit?(elements, @tags)
        end

        def rootish?(selector)
          selector.match?(/:root|:host|(?<![\w-])(?:html|body)(?![\w-])|\*/)
        end
      end
    end
  end
end
