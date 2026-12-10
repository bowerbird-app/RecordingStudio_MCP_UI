const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { attachMockHost } = require("./mcp_apps_host_mock");

const ENGINE_JS = path.join(__dirname, "../../app/javascript/recording_studio_mcp_ui");

function classList(store) {
  return {
    add(name) { store[name] = true; },
    remove(name) { delete store[name]; },
    contains(name) { return !!store[name]; }
  };
}

function matches(node, selector) {
  if (selector.charAt(0) === "[" && selector.charAt(selector.length - 1) === "]") {
    const body = selector.slice(1, -1);
    if (body.indexOf("=") !== -1) return false;
    return node.getAttribute(body) != null;
  }
  return String(node.tagName).toLowerCase() === String(selector).toLowerCase();
}

function closest(node, selector) {
  let current = node;
  while (current && current.nodeType === 1) {
    if (matches(current, selector)) return current;
    current = current.parentNode;
  }
  return null;
}

function queryAll(node, selector) {
  const found = [];
  function walk(current) {
    (current.children || []).forEach((child) => {
      if (child.nodeType === 1 && matches(child, selector)) found.push(child);
      walk(child);
    });
  }
  walk(node);
  return found;
}

function el(tag, attrs) {
  const node = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    nodeName: String(tag).toUpperCase(),
    attrs: {},
    children: [],
    parentNode: null,
    disabled: false,
    hidden: false,
    type: "",
    value: "",
    style: {},
    checked: false,
    classNames: {},
    _text: "",
    get textContent() {
      if (node.children.length) return node.children.map((child) => child.textContent).join("");
      return node._text;
    },
    set textContent(value) {
      node.children = [];
      node._text = value == null ? "" : String(value);
    },
    defaultValue: "",
    open: false,
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(node.attrs, name) ? node.attrs[name] : null;
    },
    setAttribute(name, value) {
      node.attrs[name] = String(value);
      if (name === "type") node.type = String(value);
    },
    removeAttribute(name) {
      delete node.attrs[name];
    },
    closest(selector) { return closest(node, selector); },
    getBoundingClientRect() { return { height: 100, width: 400 }; },
    querySelectorAll(selector) { return queryAll(node, selector); },
    get nextSibling() {
      if (!node.parentNode) return null;
      const index = node.parentNode.children.indexOf(node);
      if (index < 0) return null;
      return node.parentNode.children[index + 1] || null;
    },
    listeners: {},
    addEventListener(type, fn) {
      (node.listeners[type] = node.listeners[type] || []).push(fn);
    },
    dispatchEvent(event) {
      if (!event.target) event.target = node;
      event.currentTarget = node;
      (node.listeners[event.type] || []).forEach((fn) => fn(event));
      if (event.bubbles && node.parentNode && typeof node.parentNode.dispatchEvent === "function") {
        node.parentNode.dispatchEvent(event);
      }
      return true;
    },
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = node;
      const index = ref == null ? node.children.length : node.children.indexOf(ref);
      node.children.splice(index < 0 ? node.children.length : index, 0, child);
      return child;
    },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = node;
      node.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = node.children.indexOf(child);
      if (index !== -1) node.children.splice(index, 1);
      child.parentNode = null;
      return child;
    }
  };
  node.classList = classList(node.classNames);
  Object.keys(attrs || {}).forEach((name) => {
    if (name === "text") node.textContent = attrs[name];
    else if (name === "value") {
      node.value = attrs[name];
      node.defaultValue = attrs[name];
    } else node.setAttribute(name, attrs[name]);
  });
  if (node.tagName === "FORM") {
    node.reset = function () {
      function walk(current) {
        (current.children || []).forEach((child) => {
          if (child.nodeType !== 1) return;
          if (Object.prototype.hasOwnProperty.call(child, "value")) child.value = child.defaultValue;
          walk(child);
        });
      }
      walk(node);
    };
  }
  return node;
}

function card() {
  const root = el("div", { id: "mcp-ui-root" });
  const title = el("span", { "data-mcp-text": "title", text: "Beach" });
  const label = el("span", { "data-mcp-text": "pin_label", text: "Not pinned" });
  const pin = el("button", {
    type: "button",
    "data-mcp-call": "projects.pin",
    "data-mcp-args": JSON.stringify({ id: "proj-1" }),
    "data-mcp-pressed": "false",
    "aria-pressed": "false"
  });
  const opener = el("button", { type: "button", "data-mcp-form": "projects.note" });
  const form = el("form", { "data-mcp-form": "projects.note", hidden: "hidden" });
  form.hidden = true;
  const note = el("input", { type: "text", name: "note", "data-mcp-field": "", value: "" });
  const meta = el("input", { type: "text", name: "meta[label]", "data-mcp-field": "", value: "Hello" });
  const submit = el("button", { type: "submit" });
  form.appendChild(note);
  form.appendChild(meta);
  form.appendChild(submit);
  root.appendChild(title);
  root.appendChild(label);
  root.appendChild(pin);
  root.appendChild(opener);
  root.appendChild(form);
  return { root, title, label, pin, opener, form, note, meta, submit };
}

function makeWindow(config, root, listeners) {
  const documentElement = el("html");
  const body = el("body");
  body.appendChild(root);
  documentElement.appendChild(body);
  const windowLike = {
    URL,
    Promise,
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    document: {
      readyState: "complete",
      documentElement,
      body,
      getElementById(id) {
        if (id === "mcp-ui-config") return { textContent: JSON.stringify(config) };
        if (id === "mcp-ui-root") return root;
        return null;
      },
      querySelectorAll(selector) { return queryAll(documentElement, selector); },
      addEventListener(type, fn) {
        (listeners[type] = listeners[type] || []).push(fn);
      },
      dispatchEvent(event) {
        (listeners.dispatched = listeners.dispatched || []).push(event);
        const type = event && event.type;
        if (type) (listeners[type] || []).forEach((fn) => fn(event));
        return true;
      },
      createElement(tag) { return el(tag); }
    },
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
        this.bubbles = !!(init && init.bubbles);
      }
    },
    innerWidth: 400,
    requestAnimationFrame(fn) { fn(); },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    postMessage() {},
    addEventListener() {},
    removeEventListener() {}
  };
  windowLike.window = windowLike;
  windowLike.self = windowLike;
  windowLike.parent = windowLike;
  return windowLike;
}

function load(windowLike) {
  const context = vm.createContext(windowLike);
  ["vendor/ext-apps.iife.js", "runtime.js", "controllers/editor_controller.js", "boot.js"].forEach((file) => {
    vm.runInContext(
      fs.readFileSync(path.join(ENGINE_JS, file), "utf8"),
      context,
      { filename: file }
    );
  });
  return context;
}

