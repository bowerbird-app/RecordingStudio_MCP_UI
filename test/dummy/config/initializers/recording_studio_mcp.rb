# frozen_string_literal: true

RecordingStudioMcp.configure do |config|
  config.mcp_mount_path = "/recording_studio_mcp"
  config.oauth_protected_resource_path = "/.well-known/oauth-protected-resource/recording_studio_mcp"
  config.oauth_engine_mount_path = "/recording_studio_oauth"
  config.events_enabled = false
  config.allowed_origins = ENV.fetch("DUMMY_ALLOWED_ORIGINS", "").split(",").map(&:strip).reject(&:blank?)
end

RecordingStudioMcp.register_tool(
  name: "projects.show",
  endpoint: "projects.show",
  title: "Show project",
  description: "Show a project.",
  input: {},
  output: "the project"
)

RecordingStudioMcp.register_tool(
  name: "projects.update",
  endpoint: "projects.update",
  title: "Update project",
  description: "Update a project.",
  input: {},
  output: "the project"
)

RecordingStudioMcp.register_server(:public, api: :public) do
  include_tools "projects.show", "projects.update"
end
