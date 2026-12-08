# frozen_string_literal: true

require "test_helper"
require "timeout"
require "tmpdir"

class PackagedIframeTest < Minitest::Test
  CHROME = [
    "/opt/google/chrome/chrome",
    "/usr/bin/google-chrome-stable",
    "google-chrome-stable",
    "google-chrome"
  ].freeze

  class ProbeComponent < ViewComponent::Base
    def initialize(data:)
      super()
      @data = data
    end

    def call
      %(<p class="pk-probe">#{ERB::Util.html_escape(@data['title'].to_s)}</p>).html_safe
    end
  end

  def setup
    RecordingStudio::MCP_UI.reset_registry!
    @original_compiled_css_path = RecordingStudio::MCP_UI.configuration.compiled_css_path
  end

  def teardown
    RecordingStudio::MCP_UI.configuration.compiled_css_path = @original_compiled_css_path
    RecordingStudio::MCP_UI.reset_registry!
  end

  def test_sandboxed_iframe_applies_packaged_css
    chrome = chrome_bin
    skip "headless Chrome is not installed" unless chrome

    Dir.mktmpdir do |dir|
      host_css = File.join(dir, "host.css")
      File.write(host_css, ".pk-probe{color:rgb(18, 52, 86);font-size:19px}.unused-iframe{color:red}")
      RecordingStudio::MCP_UI.configuration.compiled_css_path = host_css
      RecordingStudio::MCP_UI.register("presskits.card", component: ProbeComponent)
      document = RecordingStudio::MCP_UI.package("presskits.card", data: { title: "Spring" })
      css = document.html[%r{<style>(.*?)</style>}m, 1]
      refute_nil css
      refute_includes css, ".unused-iframe"

      widget_path = File.join(dir, "widget.html")
      File.write(widget_path, slim_widget(css))
      parent_path = File.join(dir, "parent.html")
      File.write(parent_path, parent_html)
      dump = dump_dom(chrome, dir, parent_path)

      assert_includes dump, 'data-probe-color="rgb(18, 52, 86)"'
      assert_includes dump, 'data-probe-font="19px"'
    end
  end

  private

  def chrome_bin
    CHROME.each do |name|
      return name if name.start_with?("/") && File.executable?(name)

      path = `command -v #{name} 2>/dev/null`.strip
      return path unless path.empty?
    end
    nil
  end

  def slim_widget(css)
    <<~HTML
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>#{css}</style>
      </head>
      <body>
        <p class="pk-probe">Spring</p>
        <script>
          (function () {
            var node = document.querySelector(".pk-probe");
            var style = node ? getComputedStyle(node) : null;
            var payload = JSON.stringify({
              color: style ? style.color : "missing",
              fontSize: style ? style.fontSize : "missing"
            });
            if (window.parent && window.parent !== window) {
              window.parent.postMessage(payload, "*");
            }
          })();
        </script>
      </body>
      </html>
    HTML
  end

  def parent_html
    <<~HTML
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"><title>host</title></head>
      <body>
        <iframe sandbox="allow-scripts" src="widget.html"></iframe>
        <script>
          window.addEventListener("message", function (event) {
            var data = JSON.parse(event.data);
            document.documentElement.setAttribute("data-probe-color", data.color);
            document.documentElement.setAttribute("data-probe-font", data.fontSize);
          });
        </script>
      </body>
      </html>
    HTML
  end

  def dump_dom(chrome, dir, path)
    dump_dom_once(chrome, dir, path, "chrome-profile")
  rescue Timeout::Error
    dump_dom_once(chrome, dir, path, "chrome-profile-retry")
  end

  def dump_dom_once(chrome, dir, path, profile_name)
    profile = File.join(dir, profile_name)
    command = [
      chrome,
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--user-data-dir=#{profile}",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--virtual-time-budget=5000",
      "--dump-dom",
      "file://#{path}"
    ]
    read, write = IO.pipe
    pid = Process.spawn(*command, out: write, err: File::NULL)
    write.close
    begin
      output = Timeout.timeout(20) { read.read }
      _waited, status = Process.wait2(pid)
      pid = nil
      raise "Chrome dump-dom failed (#{status.exitstatus})" unless status.success?

      output
    rescue Timeout::Error
      kill_process(pid)
      pid = nil
      raise
    ensure
      read.close
      kill_process(pid)
    end
  end

  def kill_process(pid)
    return unless pid

    Process.kill("TERM", pid)
    Timeout.timeout(2) { Process.wait(pid) }
  rescue Errno::ESRCH, Errno::ECHILD
    nil
  rescue Timeout::Error
    force_kill(pid)
  end

  def force_kill(pid)
    Process.kill("KILL", pid)
    Process.wait(pid)
  rescue Errno::ESRCH, Errno::ECHILD
    nil
  end
end