async function flush() {
  for (let i = 0; i < 12; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function fire(listeners, type, target, extra) {
  const event = {
    target,
    prevented: false,
    preventDefault() { event.prevented = true; }
  };
  Object.keys(extra || {}).forEach((key) => {
    event[key] = extra[key];
  });
  (listeners[type] || []).forEach((fn) => fn(event));
  return event;
}

const ACTIONS = { pin: "projects.pin", note: "projects.note", show: "projects.show" };

async function startWidget(options) {
  options = options || {};
  const parts = card();
  const listeners = {};
  const calls = [];
  const modes = [];
  const config = {
    widgetId: "projects.preview",
    actions: options.actions || ACTIONS,
    data: options.data || { id: "proj-1", title: "Beach", revision: 2, pin_label: "Not pinned" }
  };
  if (options.decorate) options.decorate(parts);
  const windowLike = makeWindow(config, parts.root, listeners);
  if (options.afterWindow) options.afterWindow(windowLike, parts);
  const parent = attachMockHost(windowLike, {
    hostContext: options.hostContext || {
      displayMode: "inline",
      availableDisplayModes: ["inline", "fullscreen"]
    },
    onToolCall(params) {
      calls.push(params);
      if (options.onToolCall) return options.onToolCall(params, calls);
      return {
        ok: true,
        pressed: true,
        data: { id: "proj-1", title: "Beach", pin_label: "Pinned", pressed: true }
      };
    },
    onRequestDisplayMode(params) {
      modes.push(params);
      if (options.onRequestDisplayMode) return options.onRequestDisplayMode(params);
      return { mode: params && params.mode };
    }
  });
  const ctx = load(windowLike);
  await flush();
  return { ctx, parts, listeners, calls, modes, parent };
}

function pinState(button) {
  return {
    pressed: button.getAttribute("data-mcp-pressed"),
    aria: button.getAttribute("aria-pressed"),
    disabled: button.disabled
  };
}

test("a call button sends the registered tool and sets pressed from the result", async () => {
  const widget = await startWidget();
  const click = fire(widget.listeners, "click", widget.parts.pin);
  assert.equal(click.prevented, true);
  assert.equal(widget.parts.pin.disabled, true);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.pin");
  assert.equal(widget.calls[0].arguments.id, "proj-1");
  assert.equal(widget.calls[0].arguments.revision, undefined);
  assert.deepEqual(pinState(widget.parts.pin), { pressed: "true", aria: "true", disabled: false });
  assert.equal(widget.parts.label.textContent, "Pinned");
  assert.equal(widget.parts.title.textContent, "Beach");
});

test("pressed is the server boolean, including false and a data object that wins", async () => {
  const stay = await startWidget({
    onToolCall() {
      return { ok: true, pressed: false, data: { id: "proj-1", title: "Beach", pin_label: "Not pinned" } };
    }
  });
  fire(stay.listeners, "click", stay.parts.pin);
  await flush();
  assert.equal(stay.parts.pin.getAttribute("data-mcp-pressed"), "false");
  assert.equal(stay.parts.pin.getAttribute("aria-pressed"), "false");

  const outer = await startWidget({
    onToolCall() {
      return { ok: true, pressed: true, data: { id: "proj-1", title: "Beach", pin_label: "Pinned" } };
    }
  });
  fire(outer.listeners, "click", outer.parts.pin);
  await flush();
  assert.equal(outer.parts.pin.getAttribute("aria-pressed"), "true");

  const inner = await startWidget({
    onToolCall() {
      return { pressed: false, data: { id: "proj-1", pressed: true, title: "Beach", pin_label: "<img src=x onerror=alert(1)>" } };
    }
  });
  fire(inner.listeners, "click", inner.parts.pin);
  await flush();
  assert.equal(inner.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(inner.parts.label.textContent, "<img src=x onerror=alert(1)>");
  assert.equal(inner.parts.label.children.length, 0);
});

test("a pressed-only result updates the button and leaves the card text", async () => {
  const widget = await startWidget({
    onToolCall() { return { pressed: true }; }
  });
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.parts.label.textContent, "Not pinned");
});

test("an error restores the previous pressed state", async () => {
  const widget = await startWidget({
    onToolCall() {
      return { isError: true, content: [{ type: "text", text: "nope" }] };
    }
  });
  widget.parts.pin.setAttribute("data-mcp-pressed", "true");
  widget.parts.pin.setAttribute("aria-pressed", "true");
  fire(widget.listeners, "click", widget.parts.pin);
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.pin.disabled, true);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.deepEqual(pinState(widget.parts.pin), { pressed: "true", aria: "true", disabled: false });
  assert.equal(widget.parts.title.textContent, "Beach");
});

test("the button stays disabled until the call finishes and a second click does not send", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const widget = await startWidget({
    onToolCall() {
      return gate.then(() => ({ ok: true, data: { id: "proj-1", title: "Beach", pin_label: "Pinned", pressed: true } }));
    }
  });
  fire(widget.listeners, "click", widget.parts.pin);
  assert.equal(widget.parts.pin.disabled, true);
  try {
    await flush();
    assert.equal(widget.calls.length, 1);
    const second = fire(widget.listeners, "click", widget.parts.pin);
    assert.equal(second.prevented, true);
    await flush();
    assert.equal(widget.calls.length, 1);
    release();
    await flush();
    assert.equal(widget.calls.length, 1);
    assert.equal(widget.parts.pin.disabled, false);
    assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  } finally {
    release();
  }
});

test("malformed data-mcp-args does not call the tool", async () => {
  const widget = await startWidget();
  for (const raw of ["{", "[]", "null", "\"nope\"", "1"]) {
    widget.parts.pin.setAttribute("data-mcp-args", raw);
    widget.parts.pin.disabled = false;
    fire(widget.listeners, "click", widget.parts.pin);
  }
  widget.parts.pin.setAttribute("data-mcp-args", "{\"__proto__\":{\"admin\":true},\"id\":\"proj-1\"}");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.pin.disabled, false);
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");
});

test("an unregistered tool is rejected and no call is sent", async () => {
  const widget = await startWidget();
  widget.parts.pin.setAttribute("data-mcp-call", "projects.destroy");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.pin.disabled, false);
  await assert.rejects(() => widget.ctx.mcpUI.callTool("projects.destroy", { id: "proj-1" }), (error) => {
    assert.equal(error.message, "Unknown action: projects.destroy");
    return true;
  });
  await assert.rejects(() => widget.ctx.mcpUI.execute("projects.pin", {}), (error) => {
    assert.equal(error.message, "Unknown action alias: projects.pin");
    return true;
  });
  assert.equal(widget.calls.length, 0);
  const byAlias = await widget.ctx.mcpUI.callTool("pin", { id: "proj-1" });
  assert.equal(byAlias.data.pressed, true);
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.pin");
});

