# frozen_string_literal: true

require "test_helper"

class CssUsageTest < Minitest::Test
  def test_keeps_used_class_and_root_rules
    html = %(<div class="pk-title h-full">Hi</div>)
    css = <<~CSS
      :root { --space: 1rem; }
      .pk-title { color: rgb(1, 2, 3); }
      .h-full { height: 100%; }
      .never-used { color: red; }
    CSS

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, "--space: 1rem"
    assert_includes filtered, ".pk-title"
    assert_includes filtered, ".h-full"
    refute_includes filtered, ".never-used"
  end

  def test_keeps_escaped_tailwind_arbitrary_class
    html = %(<button class="px-[var(--button-padding-x-md)]">Go</button>)
    css = ".px-\\[var\\(--button-padding-x-md\\)\\]{padding-left:1px}.other{color:red}"

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, ".px-\\[var\\(--button-padding-x-md\\)\\]"
    refute_includes filtered, ".other"
  end

  def test_keeps_rules_after_backslash_escaped_quote_in_selector
    html = %(<div class="keep-after-quote">x</div>)
    css = <<~CSS
      .before\\:content-\\[\\'\\'\\]{--tw-content:"";content:var(--tw-content)}
      .keep-after-quote{color:rgb(1, 2, 3)}
      @property --tw-gradient-from {
        syntax: "<color>";
        inherits: false;
        initial-value: #0000;
      }
      @keyframes spin {
        to { transform: rotate(360deg); }
      }
    CSS

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, ".keep-after-quote{color:rgb(1, 2, 3)}"
    assert_includes filtered, "@property --tw-gradient-from"
    assert_includes filtered, "@keyframes spin"
  end

  def test_dummy_built_css_keeps_property_and_keyframes
    path = File.expand_path("dummy/app/assets/builds/tailwind.css", __dir__)
    skip "dummy Tailwind build is missing" unless File.file?(path)

    css = File.read(path)
    filtered = RecordingStudio::McpUi::CssUsage.new("<div></div>").filter(css)

    assert_operator css.scan(/@property\b/).size, :>, 0
    assert_operator css.scan(/@keyframes\b/).size, :>, 0
    assert_equal css.scan(/@property\b/).size, filtered.scan(/@property\b/).size
    assert_equal css.scan(/@keyframes\b/).size, filtered.scan(/@keyframes\b/).size
  end

  def test_drops_import_and_unused_nested_media
    html = %(<p class="keep">x</p>)
    css = <<~CSS
      @import url("variables.css");
      @media (min-width: 40rem) {
        .keep { display: block; }
        .gone { display: none; }
      }
    CSS

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    refute_includes filtered, "@import"
    assert_includes filtered, ".keep"
    refute_includes filtered, ".gone"
  end

  def test_keeps_attribute_selectors_present_in_html
    html = %(<div data-mcp-expand class="pk">x</div>)
    css = %([data-mcp-expand]{cursor:pointer}[data-other]{color:red})

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, "[data-mcp-expand]"
    refute_includes filtered, "[data-other]"
  end

  def test_keeps_runtime_and_sanitize_selectors_without_html
    css = <<~CSS
      .hidden { display: none; }
      [hidden] { display: none; }
      [data-mcp-link] { cursor: pointer; }
      [data-mcp-list-item] { list-style: none; }
      [data-mcp-list-layout] { display: flex; }
      [data-mcp-list-empty] { margin: 0; }
      [data-mcp-item-id] { outline: 0; }
      [data-kind] { color: blue; }
      [data-mcp-display-mode] { display: block; }
      [data-mcp-call] { cursor: pointer; }
      [data-mcp-call-error] { color: red; }
      [data-mcp-form] { display: block; }
      [data-mcp-form-close] { cursor: pointer; }
      [data-mcp-pressed] { box-shadow: none; }
      [aria-pressed] { cursor: pointer; }
      [data-mcp-pressed-show] { display: none; }
      [data-mcp-pressed-class] { cursor: pointer; }
      [data-mcp-pressed-any] { cursor: pointer; }
      [data-mcp-call-pressed] { cursor: pointer; }
      [data-mcp-args-pressed] { cursor: pointer; }
      [data-mcp-refresh] { cursor: pointer; }
      .mcp-display-mode-inline { min-height: 1px; }
      .mcp-display-mode-fullscreen { min-height: 2px; }
      .is-saving { opacity: 0.5; }
      .is-dirty { outline: 1px solid red; }
      .mcp-ui-error { color: red; }
      .is-open { display: block; }
      [data-state] { color: green; }
      a { color: inherit; }
      strong { font-weight: 600; }
      ol, ul { margin: 0; }
      .never-runtime { color: red; }
    CSS

    filtered = RecordingStudio::McpUi::CssUsage.new("<div></div>").filter(css)

    assert_includes filtered, ".hidden"
    assert_includes filtered, "[hidden]"
    assert_includes filtered, "[data-mcp-link]"
    assert_includes filtered, "[data-mcp-list-item]"
    assert_includes filtered, "[data-mcp-list-layout]"
    assert_includes filtered, "[data-mcp-list-empty]"
    assert_includes filtered, "[data-mcp-item-id]"
    assert_equal %w[data-mcp-item-id data-mcp-list-empty data-mcp-list-layout],
                 RecordingStudio::McpUi::CssUsageRecords::RECORDS_RUNTIME_ATTRS
    assert_includes filtered, "[data-kind]"
    assert_includes filtered, "[data-mcp-display-mode]"
    assert_includes filtered, "[data-mcp-call]"
    assert_includes filtered, "[data-mcp-call-error]"
    assert_includes filtered, "[data-mcp-form]"
    assert_includes filtered, "[data-mcp-form-close]"
    assert_includes filtered, "[data-mcp-pressed]"
    assert_includes filtered, "[aria-pressed]"
    assert_includes filtered, "[data-mcp-pressed-show]"
    assert_includes filtered, "[data-mcp-pressed-class]"
    assert_includes filtered, "[data-mcp-pressed-any]"
    assert_includes filtered, "[data-mcp-call-pressed]"
    assert_includes filtered, "[data-mcp-args-pressed]"
    assert_includes filtered, "[data-mcp-refresh]"
    assert_includes filtered, ".mcp-display-mode-inline"
    assert_includes filtered, ".mcp-display-mode-fullscreen"
    assert_includes filtered, ".is-saving"
    assert_includes filtered, ".is-dirty"
    assert_includes filtered, ".mcp-ui-error"
    refute_includes filtered, ".is-open"
    refute_includes filtered, "[data-state]"
    assert_includes filtered, "a {"
    assert_includes filtered, "strong {"
    assert_includes filtered, "ol, ul"
    refute_includes filtered, ".never-runtime"
  end

  def test_indexes_pressed_class_tokens_from_the_attribute
    html = %(<button class="fp-button" data-mcp-pressed-class="is-on 1bad a:b">x</button>)
    css = ".is-on{color:red}.1bad{color:blue}.gone{color:black}"

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, ".is-on"
    refute_includes filtered, ".gone"
    assert_match(/\A[A-Za-z_][A-Za-z0-9_-]*\z/, "is-on")
    refute_match(RecordingStudio::McpUi::CssUsageRecords::PRESSED_CLASS_TOKEN, "1bad")
    refute_match(RecordingStudio::McpUi::CssUsageRecords::PRESSED_CLASS_TOKEN, "a:b")
  end

  def test_keeps_safelist_selectors
    html = %(<div class="keep">x</div>)
    css = ".keep{color:red}.widget-only:hover{color:blue}.gone{color:black}"

    filtered = RecordingStudio::McpUi::CssUsage.new(html, safelist: [".widget-only:hover"]).filter(css)

    assert_includes filtered, ".keep"
    assert_includes filtered, ".widget-only:hover"
    refute_includes filtered, ".gone"
  end

  def test_sanitize_tags_match_boot_html_allowed
    boot = File.read(File.expand_path("../app/javascript/recording_studio_mcp_ui/boot.js", __dir__))
    allowed = boot[/var HTML_ALLOWED = \{([^}]+)\}/m, 1].scan(/^\s*([A-Za-z][A-Za-z0-9]*):/m).flatten
    assert_equal RecordingStudio::McpUi::CssUsage::Index::SANITIZE_TAGS, allowed
  end

  def test_keeps_records_hidden_rule_when_widget_html_has_list_field
    html = %(<article data-mcp-list-field="records">x</article>)
    css = <<~CSS
      [data-mcp-list-field="records"][hidden] { display: none; }
      [data-mcp-list-empty][hidden] { display: none; }
      .never-used { color: red; }
    CSS

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, "[data-mcp-list-field=\"records\"][hidden]"
    refute_includes filtered, ".never-used"
  end

  def test_splits_selectors_on_top_level_commas_only
    html = %(<div class="keep">x</div>)
    css = ".keep:not(.gone, .other){color:red}.gone:not(.keep, .x){color:blue}"

    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)

    assert_includes filtered, ".keep:not(.gone, .other)"
    refute_includes filtered, ".gone:not(.keep, .x)"
  end

  def test_filters_large_non_ascii_css_quickly
    html = %(<p class="keep">x</p>)
    used = ".keep{color:red}"
    filler = ("/* → */.pad-#{'x' * 40}{margin:0}" * 9_000)
    css = "#{used}#{filler}"
    assert_operator css.bytesize, :>=, 500_000

    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    filtered = RecordingStudio::McpUi::CssUsage.new(html).filter(css)
    elapsed = Process.clock_gettime(Process::CLOCK_MONOTONIC) - started

    assert_includes filtered, ".keep{color:red}"
    refute_includes filtered, ".pad-x"
    assert_operator elapsed, :<, 2.0
  end
end
