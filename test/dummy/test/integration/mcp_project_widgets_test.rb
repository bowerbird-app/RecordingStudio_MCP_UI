# frozen_string_literal: true

require "test_helper"

class McpProjectWidgetsTest < ActionDispatch::IntegrationTest
  include OauthDummyHelpers

  setup do
    @user = create_user
    _root, @access_recording = create_access_recording_for(user: @user)
    @pkce = pkce_pair
    @oauth_client, = create_oauth_client(name: "MCP Project Widgets")
    @project = Project.create!(
      title: "Widget House",
      description: "A project the widget can edit.",
      status: "active"
    )
    @token = issue_delegated_token(
      oauth_client: @oauth_client,
      user: @user,
      access_recording: @access_recording,
      role: "edit",
      pkce: @pkce
    )
  end

  teardown do
    Current.actor = nil if defined?(Current)
  end

  test "tools list advertises ui resourceUri for project tools" do
    post "/recording_studio_mcp",
         params: rpc("tools/list").to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    body = JSON.parse(response.body)
    tools = body.dig("result", "tools")
    assert tools, body.inspect
    show = tools.find { |tool| tool["name"] == "projects.show" }
    update = tools.find { |tool| tool["name"] == "projects.update" }
    assert show, tools.map { |tool| tool["name"] }.inspect
    assert update, tools.map { |tool| tool["name"] }.inspect

    assert_equal "ui://projects/preview", show.dig("_meta", "ui", "resourceUri").to_s.split("?", 2).first
    assert_equal "ui://projects/editor", update.dig("_meta", "ui", "resourceUri").to_s.split("?", 2).first
  end

  test "every registered widget packages with empty data" do
    widgets = RecordingStudio::MCP_UI.list
    refute_empty widgets

    widgets.each do |widget|
      document = RecordingStudio::MCP_UI.package(widget.id, data: {})
      assert document.html.present?, widget.id
      assert_includes document.html, "mcp-ui-config"
    end
  end

  test "resources read returns the packaged widget html" do
    post "/recording_studio_mcp",
         params: rpc("resources/read", uri: "ui://projects/preview").to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    preview = JSON.parse(response.body)
    refute preview["error"], preview.inspect
    preview_html = (preview.dig("result", "contents") || preview.dig("result", "content")).first.fetch("text")
    assert_includes preview_html, "mcp-ui-config"
    assert_includes preview_html, "data-mcp-text=\"title\""

    post "/recording_studio_mcp",
         params: rpc("resources/read", uri: "ui://projects/editor").to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    result = JSON.parse(response.body).fetch("result")
    contents = result["contents"] || result["content"]
    html = contents.first.fetch("text")

    assert_includes html, "mcp-ui-config"
    assert_includes html, "projects.update"
    assert_includes html, "McpApps"
  end

  test "projects show returns fields at the top of structuredContent" do
    post "/recording_studio_mcp",
         params: rpc("tools/call", name: "projects.show", arguments: { id: @project.id }).to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    payload = JSON.parse(response.body)
    refute payload.dig("result", "isError"), payload.inspect
    body = payload.dig("result", "structuredContent")
    assert body, payload.inspect
    refute body.key?("json"), body.inspect

    assert_equal @project.id, body["id"]
    assert_equal "Widget House", body["title"]
    assert_equal "A project the widget can edit.", body["description"]
    assert_equal "active", body["status"]
    assert_equal @project.revision, body["revision"]
    assert_equal "https://example.com/demos/#{@project.id}", body["url"]
  end

  test "calling the real update tool persists the project" do
    post "/recording_studio_mcp",
         params: rpc(
           "tools/call",
           name: "projects.update",
           arguments: {
             id: @project.id,
             title: "Updated House",
             description: @project.description,
             status: "draft",
             revision: @project.revision
           }
         ).to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    payload = JSON.parse(response.body)
    refute payload.dig("result", "isError")
    body = tool_payload(payload)
    data = body["data"] || body

    assert_equal "Updated House", data["title"]
    assert_equal @project.id, data["id"]
    assert_equal @project.reload.revision, data["revision"]
    assert_equal "Updated House", @project.title
    assert_equal "draft", @project.status
    assert body["contextUpdate"].to_s.include?("Updated House")
  end

  test "view role cannot persist through projects.update" do
    viewer = create_user
    workspace = Workspace.create!(name: "View Widget Workspace #{SecureRandom.hex(4)}")
    Current.actor = @user
    view_root = RecordingStudio.create_root_recording!(workspace, actor: @user)
    grant_or_bootstrap_access!(recording: view_root, actor: @user, role: :admin)
    view_access = grant_or_bootstrap_access!(
      recording: view_root,
      actor: viewer,
      role: :view,
      manager_actor: @user
    )
    refute_nil view_access
    view_token = issue_delegated_token(
      oauth_client: @oauth_client,
      user: viewer,
      access_recording: view_access,
      role: "view",
      pkce: pkce_pair
    )

    post "/recording_studio_mcp",
         params: rpc(
           "tools/call",
           name: "projects.update",
           arguments: {
             id: @project.id,
             title: "Locked House",
             description: @project.description,
             status: "draft",
             revision: @project.revision
           }
         ).to_json,
         headers: json_headers("Authorization" => "Bearer #{view_token}")

    assert_response :success, response.body
    payload = JSON.parse(response.body)
    body = tool_payload(payload)
    assert_equal false, body["ok"]
    assert_equal "unauthorized", body["error"]
    assert_equal "Widget House", @project.reload.title
    assert view_root.present?
  end

  test "stale revision on the update tool returns a conflict" do
    post "/recording_studio_mcp",
         params: rpc(
           "tools/call",
           name: "projects.update",
           arguments: {
             id: @project.id,
             title: "Stale House",
             description: @project.description,
             status: "draft",
             revision: @project.revision - 1
           }
         ).to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    payload = JSON.parse(response.body)
    body = tool_payload(payload)
    assert_equal false, body["ok"]
    assert_equal "conflict", body["error"]
    assert_equal "Widget House", @project.reload.title
  end

  test "mcp post persists a usage log row with the 0.58 columns" do
    RecordingStudioMcp::UsageLog.reset_column_information
    %w[api_key error_code error_class error_message].each do |column|
      assert_includes RecordingStudioMcp::UsageLog.column_names, column
    end

    before = RecordingStudioMcp::UsageLog.count
    post "/recording_studio_mcp",
         params: rpc("tools/call", name: "projects.show", arguments: { id: @project.id }).to_json,
         headers: json_headers("Authorization" => "Bearer #{@token}")

    assert_response :success, response.body
    payload = JSON.parse(response.body)
    refute payload.dig("result", "isError"), payload.inspect

    assert_equal before + 1, RecordingStudioMcp::UsageLog.count
    log = RecordingStudioMcp::UsageLog.order(:occurred_at, :created_at).last
    assert_equal "tools/call", log.method_name
    assert_equal "projects.show", log.subject_name
    assert_equal "public", log.api_key
    assert_nil log.error_code
    assert_nil log.error_class
    assert_nil log.error_message
    refute log.failed
  end
end