test("when a string is both an alias and a tool name, the alias wins", async () => {
  const widget = await startWidget({
    actions: { pin: "projects.pin", other: "pin" }
  });
  await widget.ctx.mcpUI.callTool("pin", {});
  await widget.ctx.mcpUI.callTool("projects.pin", {});
  assert.deepEqual(widget.calls.map((params) => params.name), ["projects.pin", "projects.pin"]);
});

test("opening a form requests fullscreen and submit sends the fields", async () => {
  const widget = await startWidget();
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen"]);
  assert.equal(widget.ctx.mcpUI.displayMode(), "fullscreen");
  assert.equal(widget.parts.form.hidden, false);
  assert.equal(widget.parts.form.getAttribute("hidden"), null);
  widget.parts.note.value = "A line";
  const submit = fire(widget.listeners, "submit", widget.parts.form);
  assert.equal(submit.prevented, true);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.note");
  assert.equal(widget.calls[0].arguments.note, "A line");
  assert.equal(widget.calls[0].arguments.meta.label, "Hello");
  assert.equal(widget.parts.submit.disabled, false);
});

test("a host without fullscreen still opens the form and submit calls the tool", async () => {
  const widget = await startWidget({
    hostContext: { displayMode: "inline", availableDisplayModes: ["inline"] }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  assert.equal(widget.modes.length, 0);
  assert.equal(widget.ctx.mcpUI.displayMode(), "inline");
  assert.equal(widget.parts.form.hidden, false);
  widget.parts.note.value = "Inline note";
  fire(widget.listeners, "submit", widget.parts.form);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.note");
  assert.equal(widget.calls[0].arguments.note, "Inline note");
});

test("close-on-success hides the form and requests inline", async () => {
  const widget = await startWidget({
    decorate(parts) {
      parts.form.setAttribute("data-mcp-close-on-success", "");
      parts.form.setAttribute("data-mcp-result", "local");
    }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  assert.equal(widget.parts.form.hidden, false);
  widget.parts.note.value = "Sent";
  fire(widget.listeners, "submit", widget.parts.form);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.parts.form.hidden, true);
  assert.equal(widget.parts.form.getAttribute("hidden"), "hidden");
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen", "inline"]);
  assert.equal(widget.ctx.mcpUI.displayMode(), "inline");
});

test("close-on-success still hides when reset-on-success is also set", async () => {
  const widget = await startWidget({
    decorate(parts) {
      parts.form.setAttribute("data-mcp-close-on-success", "");
      parts.form.setAttribute("data-mcp-reset-on-success", "");
      parts.form.setAttribute("data-mcp-result", "local");
    }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  widget.parts.note.value = "Sent";
  fire(widget.listeners, "submit", widget.parts.form);
  await flush();
  assert.equal(widget.parts.note.value, "");
  assert.equal(widget.parts.form.hidden, true);
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen", "inline"]);
});

test("close-on-success does not hide or request inline on error", async () => {
  const widget = await startWidget({
    onToolCall() {
      return { isError: true, content: [{ type: "text", text: "nope" }] };
    },
    decorate(parts) {
      parts.form.setAttribute("data-mcp-close-on-success", "");
      parts.form.setAttribute("data-mcp-result", "local");
    }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  widget.parts.note.value = "Keep me";
  fire(widget.listeners, "submit", widget.parts.form);
  await flush();
  assert.equal(widget.parts.note.value, "Keep me");
  assert.equal(widget.parts.form.hidden, false);
  assert.equal(widget.ctx.mcpUI.displayMode(), "fullscreen");
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen"]);
  const alerts = queryAll(widget.parts.root, "[data-mcp-call-error]");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].textContent, "nope");
});

test("a form-close button hides the form with no tool call", async () => {
  const widget = await startWidget({
    decorate(parts) {
      parts.close = el("button", { type: "button", "data-mcp-form-close": "projects.note" });
      parts.form.appendChild(parts.close);
    }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  const click = fire(widget.listeners, "click", widget.parts.close);
  assert.equal(click.prevented, true);
  await flush();
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.form.hidden, true);
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen", "inline"]);
  assert.equal(widget.ctx.mcpUI.displayMode(), "inline");
});

test("close does not request inline when the card is not fullscreen", async () => {
  const widget = await startWidget({
    hostContext: { displayMode: "inline", availableDisplayModes: ["inline"] },
    decorate(parts) {
      parts.form.setAttribute("data-mcp-close-on-success", "");
      parts.form.setAttribute("data-mcp-result", "local");
      parts.close = el("button", { type: "button", "data-mcp-form-close": "projects.note" });
      parts.form.appendChild(parts.close);
    }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  assert.equal(widget.parts.form.hidden, false);
  assert.equal(widget.ctx.mcpUI.displayMode(), "inline");
  fire(widget.listeners, "click", widget.parts.close);
  await flush();
  assert.equal(widget.parts.form.hidden, true);
  assert.equal(widget.modes.length, 0);
  assert.equal(widget.calls.length, 0);
});

test("the host returning to inline hides a fullscreen-opened form", async () => {
  const widget = await startWidget();
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  assert.equal(widget.parts.form.hidden, false);
  widget.parts.note.value = "Halfway";
  widget.parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();
  assert.equal(widget.ctx.mcpUI.displayMode(), "inline");
  assert.equal(widget.parts.form.hidden, true);
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen"]);
});

test("a no-fullscreen host still reveals the form inline and keeps it after a host inline notify", async () => {
  const widget = await startWidget({
    hostContext: { displayMode: "inline", availableDisplayModes: ["inline"] }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  assert.equal(widget.parts.form.hidden, false);
  widget.parts.note.value = "Inline draft";
  widget.parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();
  assert.equal(widget.parts.form.hidden, false);
  assert.equal(widget.parts.note.value, "Inline draft");
  assert.equal(widget.modes.length, 0);
});

test("a skipped form-close control does nothing", async () => {
  const widget = await startWidget({
    decorate(parts) {
      parts.skip = el("div", { "data-mcp-skip": "" });
      parts.close = el("button", { type: "button", "data-mcp-form-close": "projects.note" });
      parts.skip.appendChild(parts.close);
      parts.root.appendChild(parts.skip);
    }
  });
  fire(widget.listeners, "click", widget.parts.opener);
  await flush();
  const click = fire(widget.listeners, "click", widget.parts.close);
  assert.equal(click.prevented, false);
  await flush();
  assert.equal(widget.parts.form.hidden, false);
  assert.equal(widget.calls.length, 0);
  assert.deepEqual(widget.modes.map((params) => params.mode), ["fullscreen"]);
});

test("clicking submit sends the fields when the frame blocks form submission", async () => {
  const widget = await startWidget();
  const label = el("span", { text: "Send note" });
  widget.parts.submit.appendChild(label);
  widget.parts.note.value = "From the click";
  const click = fire(widget.listeners, "click", label);
  assert.equal(click.prevented, true);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.note");
  assert.equal(widget.calls[0].arguments.note, "From the click");
  assert.equal(widget.parts.submit.disabled, false);
});

test("Enter in a form field sends the fields", async () => {
  const widget = await startWidget();
  widget.parts.note.value = "From the key";
  const key = fire(widget.listeners, "keydown", widget.parts.note, { key: "Enter" });
  assert.equal(key.prevented, true);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].arguments.note, "From the key");
});

test("a second submit click while the call is in flight does not send twice", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const widget = await startWidget({
    onToolCall() {
      return gate.then(() => ({ ok: true, data: { title: "Beach", note: "A line" } }));
    }
  });
  widget.parts.note.value = "A line";
  fire(widget.listeners, "click", widget.parts.submit);
  assert.equal(widget.parts.submit.disabled, true);
  try {
    await flush();
    assert.equal(widget.calls.length, 1);
    fire(widget.listeners, "click", widget.parts.submit);
    await flush();
    assert.equal(widget.calls.length, 1);
    release();
    await flush();
    assert.equal(widget.calls.length, 1);
  } finally {
    release();
  }
});

test("a second form submit while the call is in flight does not send twice", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const widget = await startWidget({
    onToolCall() {
      return gate.then(() => ({ ok: true, data: { title: "Beach", note: "A line" } }));
    }
  });
  widget.parts.note.value = "A line";
  fire(widget.listeners, "submit", widget.parts.form);
  assert.equal(widget.parts.submit.disabled, true);
  try {
    await flush();
    assert.equal(widget.calls.length, 1);
    fire(widget.listeners, "submit", widget.parts.form);
    await flush();
    assert.equal(widget.calls.length, 1);
    release();
    await flush();
    assert.equal(widget.calls.length, 1);
    assert.equal(widget.parts.submit.disabled, false);
  } finally {
    release();
  }
});

test("runtime args read the current record and leave other strings alone", async () => {
  const widget = await startWidget({
    data: {
      id: "render-time",
      title: "Beach",
      revision: 0,
      active: false,
      note: null,
      blob: "<b>no</b>",
      meta: { label: "<b>x</b>", n: 2 }
    },
    onToolCall() { return { pressed: true }; }
  });
  widget.parts.pin.setAttribute("data-mcp-args", JSON.stringify({
    parent_id: "$record.id",
    count: "$record.revision",
    on: "$record.active",
    note: "$record.note",
    html: "$record.blob",
    meta: "$record.meta",
    literal: "id=$record.id",
    bare: "$record",
    spaced: " $record.id",
    nested: { parent_id: "$record.id" },
    ids: ["$record.id", "plain"]
  }));
  widget.ctx.mcpUI.applyData({
    id: "after-render",
    title: "Beach",
    revision: 0,
    active: false,
    note: null,
    blob: "<b>no</b>",
    meta: { label: "<b>x</b>", n: 2 }
  });
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 1);
  const args = widget.calls[0].arguments;
  assert.equal(args.parent_id, "after-render");
  assert.equal(args.count, 0);
  assert.equal(args.on, false);
  assert.equal(args.note, null);
  assert.equal(args.html, "<b>no</b>");
  assert.equal(JSON.stringify(args.meta), JSON.stringify({ label: "<b>x</b>", n: 2 }));
  assert.equal(args.literal, "id=$record.id");
  assert.equal(args.bare, "$record");
  assert.equal(args.spaced, " $record.id");
  assert.equal(args.nested.parent_id, "after-render");
  assert.equal(JSON.stringify(args.ids), JSON.stringify(["after-render", "plain"]));
  args.meta.label = "changed";
  assert.equal(widget.ctx.mcpUI.data().meta.label, "<b>x</b>");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.parts.title.children.length, 0);
  assert.equal(widget.parts.pin.getAttribute("data-mcp-args").includes("$record.id"), true);
});

test("a missing runtime path does not call and shows the error", async () => {
  const widget = await startWidget();
  const status = el("p", { "data-mcp-status": "", hidden: "hidden" });
  widget.parts.root.appendChild(status);
  for (const raw of [
    JSON.stringify({ parent_id: "$record.missing" }),
    JSON.stringify({ choice_id: "$item.id" }),
    JSON.stringify({ parent_id: "$record.constructor" })
  ]) {
    widget.parts.pin.setAttribute("data-mcp-args", raw);
    widget.parts.pin.disabled = false;
    fire(widget.listeners, "click", widget.parts.pin);
  }
  await flush();
  assert.equal(widget.calls.length, 0);
  assert.equal(status.textContent, "That field is missing.");
  assert.equal(status.getAttribute("data-kind"), "error");
  assert.equal(status.getAttribute("hidden"), null);
  assert.equal(widget.parts.pin.disabled, false);
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.ctx.mcpUI.data().id, "proj-1");
});

test("a local result updates pressed and does not replace the record", async () => {
  const widget = await startWidget({
    onToolCall() {
      return { ok: true, pressed: true, data: { title: "Gone", pin_label: "Nope", pressed: true } };
    }
  });
  widget.parts.pin.setAttribute("data-mcp-result", "local");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.pin.getAttribute("aria-pressed"), "true");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.parts.label.textContent, "Not pinned");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
});

test("a named result region rebinds that region only", async () => {
  const widget = await startWidget({
    onToolCall() {
      return { ok: true, data: { title: "Gone", stamp_label: "Stamped <img>", stamped: true } };
    }
  });
  const region = el("p", { "data-mcp-region": "stamp" });
  const label = el("span", { "data-mcp-text": "stamp_label", text: "Not stamped yet" });
  region.appendChild(label);
  widget.parts.root.appendChild(region);
  widget.parts.pin.setAttribute("data-mcp-result", "stamp");
  widget.parts.pin.setAttribute("data-mcp-pressed-path", "stamped");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(label.textContent, "Stamped <img>");
  assert.equal(label.children.length, 0);
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
  assert.equal(widget.parts.pin.getAttribute("aria-pressed"), "true");

  widget.ctx.mcpUI.applyData({ id: "proj-1", title: "Still Beach", pin_label: "Not pinned" });
  assert.equal(widget.parts.title.textContent, "Still Beach");
  assert.equal(label.textContent, "Stamped <img>");
});

test("pressed path accepts only a boolean", async () => {
  let payload = { selected: true, title: "Gone", pressed: false };
  const widget = await startWidget({
    onToolCall() { return payload; }
  });
  widget.parts.pin.setAttribute("data-mcp-result", "local");
  widget.parts.pin.setAttribute("data-mcp-pressed-path", "selected");
  widget.parts.pin.setAttribute("data-mcp-args", "{}");

  async function click() {
    widget.parts.pin.disabled = false;
    fire(widget.listeners, "click", widget.parts.pin);
    await flush();
  }

  await click();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.title.textContent, "Beach");

  payload = { data: { selected: false, title: "Gone" }, selected: true };
  await click();
  assert.equal(widget.parts.pin.getAttribute("aria-pressed"), "false");

  payload = { selected: "true", pressed: true };
  await click();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");

  payload = { selected: 1, pressed: true };
  await click();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");

  payload = { selected: 0 };
  await click();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");

  payload = { pressed: true, title: "Gone" };
  await click();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");

  payload = { data: { selected: "yes" }, selected: true };
  await click();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
});

