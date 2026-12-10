# frozen_string_literal: true

module RecordingStudio
  module McpUi
    module FlatPackControllers
      DIR = "app/javascript/flat_pack/controllers"
      BLOCKED = %r{
        (?:from\s+|import\s*\(?\s*)["']@tiptap/
        |["']apexcharts["']
        |GOOGLE_CHARTS_LOADER_URL
      }x
      RELATIVE_IMPORT = /(?:from\s+|import\s*\(\s*)["'](\.[^"']+)["']/

      module_function

      def each(root: engine_root)
        return enum_for(:each, root: root) unless block_given?
        return if root.nil?

        Dir.glob(File.join(root.to_s, DIR, "*_controller.js")).each do |path|
          next if File.basename(path).end_with?("_demo_controller.js")
          next if blocked?(path)

          yield identifier_for(path), path
        end
      end

      def identifier_for(path)
        name = File.basename(path, ".js").sub(/_controller\z/, "")
        "flat-pack--#{name.tr('_', '-')}"
      end

      def blocked?(path)
        source = File.read(path)
        return true if BLOCKED.match?(source)

        relative_javascript_paths(path, source).any? do |dependency|
          BLOCKED.match?(File.read(dependency))
        end
      end

      def engine_root
        return unless defined?(::FlatPack::Engine)

        ::FlatPack::Engine.root
      end

      def relative_javascript_paths(path, source)
        dir = File.dirname(path)
        source.scan(RELATIVE_IMPORT).flatten.filter_map do |specifier|
          javascript_file(File.expand_path(specifier, dir))
        end
      end

      def javascript_file(candidate)
        return candidate if File.file?(candidate)

        with_js = "#{candidate}.js"
        return with_js if File.file?(with_js)

        nil
      end
    end
  end
end
