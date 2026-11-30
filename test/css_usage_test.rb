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
end