test("a local call error restores pressed and leaves the record", async () => {
  const widget = await startWidget({
    onToolCall() {
      return { isError: true, content: [{ type: "text", text: "nope" }] };
    }
  });
  const status = el("p", { "data-mcp-status": "" });
  widget.parts.root.appendChild(status);
  widget.parts.pin.setAttribute("data-mcp-result", "local");
  widget.parts.pin.setAttribute("data-mcp-pressed", "true");
  widget.parts.pin.setAttribute("aria-pressed", "true");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.deepEqual(pinState(widget.parts.pin), { pressed: "true", aria: "true", disabled: false });
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
  assert.equal(status.textContent, "nope");
  assert.equal(status.getAttribute("data-kind"), "error");
  assert.equal(status.children.length, 0);
});

test("a load paints its element without replacing the record and retries until the field exists", async () => {
  const widget = await startWidget({
    data: { title: "Beach" },
    actions: Object.assign({ choices: "projects.choices" }, ACTIONS),
    decorate(parts) {
      parts.status = el("p", { "data-mcp-status": "", hidden: "hidden" });
      parts.load = el("div", {
        "data-mcp-load": "projects.choices",
        "data-mcp-args": JSON.stringify({ parent_id: "$record.id" })
      });
      parts.loadLabel = el("span", { "data-mcp-text": "pin_label", text: "Before" });
      parts.load.appendChild(parts.loadLabel);
      parts.root.appendChild(parts.status);
      parts.root.appendChild(parts.load);
    },
    onToolCall(params) {
      assert.notEqual(params.name, "projects.destroy");
      return { ok: true, data: { title: "Gone", pin_label: "From load" } };
    }
  });
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.status.textContent, "That field is missing.");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.parts.loadLabel.textContent, "Before");

  widget.ctx.mcpUI.applyData({ id: "late-id", title: "Beach", pin_label: "Not pinned" });
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.choices");
  assert.equal(widget.calls[0].arguments.parent_id, "late-id");
  assert.equal(widget.parts.loadLabel.textContent, "From load");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
  assert.equal(widget.parts.status.textContent, "");
  assert.equal(widget.parts.status.getAttribute("data-kind"), null);

  widget.ctx.mcpUI.applyData({ id: "again", title: "Still Beach", pin_label: "Not pinned" });
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.parts.title.textContent, "Still Beach");
  assert.equal(widget.parts.loadLabel.textContent, "From load");
});

