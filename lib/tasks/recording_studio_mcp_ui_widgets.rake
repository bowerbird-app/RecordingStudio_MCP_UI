# frozen_string_literal: true

namespace :recording_studio_mcp_ui do
  namespace :widgets do
    desc "Write the Stimulus widget entrypoint from registered controllers"
    task entrypoint: :environment do
      path = RecordingStudio::MCP_UI.write_widget_entrypoint!
      puts "Wrote #{path}"
    end
  end
end
