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
  end
end