test("an unregistered load or call is rejected and applyRecord false does not bypass the actions map", async () => {
  const widget = await startWidget({
    decorate(parts) {
      parts.status = el("p", { "data-mcp-status": "" });
      parts.load = el("div", {
        "data-mcp-load": "projects.destroy",
        "data-mcp-args": JSON.stringify({ parent_id: "$record.id" })
      });
      parts.root.appendChild(parts.status);
      parts.root.appendChild(parts.load);
    }
  });
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.status.textContent, "Unknown action: projects.destroy");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");

  widget.parts.pin.setAttribute("data-mcp-call", "projects.secret");
  widget.parts.pin.setAttribute("data-mcp-result", "local");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.pin.disabled, false);
  assert.equal(widget.parts.status.textContent, "Unknown action: projects.secret");
  await assert.rejects(
    () => widget.ctx.mcpUI.callTool("projects.secret", { id: "proj-1" }, { applyRecord: false }),
    (error) => {
      assert.equal(error.message, "Unknown action: projects.secret");
      return true;
    }
  );
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.ctx.mcpUI.data().id, "proj-1");
});

function controlPressed(node) {
  return !!(node && node.getAttribute && (
    node.getAttribute("data-mcp-pressed") === "true" || node.getAttribute("aria-pressed") === "true"
  ));
}

function slotShown(slot) {
  const which = slot.getAttribute("data-mcp-pressed-show");
  const parent = slot.parentNode;
  const grand = parent && parent.parentNode;
  let host = null;
  if (controlPressed(parent)) host = parent;
  else if (parent && parent.getAttribute("data-mcp-call") == null && controlPressed(grand)) host = grand;
  if (which === "on") return !!host;
  if (which === "off") return !host;
  return true;
}

function pressedSlots(button) {
  const wrap = el("span");
  const off = el("span", { "data-mcp-pressed-show": "off", text: "off" });
  const on = el("span", { "data-mcp-pressed-show": "on", text: "on" });
  wrap.appendChild(off);
  wrap.appendChild(on);
  button.appendChild(wrap);
  return { off, on };
}

test("pressed slots stay in the tree and the class follows pressed, unpressed, and rollback", async () => {
  const css = fs.readFileSync(
    path.join(__dirname, "../../app/assets/stylesheets/recording_studio_mcp_ui/widget.css"),
    "utf8"
  );
  assert.match(css, /\[data-mcp-pressed="true"\] > \[data-mcp-pressed-show="on"\]/);
  assert.match(css, /\[aria-pressed="true"\] > :not\(\[data-mcp-call\]\) > \[data-mcp-pressed-show="off"\]/);
  assert.match(css, /\.fp-button\[data-mcp-pressed="true"\]/);
  assert.match(css, /\.fp-button\[aria-pressed="true"\]/);

  let outcome = "on";
  const widget = await startWidget({
    onToolCall() {
      if (outcome === "error") return { isError: true, content: [{ type: "text", text: "nope" }] };
      return { ok: true, pressed: outcome === "on" };
    },
    decorate(parts) {
      parts.pin.setAttribute("data-mcp-pressed-class", "is-on 1bad a:b");
      parts.slots = pressedSlots(parts.pin);
      parts.ready = el("button", {
        type: "button",
        "data-mcp-pressed": "true",
        "aria-pressed": "true",
        "data-mcp-pressed-class": "is-on"
      });
      parts.root.appendChild(parts.ready);
    }
  });

  assert.equal(widget.parts.ready.classList.contains("is-on"), true);
  assert.equal(widget.parts.pin.classList.contains("is-on"), false);
  assert.equal(widget.parts.pin.classList.contains("1bad"), false);
  assert.equal(widget.parts.pin.classList.contains("a:b"), false);
  assert.equal(slotShown(widget.parts.slots.off), true);
  assert.equal(slotShown(widget.parts.slots.on), false);
  assert.equal(widget.parts.slots.on.getAttribute("data-mcp-pressed-show"), "on");
  assert.equal(widget.parts.slots.on.style.display || "", "");

  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.pin.classList.contains("is-on"), true);
  assert.equal(slotShown(widget.parts.slots.on), true);
  assert.equal(slotShown(widget.parts.slots.off), false);

  outcome = "off";
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.parts.pin.getAttribute("aria-pressed"), "false");
  assert.equal(widget.parts.pin.classList.contains("is-on"), false);
  assert.equal(slotShown(widget.parts.slots.off), true);
  assert.equal(slotShown(widget.parts.slots.on), false);

  outcome = "on";
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  outcome = "error";
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.pin.getAttribute("aria-pressed"), "true");
  assert.equal(widget.parts.pin.classList.contains("is-on"), true);
  assert.equal(slotShown(widget.parts.slots.on), true);
  assert.equal(widget.parts.slots.off.style.display || "", "");
});

