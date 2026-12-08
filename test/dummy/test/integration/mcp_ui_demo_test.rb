# frozen_string_literal: true

require "test_helper"
require "devise/test/integration_helpers"

class McpUiDemoTest < ActionDispatch::IntegrationTest
  include Devise::Test::IntegrationHelpers

  setup do
    @user = User.find_or_create_by!(email: "admin@admin.com") do |user|
      user.password = "Password123!"
      user.password_confirmation = "Password123!"
    end
    grant_workspace_access!(user: @user)
    sign_in @user
    @project = Project.find_or_create_by!(title: "Beach House") do |project|
      project.description = "A coastal recording project."
      project.status = "active"
    end
  end

  test "preview page hosts the packaged project card" do
    get demo_path(@project)

    assert_response :success
    assert_includes response.body, "mcp-ui-frame"
    assert_includes response.body, document_demo_path(@project, widget: "projects.preview")
    assert_includes response.body, "availableDisplayModes"
    assert_includes response.body, "ui/notifications/size-changed"
  end

  test "packaged preview keeps the closed CSP and the open-link control" do
    get document_demo_path(@project, widget: "projects.preview")

    assert_response :success
    policy = [
      "default-src 'none'",
      "script-src 'unsafe-inline'",
      "style-src 'unsafe-inline'",
      "img-src data: https:",
      "font-src data:",
      "connect-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-src 'none'",
      "form-action 'none'"
    ].join("; ")
    assert_includes response.body, %(content="#{policy}")
    assert_includes response.body, "Beach House"
    assert_includes response.body, "A coastal recording project."
    assert_includes response.body, "active"
    assert_includes response.body, "Open project"
    assert_includes response.body, "See it big"
    assert_includes response.body, "Pin"
    assert_includes response.body, "Leave a note"
    assert_includes response.body, "Send note"
    assert_includes response.body, "Not pinned"
    assert_includes response.body, 'data-mcp-link-field="url"'
    assert_includes response.body, 'data-mcp-call="projects.pin"'
    assert_includes response.body, "data-mcp-pressed"
    assert_includes response.body, 'aria-pressed="false"'
    assert_includes response.body, 'data-mcp-form="projects.note"'
    assert_match(/<input[^>]*name="note"[^>]*data-mcp-field|data-mcp-field[^>]*name="note"/, response.body)
    assert_includes response.body, "fp-button"
    assert_includes response.body, "No link transport"
    assert_includes response.body, "[data-mcp-link]"
    assert_includes response.body, "[data-mcp-expand]"
    assert_includes response.body, "requestDisplayMode"
    config = JSON.parse(response.body[%r{id="mcp-ui-config">(?<json>.*?)</script>}m, :json])
    assert_equal "https://example.com/demos/#{@project.id}", config.dig("data", "url")
    assert_equal "projects.show", config.dig("actions", "show")
    assert_equal "projects.pin", config.dig("actions", "pin")
    assert_equal "projects.note", config.dig("actions", "note")
    assert_equal "projects.stamp", config.dig("actions", "stamp")
    assert_equal "projects.choices", config.dig("actions", "choices")
    assert_equal "projects.choose", config.dig("actions", "choose")
    assert_equal "projects.groups", config.dig("actions", "groups")
    assert_equal "projects.star", config.dig("actions", "star")
    assert_equal "projects.unstar", config.dig("actions", "unstar")
    assert_equal "projects.group", config.dig("actions", "group")
    assert_includes response.body, 'data-mcp-call="projects.stamp"'
    assert_includes response.body, 'data-mcp-load="projects.choices"'
    assert_includes response.body, 'data-mcp-call="projects.choose"'
    assert_includes response.body, "$record.id"
    assert_includes response.body, "$item.id"
    assert_includes response.body, 'data-mcp-result="local"'
    assert_includes response.body, 'data-mcp-result="stamp"'
    assert_includes response.body, 'data-mcp-pressed-path="selected"'
    assert_includes response.body, 'data-mcp-pressed-path="stamped"'
    assert_includes response.body, 'data-mcp-region="stamp"'
    assert_includes response.body, 'data-mcp-list-field="items"'
    assert_includes response.body, "Stamp it"
    assert_includes response.body, "Choose"
    assert_includes response.body, "Choices"
    assert_includes response.body, "Not stamped yet"
    assert_includes response.body, "Any starred"
    assert_includes response.body, 'data-mcp-pressed-any="groups"'
    assert_includes response.body, 'data-mcp-pressed-show="off"'
    assert_includes response.body, 'data-mcp-pressed-show="on"'
    assert_includes response.body, 'data-mcp-pressed-class="is-starred"'
    assert_includes response.body, 'data-mcp-call="projects.star"'
    assert_includes response.body, 'data-mcp-call-pressed="projects.unstar"'
    assert_includes response.body, 'data-mcp-args-pressed='
    assert_includes response.body, 'data-mcp-load="projects.groups"'
    assert_includes response.body, 'data-mcp-region="groups"'
    assert_includes response.body, 'data-mcp-form="projects.group"'
    assert_includes response.body, 'data-mcp-refresh="groups"'
    assert_includes response.body, "Add group"
    assert_includes response.body, 'value="$record.id"'
    assert_equal "That field is missing.", config.dig("i18n", "calls", "missing_field")
    refute_includes response.body, %(href="https://example.com/demos/#{@project.id}")
    refute_includes response.body, "connect-src 'self'"
    refute_includes response.body, "frame-src 'self'"
  end

  test "editor widget renders fields and packaged document includes runtime" do
    get edit_demo_path(@project)
    assert_response :success
    assert_includes response.body, "mcp-ui-frame"
    assert_includes response.body, document_demo_path(@project, widget: "projects.editor")

    get document_demo_path(@project, widget: "projects.editor")
    assert_response :success
    assert_includes response.headers["Content-Type"], "text/html"
    assert_includes response.body, "mcp-ui-config"
    assert_includes response.body, "Content-Security-Policy"
    assert_includes response.body, "McpApps"
    config = response.body[%r{id="mcp-ui-config">(?<json>.*?)</script>}m, :json]
    refute_nil config
    parsed = JSON.parse(config)
    assert_equal "projects.update", parsed.fetch("actions").fetch("save")
    assert_equal "Saving…", parsed.dig("i18n", "editor", "saving")
    assert_equal "Saved", parsed.dig("i18n", "editor", "saved")
    # Boot-order host override covers the rarely shown save_failed key.
    assert_equal "HOST Save failed", parsed.dig("i18n", "editor", "save_failed")
    refute parsed.fetch("i18n").key?("runtime")
    gem_css_index = response.body.index("--mcp-ui-background: transparent")
    host_css_index = response.body.index("--mcp-ui-padding: 1.25rem")
    refute_nil gem_css_index
    refute_nil host_css_index
    assert gem_css_index < host_css_index, "dummy host widget CSS must follow gem widget.css"
    assert_includes response.body, 'data-mcp-save="save"'
    assert_match(/data-mcp-reset(?:=["'](?:true)?["'])?/, response.body)
    assert_includes response.body, 'name="status"'
    assert_includes response.body, "data-mcp-field"
    assert_includes response.body, "flat-pack-select"
    assert_includes response.body, "fp-button"
    assert_includes response.body, 'data-fp-style="primary"'
    assert_includes response.body, 'data-fp-style="secondary"'
    refute_match(/<button[^>]*>\s*Save\s*<\/button>/, response.body)
    assert_includes response.body, "[data-fp-style=\"primary\"]"
    assert_includes response.body, ".fp-button"
    assert_includes response.body, 'px-\[var\(--button-padding-x-md\)\]'
    assert_includes response.body, 'px-\[var\(--form-control-padding\)\]'
    assert_includes response.body, 'class="mcp-ui-form p-6"'
    assert_includes response.body, ".p-6{padding:calc(var(--spacing) * 6)}"
    refute_includes config, "Password"
    refute_includes config, "token"
  end

  test "save persists through the same domain operation as a conventional update" do
    post save_demo_path(@project), params: {
      title: "Updated House",
      description: @project.description,
      status: "draft",
      revision: @project.revision
    }, as: :json

    assert_response :success
    @project.reload
    assert_equal "Updated House", @project.title
    assert_equal "draft", @project.status
    assert_equal 2, @project.revision
  end

  test "validation error does not persist" do
    post save_demo_path(@project), params: {
      title: "",
      revision: @project.revision
    }, as: :json

    assert_response :unprocessable_entity
    assert_equal "Beach House", @project.reload.title
    assert_equal "validation_failed", response.parsed_body["error"]
  end

  test "access_grant query param cannot bypass Accessible" do
    post save_demo_path(@project), params: {
      title: "Still Allowed",
      description: @project.description,
      status: "active",
      revision: @project.revision,
      access_grant: "denied"
    }, as: :json

    assert_response :success
    assert_equal "Still Allowed", @project.reload.title
  end

  test "preview is hidden without Accessible view" do
    stranger = User.create!(
      email: "demo-stranger-#{SecureRandom.hex(4)}@example.com",
      password: "Password123!",
      password_confirmation: "Password123!"
    )
    sign_in stranger

    get demo_path(@project)

    assert_response :not_found
  end

  test "unauthorized write is rejected" do
    viewer = User.create!(
      email: "demo-viewer-#{SecureRandom.hex(4)}@example.com",
      password: "Password123!",
      password_confirmation: "Password123!"
    )
    grant_workspace_access!(user: viewer, role: :view)
    sign_in viewer

    post save_demo_path(@project), params: {
      title: "Nope",
      revision: @project.revision
    }, as: :json

    assert_response :forbidden
    assert_equal "Beach House", @project.reload.title
  end

  test "stale revision conflicts instead of overwriting" do
    post save_demo_path(@project), params: {
      title: "Stale",
      revision: @project.revision - 1
    }, as: :json

    assert_response :conflict
    assert_equal "Beach House", @project.reload.title
  end

  test "home page links to both demos" do
    get root_path
    assert_response :success
    assert_includes response.body, "MCP UI Demo"
    assert_includes response.body, demo_path(@project)
    assert_includes response.body, edit_demo_path(@project)
  end

  test "packaged document requires a signed-in user" do
    sign_out @user

    get document_demo_path(@project, widget: "projects.preview")

    assert_response :redirect
  end

  test "unknown widget id is not found" do
    get document_demo_path(@project, widget: "projects.secret")

    assert_response :not_found
  end
end
