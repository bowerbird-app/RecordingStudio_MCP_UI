# frozen_string_literal: true

module RecordingStudio
  module McpUi
    module FlatPackControllers
      DIR = "app/javascript/flat_pack/controllers"
      BLOCKED = %r{from\s+["']@tiptap/|["']apexcharts["']|GOOGLE_CHARTS_LOADER_URL}

      module_function

      def each
        return enum_for(:each) unless block_given?
        return unless defined?(::FlatPack::Engine)

        Dir.glob(File.join(::FlatPack::Engine.root.to_s, DIR, "*_controller.js")).each do |path|
          next if File.basename(path).end_with?("_demo_controller.js")
          next if BLOCKED.match?(File.read(path))

          yield identifier_for(path), path
        end
      end

      def identifier_for(path)
        name = File.basename(path, ".js").sub(/_controller\z/, "")
        "flat-pack--#{name.tr('_', '-')}"
      end
    end
  end
end