test("a pressed control calls the pressed tool and rolls back that choice", async () => {
  const widget = await startWidget({
    actions: { pin: "projects.pin", unpin: "projects.unpin", note: "projects.note", show: "projects.show" },
    onToolCall() {
      return { ok: true, pressed: true };
    },
    decorate(parts) {
      parts.pin.setAttribute("data-mcp-call", "pin");
      parts.pin.setAttribute("data-mcp-call-pressed", "unpin");
      parts.pin.setAttribute("data-mcp-args", JSON.stringify({ id: "plain" }));
      parts.pin.setAttribute("data-mcp-args-pressed", JSON.stringify({ id: "pressed" }));
    }
  });

  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls[0].name, "projects.pin");
  assert.equal(widget.calls[0].arguments.id, "plain");
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");

  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls[1].name, "projects.unpin");
  assert.equal(widget.calls[1].arguments.id, "pressed");

  widget.parts.pin.removeAttribute("data-mcp-args-pressed");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls[2].name, "projects.unpin");
  assert.equal(widget.calls[2].arguments.id, "plain");

  widget.parts.pin.setAttribute("data-mcp-call-pressed", "projects.secret");
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 3);
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "true");
  assert.equal(widget.parts.pin.getAttribute("aria-pressed"), "true");
  assert.equal(widget.parts.pin.disabled, false);
});

test("a form resolves record refs, keeps the record, and refreshes a matching load", async () => {
  let fail = false;
  const widget = await startWidget({
    actions: Object.assign({ groups: "projects.groups", group: "projects.group" }, ACTIONS),
    onToolCall(params) {
      if (params.name === "projects.groups") {
        return { ok: true, data: { title: "Gone", items: [{ id: "north", name: "North" }] } };
      }
      if (fail) return { isError: true, content: [{ type: "text", text: "nope" }] };
      return { ok: true, data: { title: "Gone", name: params.arguments.name, stamp_label: "Stamped" } };
    },
    decorate(parts) {
      parts.status = el("p", { "data-mcp-status": "" });
      parts.load = el("ul", {
        "data-mcp-load": "projects.groups",
        "data-mcp-region": "groups",
        "data-mcp-args": JSON.stringify({ parent_id: "$record.id" })
      });
      parts.groupForm = el("form", {
        "data-mcp-form": "projects.group",
        "data-mcp-result": "local",
        "data-mcp-refresh": "groups"
      });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "East" });
      parts.groupParent = el("input", {
        type: "hidden",
        name: "parent_id",
        "data-mcp-field": "",
        value: "$record.id"
      });
      parts.groupLiteral = el("input", {
        type: "hidden",
        name: "label",
        "data-mcp-field": "",
        value: "id=$record.id"
      });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupParent);
      parts.groupForm.appendChild(parts.groupLiteral);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.spot = el("p", { "data-mcp-region": "stamp" });
      parts.spotLabel = el("span", { "data-mcp-text": "stamp_label", text: "Not stamped yet" });
      parts.spot.appendChild(parts.spotLabel);
      parts.root.appendChild(parts.status);
      parts.root.appendChild(parts.load);
      parts.root.appendChild(parts.groupForm);
      parts.root.appendChild(parts.spot);
    }
  });
  await flush();
  const loads = () => widget.calls.filter((call) => call.name === "projects.groups");
  const groups = () => widget.calls.filter((call) => call.name === "projects.group");
  assert.equal(loads().length, 1);
  assert.equal(loads()[0].arguments.parent_id, "proj-1");
  assert.equal(widget.parts.title.textContent, "Beach");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");

  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(groups().length, 1);
  assert.equal(groups()[0].arguments.parent_id, "proj-1");
  assert.equal(groups()[0].arguments.name, "East");
  assert.equal(groups()[0].arguments.label, "id=$record.id");
  assert.equal(loads().length, 2);
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
  assert.equal(widget.parts.title.textContent, "Beach");

  widget.parts.groupParent.value = "$record.missing";
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(groups().length, 2);
  assert.equal(groups()[1].arguments.parent_id, undefined);
  assert.equal(groups()[1].arguments.name, "East");
  assert.equal(loads().length, 3);
  assert.equal(widget.parts.groupSubmit.disabled, false);

  widget.parts.groupParent.value = "$record.id";
  widget.parts.groupForm.setAttribute("data-mcp-refresh", "groups!");
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(groups().length, 2);
  assert.equal(widget.parts.status.textContent, "That result target is not valid.");

  widget.parts.groupForm.setAttribute("data-mcp-refresh", "groups");
  fail = true;
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(groups().length, 3);
  assert.equal(loads().length, 3);
  assert.equal(widget.parts.status.textContent, "nope");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");

  fail = false;
  widget.parts.groupForm.setAttribute("data-mcp-result", "stamp");
  widget.parts.groupForm.removeAttribute("data-mcp-refresh");
  widget.ctx.mcpUI.applyData({ id: "proj-1", title: "Beach", pin_label: "Not pinned" });
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(groups().length, 4);
  assert.equal(loads().length, 3);
  assert.equal(widget.parts.spotLabel.textContent, "Stamped");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
  assert.equal(widget.parts.title.textContent, "Beach");
});

