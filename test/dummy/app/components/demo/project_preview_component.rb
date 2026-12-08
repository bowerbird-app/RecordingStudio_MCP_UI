# frozen_string_literal: true

module Demo
  class ProjectPreviewComponent < ViewComponent::Base
    def initialize(data: {})
      @data = data.stringify_keys
    end

    def title
      @data["title"]
    end

    def description
      @data["description"]
    end

    def status
      @data["status"]
    end

    def record_id
      @data["id"].to_s
    end

    def pin_args
      { "id" => @data["id"] }.to_json
    end

    def pressed_value
      @data["pressed"] == true ? "true" : "false"
    end

    def pin_label
      label = @data["pin_label"]
      return label if label.is_a?(String) && !label.empty?

      "Not pinned"
    end

    def note_text
      text = @data["note"]
      text.is_a?(String) ? text : ""
    end

    def stamp_args
      { "parent_id" => "$record.id" }.to_json
    end

    def choices_args
      { "parent_id" => "$record.id" }.to_json
    end

    def choice_args
      { "parent_id" => "$record.id", "choice_id" => "$item.id" }.to_json
    end

    def group_args
      { "parent_id" => "$record.id", "group_id" => "$item.id" }.to_json
    end

    def groups_args
      { "parent_id" => "$record.id" }.to_json
    end

    def pressed_slots
      helpers.safe_join([
        helpers.tag.span(star_glyph(false), data: { mcp_pressed_show: "off" }, aria: { hidden: true }),
        helpers.tag.span(star_glyph(true), data: { mcp_pressed_show: "on" }, aria: { hidden: true })
      ])
    end

    private

    STAR_PATH = "M11.48 3.5a.56.56 0 0 1 1.04 0l2.12 5.11a.56.56 0 0 0 .48.35l5.52.44c.5.04.7.66.32.99l-4.2 3.6a.56.56 0 0 0-.18.56l1.28 5.38a.56.56 0 0 1-.84.61l-4.73-2.88a.56.56 0 0 0-.59 0l-4.72 2.88a.56.56 0 0 1-.84-.61l1.28-5.38a.56.56 0 0 0-.18-.56l-4.2-3.6a.56.56 0 0 1 .32-.99l5.52-.44a.56.56 0 0 0 .48-.35L11.48 3.5Z"

    def star_glyph(filled)
      helpers.tag.svg(
        helpers.tag.path(d: STAR_PATH),
        xmlns: "http://www.w3.org/2000/svg",
        viewBox: "0 0 24 24",
        width: "18",
        height: "18",
        fill: (filled ? "currentColor" : "none"),
        stroke: "currentColor",
        "stroke-width": "1.5",
        "aria-hidden": "true"
      )
    end
  end
end
