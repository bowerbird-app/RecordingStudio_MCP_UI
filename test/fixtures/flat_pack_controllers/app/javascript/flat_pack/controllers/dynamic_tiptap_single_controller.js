import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  async load() {
    await import('@tiptap/core')
  }
}