test("a form omits an unresolved hidden placeholder and still calls", async () => {
  const widget = await startWidget({
    data: { id: "proj-1", title: "Beach" },
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() { return { ok: true, data: { id: "proj-1", title: "Beach" } }; },
    decorate(parts) {
      parts.groupForm = el("form", { "data-mcp-form": "projects.group", "data-mcp-result": "local" });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "East" });
      parts.groupParent = el("input", {
        type: "hidden",
        name: "parent_id",
        "data-mcp-field": "",
        value: "$record.root_id"
      });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupParent);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.root.appendChild(parts.groupForm);
    }
  });
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].name, "projects.group");
  assert.equal(widget.calls[0].arguments.name, "East");
  assert.equal(widget.calls[0].arguments.parent_id, undefined);
});

test("a form still sends a resolved placeholder", async () => {
  const widget = await startWidget({
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() { return { ok: true, data: { id: "proj-1", title: "Beach" } }; },
    decorate(parts) {
      parts.groupForm = el("form", { "data-mcp-form": "projects.group", "data-mcp-result": "local" });
      parts.groupParent = el("input", {
        type: "hidden",
        name: "parent_id",
        "data-mcp-field": "",
        value: "$record.id"
      });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupParent);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.root.appendChild(parts.groupForm);
    }
  });
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.calls[0].arguments.parent_id, "proj-1");
});

test("data-mcp-args with a missing path still refuses and does not send null", async () => {
  const widget = await startWidget();
  widget.parts.pin.setAttribute("data-mcp-args", JSON.stringify({ parent_id: "$record.root_id" }));
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  assert.equal(widget.calls.length, 0);
  assert.equal(widget.parts.pin.getAttribute("data-mcp-pressed"), "false");
});

test("reset-on-success clears fields and closes details", async () => {
  const widget = await startWidget({
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() { return { ok: true, data: { ok: true } }; },
    decorate(parts) {
      parts.details = el("details");
      parts.details.open = true;
      parts.groupForm = el("form", {
        "data-mcp-form": "projects.group",
        "data-mcp-result": "local",
        "data-mcp-reset-on-success": ""
      });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "" });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.details.appendChild(parts.groupForm);
      parts.root.appendChild(parts.details);
    }
  });
  widget.parts.groupName.value = "East";
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.parts.groupName.value, "");
  assert.equal(widget.parts.details.open, false);
});

test("reset-on-success does not reset on error", async () => {
  const widget = await startWidget({
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() {
      return { isError: true, content: [{ type: "text", text: "nope" }] };
    },
    decorate(parts) {
      parts.details = el("details");
      parts.details.open = true;
      parts.groupForm = el("form", {
        "data-mcp-form": "projects.group",
        "data-mcp-result": "local",
        "data-mcp-reset-on-success": ""
      });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "" });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.details.appendChild(parts.groupForm);
      parts.root.appendChild(parts.details);
    }
  });
  widget.parts.groupName.value = "East";
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(widget.parts.groupName.value, "East");
  assert.equal(widget.parts.details.open, true);
  const alerts = queryAll(widget.parts.root, "[data-mcp-call-error]");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].textContent, "nope");
});

test("a successful form submit dispatches mcp-ui:form-success once, bubbling", async () => {
  const payload = { ok: true, data: { sent: true } };
  const widget = await startWidget({
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() { return payload; },
    decorate(parts) {
      parts.groupForm = el("form", { "data-mcp-form": "projects.group", "data-mcp-result": "local" });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "East" });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.root.appendChild(parts.groupForm);
    }
  });
  const success = [];
  const error = [];
  const bubbled = [];
  widget.parts.groupForm.addEventListener("mcp-ui:form-success", (event) => success.push(event));
  widget.parts.groupForm.addEventListener("mcp-ui:form-error", (event) => error.push(event));
  widget.parts.root.addEventListener("mcp-ui:form-success", (event) => bubbled.push(event));
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(success.length, 1);
  assert.equal(success[0].bubbles, true);
  assert.equal(success[0].target, widget.parts.groupForm);
  assert.equal(success[0].detail.tool, "projects.group");
  assert.deepEqual(JSON.parse(JSON.stringify(success[0].detail.result)), payload);
  assert.equal(error.length, 0);
  assert.equal(bubbled.length, 1);
  assert.equal(bubbled[0], success[0]);
});

test("a failed form call dispatches mcp-ui:form-error with tool and error", async () => {
  const widget = await startWidget({
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() {
      return { isError: true, content: [{ type: "text", text: "nope" }] };
    },
    decorate(parts) {
      parts.groupForm = el("form", { "data-mcp-form": "projects.group", "data-mcp-result": "local" });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "East" });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.root.appendChild(parts.groupForm);
    }
  });
  const success = [];
  const error = [];
  widget.parts.groupForm.addEventListener("mcp-ui:form-success", (event) => success.push(event));
  widget.parts.groupForm.addEventListener("mcp-ui:form-error", (event) => error.push(event));
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(error.length, 1);
  assert.equal(error[0].bubbles, true);
  assert.equal(error[0].target, widget.parts.groupForm);
  assert.equal(error[0].detail.tool, "projects.group");
  assert.equal(error[0].detail.error && error[0].detail.error.message, "nope");
  assert.equal(success.length, 0);
});

test("a successful form without reset-on-success keeps fields", async () => {
  const widget = await startWidget({
    actions: Object.assign({ group: "projects.group" }, ACTIONS),
    onToolCall() { return { ok: true, data: { ok: true } }; },
    decorate(parts) {
      parts.details = el("details");
      parts.details.open = true;
      parts.groupForm = el("form", { "data-mcp-form": "projects.group", "data-mcp-result": "local" });
      parts.groupName = el("input", { type: "text", name: "name", "data-mcp-field": "", value: "" });
      parts.groupSubmit = el("button", { type: "submit" });
      parts.groupForm.appendChild(parts.groupName);
      parts.groupForm.appendChild(parts.groupSubmit);
      parts.details.appendChild(parts.groupForm);
      parts.root.appendChild(parts.details);
    }
  });
  widget.parts.groupName.value = "East";
  fire(widget.listeners, "submit", widget.parts.groupForm);
  await flush();
  assert.equal(widget.calls.length, 1);
  assert.equal(widget.parts.groupName.value, "East");
  assert.equal(widget.parts.details.open, true);
});

test("an error with no status element is visible and escaped", async () => {
  const widget = await startWidget({
    onToolCall() {
      return { isError: true, content: [{ type: "text", text: "<img src=x onerror=alert(1)>" }] };
    }
  });
  fire(widget.listeners, "click", widget.parts.pin);
  await flush();
  const alerts = queryAll(widget.parts.root, "[data-mcp-call-error]");
  assert.equal(alerts.length, 1);
  const node = alerts[0];
  assert.equal(node.getAttribute("role"), "alert");
  assert.equal(node.classList.contains("mcp-ui-error"), true);
  assert.equal(node.textContent, "<img src=x onerror=alert(1)>");
  assert.equal(node.children.length, 0);
  assert.equal(node.getAttribute("hidden"), null);
});

