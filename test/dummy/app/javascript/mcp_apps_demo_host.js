(function () {
  "use strict";

  var frame = document.getElementById("mcp-ui-frame");
  if (!frame) return;

  var saveUrl = frame.getAttribute("data-save-url");
  var projectId = frame.getAttribute("data-project-id");
  var csrf = document.querySelector("meta[name='csrf-token']");
  var csrfToken = csrf ? csrf.content : "";

  function reply(source, id, result) {
    source.postMessage({ jsonrpc: "2.0", id: id, result: result }, "*");
  }

  function fitFrame(height) {
    if (typeof height !== "number" || height !== height || height <= 0) return;
    var border = frame.offsetHeight - frame.clientHeight;
    if (border < 0) border = 0;
    var pixels = Math.ceil(height + border) + "px";
    frame.style.height = pixels;
    frame.style.minHeight = pixels;
  }

  function initializeResult(params) {
    return {
      protocolVersion: (params && params.protocolVersion) || "2026-01-26",
      hostInfo: { name: "recording-studio-dummy", version: "0.1.0" },
      hostCapabilities: {
        serverTools: { listChanged: true },
        updateModelContext: { text: {}, structuredContent: {} }
      },
      hostContext: {
        displayMode: "inline",
        availableDisplayModes: ["inline", "fullscreen"]
      }
    };
  }

  function projectSnapshot() {
    var raw = frame.getAttribute("data-project");
    if (!raw) return {};
    try {
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  var project = projectSnapshot();
  var pinned = project.pressed === true;
  var groups = [
    { id: "north", name: "North", starred: false },
    { id: "south", name: "South", starred: false }
  ];
  var groupSerial = 2;
  var choices = [
    { id: "sunrise", name: "Sunrise", selected: true },
    { id: "harbor", name: "Harbor", selected: false },
    { id: "night", name: "Night", selected: false }
  ];

  function sameProject(args) {
    return String(args && args.parent_id) === String(projectId);
  }

  function toolError(source, id, message) {
    reply(source, id, {
      isError: true,
      content: [{ type: "text", text: message }]
    });
  }

  function copyProject(extra) {
    var data = {};
    Object.keys(project).forEach(function (key) { data[key] = project[key]; });
    Object.keys(extra || {}).forEach(function (key) { data[key] = extra[key]; });
    data.pressed = pinned;
    data.pin_label = pinned ? "Pinned" : "Not pinned";
    return data;
  }

  function toolResult(extra) {
    return {
      content: [],
      structuredContent: {
        ok: true,
        pressed: pinned,
        data: copyProject(extra)
      }
    };
  }

  window.addEventListener("message", function (event) {
    if (event.source !== frame.contentWindow) return;
    var message = event.data;
    if (!message || message.jsonrpc !== "2.0" || !message.method) return;

    if (message.method === "ui/initialize") {
      reply(event.source, message.id, initializeResult(message.params));
      return;
    }

    if (message.method === "ui/notifications/size-changed") {
      fitFrame(message.params && message.params.height);
      return;
    }

    if (message.method === "ui/request-display-mode") {
      var requested = message.params && message.params.mode;
      var mode = requested === "fullscreen" || requested === "inline" ? requested : "inline";
      reply(event.source, message.id, { mode: mode });
      return;
    }

    if (message.method === "ui/open-link") {
      reply(event.source, message.id, {});
      return;
    }

    if (message.method === "tools/call") {
      var name = message.params && message.params.name;
      var args = (message.params && message.params.arguments) || {};
      if (name === "projects.pin") {
        pinned = !pinned;
        reply(event.source, message.id, toolResult({}));
        return;
      }
      if (name === "projects.note") {
        var note = args.note == null ? "" : String(args.note);
        project.note = note;
        reply(event.source, message.id, toolResult({ note: note }));
        return;
      }
      if (name === "projects.stamp") {
        if (!sameProject(args)) {
          toolError(event.source, message.id, "That project is missing.");
          return;
        }
        reply(event.source, message.id, {
          content: [],
          structuredContent: {
            ok: true,
            data: { title: "Replaced title", stamped: true, stamp_label: "Stamped" }
          }
        });
        return;
      }
      if (name === "projects.choices") {
        if (!sameProject(args)) {
          toolError(event.source, message.id, "That project is missing.");
          return;
        }
        reply(event.source, message.id, {
          content: [],
          structuredContent: {
            ok: true,
            data: {
              title: "Replaced title",
              items: choices.map(function (item) {
                return { id: item.id, name: item.name, selected: item.selected === true };
              })
            }
          }
        });
        return;
      }
      if (name === "projects.groups") {
        if (!sameProject(args)) {
          toolError(event.source, message.id, "That project is missing.");
          return;
        }
        reply(event.source, message.id, {
          content: [],
          structuredContent: {
            ok: true,
            data: {
              items: groups.map(function (item) {
                return { id: item.id, name: item.name, starred: item.starred === true };
              })
            }
          }
        });
        return;
      }
      if (name === "projects.star" || name === "projects.unstar") {
        if (!sameProject(args)) {
          toolError(event.source, message.id, "That project is missing.");
          return;
        }
        var group = null;
        groups.forEach(function (item) {
          if (item.id === args.group_id) group = item;
        });
        if (!group) {
          toolError(event.source, message.id, "That group is missing.");
          return;
        }
        group.starred = name === "projects.star";
        reply(event.source, message.id, {
          content: [],
          structuredContent: { ok: true, data: { starred: group.starred } }
        });
        return;
      }
      if (name === "projects.group") {
        if (!sameProject(args)) {
          toolError(event.source, message.id, "That project is missing.");
          return;
        }
        var label = args.name == null ? "" : String(args.name).trim();
        if (!label) {
          toolError(event.source, message.id, "Name the group first.");
          return;
        }
        groupSerial += 1;
        groups.push({ id: "group-" + groupSerial, name: label, starred: false });
        reply(event.source, message.id, {
          content: [],
          structuredContent: { ok: true, data: { name: label } }
        });
        return;
      }
      if (name === "projects.choose") {
        if (!sameProject(args)) {
          toolError(event.source, message.id, "That project is missing.");
          return;
        }
        var picked = null;
        choices.forEach(function (item) {
          if (item.id === args.choice_id) {
            item.selected = item.selected !== true;
            picked = item;
          }
        });
        if (!picked) {
          toolError(event.source, message.id, "That choice is missing.");
          return;
        }
        reply(event.source, message.id, {
          content: [],
          structuredContent: {
            ok: true,
            data: { title: "Replaced title", selected: picked.selected === true }
          }
        });
        return;
      }
      var saveArgs = Object.assign({}, args, { id: projectId });
      fetch(saveUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken
        },
        body: JSON.stringify(saveArgs)
      }).then(function (response) {
        return response.json().then(function (body) {
          reply(event.source, message.id, { content: [], structuredContent: body });
        });
      }).catch(function (error) {
        event.source.postMessage({
          jsonrpc: "2.0",
          id: message.id,
          error: { code: -32000, message: String(error) }
        }, "*");
      });
      return;
    }

    if (message.method === "ui/update-model-context" && message.id !== undefined) {
      reply(event.source, message.id, {});
    }
  });
})();