test("boot signals ready once after window.mcpUI exists", async () => {
  const widget = await startWidget();
  assert.equal(typeof widget.ctx.mcpUI.callTool, "function");
  assert.equal(widget.ctx.document.documentElement.getAttribute("data-mcp-ui-ready"), "");
  const ready = (widget.listeners.dispatched || []).filter((event) => event && event.type === "mcp-ui:ready");
  assert.equal(ready.length, 1);
  await widget.ctx.mcpUI.applyData({ id: "proj-1", title: "Later" });
  await flush();
  assert.equal((widget.listeners.dispatched || []).filter((event) => event && event.type === "mcp-ui:ready").length, 1);
});

test("data() is the open record and follows the 0.13.1 replace rule", async () => {
  const widget = await startWidget({
    actions: { pin: "projects.pin", lists: "projects.lists", save: "projects.update" },
    onToolCall(params) {
      if (params.name === "projects.lists") return { lists: [{ id: "starred" }] };
      if (params.name === "projects.update") return { id: "proj-1", title: "Saved" };
      return { ok: true, pressed: true, data: { id: "proj-1", title: "Beach", pin_label: "Pinned", pressed: true } };
    }
  });
  const record = widget.ctx.mcpUI.data();
  assert.equal(record.id, "proj-1");
  assert.equal(record.title, "Beach");
  await widget.ctx.mcpUI.callTool("lists", { id: "proj-1" }, { applyRecord: false });
  assert.equal(widget.ctx.mcpUI.data().id, "proj-1");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
  await widget.ctx.mcpUI.callTool("save", { id: "proj-1", title: "Saved" });
  assert.equal(widget.ctx.mcpUI.data().id, "proj-1");
  assert.equal(widget.ctx.mcpUI.data().title, "Saved");
});

test("a controller callTool resolves structuredContent and rejects an unregistered alias", async () => {
  const widget = await startWidget();
  const payload = await widget.ctx.mcpUI.callTool("pin", { id: "proj-1" }, { applyRecord: false });
  assert.equal(payload.ok, true);
  assert.equal(payload.data.pressed, true);
  await assert.rejects(
    () => widget.ctx.mcpUI.callTool("projects.destroy", { id: "proj-1" }),
    (error) => {
      assert.equal(error.name, "Error");
      assert.equal(error.message, "Unknown action: projects.destroy");
      return true;
    }
  );
  assert.equal(widget.calls.some((params) => params.name === "projects.destroy"), false);
});

test("callTool rejects isError and transport failures as Error with showCallError text", async () => {
  const failed = await startWidget({
    onToolCall() {
      return {
        isError: true,
        content: [{ type: "text", text: "List is full" }],
        structuredContent: { error: "List is full", token: "secret-xyz", errors: { id: "proj-1" } }
      };
    }
  });
  await assert.rejects(
    () => failed.ctx.mcpUI.callTool("pin", { id: "proj-1" }, { applyRecord: false }),
    (error) => {
      assert.equal(error.name, "Error");
      assert.equal(error.message, "List is full");
      assert.equal(String(error.message).indexOf("secret-xyz"), -1);
      assert.equal(String(error.stack || "").indexOf("secret-xyz"), -1);
      return true;
    }
  );
  fire(failed.listeners, "click", failed.parts.pin);
  await flush();
  assert.equal(failed.parts.status ? failed.parts.status.textContent : queryAll(failed.parts.root, "[data-mcp-call-error]")[0].textContent, "List is full");

  const windowLike = makeWindow({
    widgetId: "projects.preview",
    actions: { pin: "projects.pin" },
    data: { id: "proj-1", title: "Beach" }
  }, card().root, {});
  const ctx = load(windowLike);
  await flush();
  await assert.rejects(() => ctx.mcpUI.callTool("pin", {}), (error) => {
    assert.equal(error.name, "Error");
    assert.equal(error.message, "No action transport");
    return true;
  });
});

test("data-mcp-skip blocks bind, click, and submit inside it, including a body-level menu", async () => {
  const widget = await startWidget({
    decorate(parts) {
      parts.skip = el("div", { "data-mcp-skip": "" });
      parts.skipTitle = el("span", { "data-mcp-text": "title", text: "Keep skip" });
      parts.skipPin = el("button", {
        type: "button",
        "data-mcp-call": "projects.pin",
        "data-mcp-args": JSON.stringify({ id: "proj-1" })
      });
      parts.skipForm = el("form", { "data-mcp-form": "projects.note" });
      parts.skipField = el("input", { type: "text", name: "note", "data-mcp-field": "", value: "inside" });
      parts.skipSubmit = el("button", { type: "submit" });
      parts.skipForm.appendChild(parts.skipField);
      parts.skipForm.appendChild(parts.skipSubmit);
      parts.skip.appendChild(parts.skipTitle);
      parts.skip.appendChild(parts.skipPin);
      parts.skip.appendChild(parts.skipForm);
      parts.root.appendChild(parts.skip);
      parts.outside = el("span", { "data-mcp-text": "title", text: "old" });
      parts.root.appendChild(parts.outside);
    }
  });
  assert.equal(widget.parts.skipTitle.textContent, "Keep skip");
  assert.equal(widget.parts.outside.textContent, "Beach");
  const skipClick = fire(widget.listeners, "click", widget.parts.skipPin);
  assert.equal(skipClick.prevented, false);
  const skipSubmit = fire(widget.listeners, "submit", widget.parts.skipForm);
  assert.equal(skipSubmit.prevented, false);
  await flush();
  assert.equal(widget.calls.length, 0);

  const menu = el("div", { "data-mcp-skip": "" });
  const menuPin = el("button", {
    type: "button",
    "data-mcp-call": "projects.pin",
    "data-mcp-args": JSON.stringify({ id: "proj-1" })
  });
  menu.appendChild(menuPin);
  widget.ctx.document.body.appendChild(menu);
  const moved = fire(widget.listeners, "click", menuPin);
  assert.equal(moved.prevented, false);
  const detached = el("div", { "data-mcp-skip": "" });
  const detachedPin = el("button", {
    type: "button",
    "data-mcp-call": "projects.pin",
    "data-mcp-args": JSON.stringify({ id: "proj-1" })
  });
  detached.appendChild(detachedPin);
  widget.ctx.document.body.appendChild(detached);
  const bodyClick = fire(widget.listeners, "click", detachedPin);
  assert.equal(bodyClick.prevented, false);
  await flush();
  assert.equal(widget.calls.length, 0);

  const outsideClick = fire(widget.listeners, "click", widget.parts.pin);
  assert.equal(outsideClick.prevented, true);
  await flush();
  assert.equal(widget.calls.length, 1);
});
