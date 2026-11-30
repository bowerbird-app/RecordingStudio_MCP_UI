const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ENGINE_JS = path.join(__dirname, "../../app/javascript/recording_studio_mcp_ui");

function createFragment() {
  return createNode(11, "#fragment");
}

function createNode(nodeType, tagName) {
  const node = {
    nodeType,
    tagName,
    attrs: {},
    children: [],
    parentNode: null,
    _text: "",
    get textContent() {
      if (node.children.length) {
        return node.children.map((child) => child.textContent).join("");
      }
      return node._text;
    },
    set textContent(value) {
      node.children = [];
      node._text = value == null ? "" : String(value);
    },
    get innerHTML() {
      return node._innerHTML;
    },
    set innerHTML(value) {
      node._innerHTML = value;
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(node.attrs, name) ? node.attrs[name] : null;
    },
    setAttribute(name, value) {
      node.attrs[name] = String(value);
      if (name === "src") node.src = String(value);
    },
    removeAttribute(name) {
      delete node.attrs[name];
      if (name === "src") node.src = "";
    },
    matches(selector) {
      return matchesSelector(node, selector);
    },
    closest(selector) {
      let current = node;
      while (current && current.nodeType === 1) {
        if (matchesSelector(current, selector)) return current;
        current = current.parentNode;
      }
      return null;
    },
    querySelectorAll(selector) {
      const found = [];
      walkChildren(node, (child) => {
        if (child.nodeType === 1 && matchesSelector(child, selector)) found.push(child);
      });
      return found;
    },
    cloneNode(deep) {
      const copy = createNode(node.nodeType, node.tagName);
      copy.attrs = Object.assign({}, node.attrs);
      copy._text = node._text;
      copy.src = node.src;
      if (node.content) copy.content = node.content.cloneNode(true);
      if (deep) {
        node.children.forEach((child) => copy.appendChild(child.cloneNode(true)));
      }
      return copy;
    },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = node;
      node.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = node;
      const index = ref ? node.children.indexOf(ref) : -1;
      if (index === -1) node.children.push(child);
      else node.children.splice(index, 0, child);
      return child;
    },
    removeChild(child) {
      const index = node.children.indexOf(child);
      if (index !== -1) node.children.splice(index, 1);
      child.parentNode = null;
      return child;
    },
    get firstChild() {
      return node.children[0] || null;
    },
    get nextSibling() {
      if (!node.parentNode) return null;
      const index = node.parentNode.children.indexOf(node);
      return index === -1 ? null : node.parentNode.children[index + 1] || null;
    }
  };
  if (tagName === "TEMPLATE") node.content = createFragment();
  return node;
}

function matchesSelector(node, selector) {
  const match = /^\[([a-z0-9-]+)\]$/i.exec(selector);
  if (!match) return false;
  return node.getAttribute(match[1]) != null;
}

function walkChildren(node, visit) {
  node.children.forEach((child) => {
    visit(child);
    walkChildren(child, visit);
  });
}

function createElement(tag) {
  return createNode(1, String(tag).toUpperCase());
}

function bindingWindow(config, extraNodes) {
  extraNodes = extraNodes || [];
  const documentElement = createElement("html");
  const body = createElement("body");
  const root = createElement("div");
  root.setAttribute("id", "mcp-ui-root");
  extraNodes.forEach((node) => root.appendChild(node));
  body.appendChild(root);
  documentElement.appendChild(body);

  const windowLike = {
    URL,
    Promise,
    console,
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
    document: {
      readyState: "complete",
      documentElement,
      body,
      createElement,
      getElementById(id) {
        if (id === "mcp-ui-config") return { textContent: JSON.stringify(config) };
        if (id === "mcp-ui-root") return root;
        return null;
      },
      querySelectorAll(selector) {
        const found = [];
        walkChildren(documentElement, (child) => {
          if (child.nodeType === 1 && matchesSelector(child, selector)) found.push(child);
        });
        return found;
      },
      addEventListener() {},
      dispatchEvent() { return true; }
    }
  };
  windowLike.window = windowLike;
  windowLike.self = windowLike;
  windowLike.parent = windowLike;
  windowLike.addEventListener = function () {};
  windowLike.removeEventListener = function () {};
  return windowLike;
}

function loadEngine(windowLike) {
  const context = vm.createContext(windowLike);
  ["runtime.js", "boot.js"].forEach((file) => {
    vm.runInContext(
      fs.readFileSync(path.join(ENGINE_JS, file), "utf8"),
      context,
      { filename: file }
    );
  });
  return context;
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0))
    .then(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

function img(field, src, altField, alt) {
  const node = createElement("img");
  node.setAttribute("data-mcp-src-field", field);
  if (altField) node.setAttribute("data-mcp-alt-field", altField);
  if (src != null) node.setAttribute("src", src);
  if (alt != null) node.setAttribute("alt", alt);
  return node;
}

function textNode(field, text) {
  const node = createElement("span");
  node.setAttribute("data-mcp-text", field);
  node.textContent = text || "";
  return node;
}

function creditTemplate() {
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "credits");
  const item = createElement("li");
  const name = textNode("name", "");
  const photo = img("photo.url", null, "photo.alt", "placeholder");
  item.appendChild(name);
  item.appendChild(photo);
  template.content.appendChild(item);
  return template;
}

function listHost(template) {
  const list = createElement("ul");
  list.appendChild(template);
  return list;
}

test("packages empty image and list placeholders then fills them from applyData", async () => {
  const cover = img("hero.image_url");
  const title = textNode("hero.title", "");
  const template = creditTemplate();
  const list = listHost(template);
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [title, cover, list]);
  const ctx = loadEngine(windowLike);
  await flush();

  assert.equal(cover.getAttribute("src"), null);
  assert.equal(title.textContent, "");
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 0);

  ctx.mcpUI.applyData({
    hero: { title: "Night Studio", image_url: "https://cdn.example/hero.png" },
    credits: [
      { name: "Ada", photo: { url: "https://cdn.example/ada.png", alt: "Ada" } },
      { name: "Bo", photo: { url: "https://cdn.example/bo.png", alt: "Bo" } }
    ]
  });

  assert.equal(title.textContent, "Night Studio");
  assert.equal(cover.getAttribute("src"), "https://cdn.example/hero.png");
  const items = list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null);
  assert.equal(items.length, 2);
  assert.equal(items[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Ada");
  assert.equal(items[1].querySelectorAll("[data-mcp-text]")[0].textContent, "Bo");
  assert.equal(items[0].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), "https://cdn.example/ada.png");
  assert.equal(items[1].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), "https://cdn.example/bo.png");
  assert.equal(items[0].querySelectorAll("[data-mcp-alt-field]")[0].getAttribute("alt"), "Ada");
  assert.equal(items[1].querySelectorAll("[data-mcp-alt-field]")[0].getAttribute("alt"), "Bo");
});

test("data-mcp-src-field accepts only absolute https URLs and never throws", async () => {
  const node = img("cover");
  node.setAttribute("src", "https://cdn.example/keep.png");
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: { cover: "https://cdn.example/ok.png" } }, [node]);
  const ctx = loadEngine(windowLike);
  await flush();
  assert.equal(node.getAttribute("src"), "https://cdn.example/ok.png");

  const rejected = [
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,hi",
    "blob:https://cdn.example/x",
    "vbscript:alert(1)",
    "http://cdn.example/x.png",
    "//evil.example/x.png",
    "/relative.png",
    "https://",
    "https:evil",
    "https:/evil",
    "https:\\\\evil",
    "https://user:pw@cdn.example/x.png",
    " https://cdn.example/pad.png",
    "https://cdn.example/pad.png ",
    "\thttps://cdn.example/tab.png",
    ["https://cdn.example/arr.png"],
    12,
    null,
    { href: "https://cdn.example/obj.png" }
  ];

  rejected.forEach((value) => {
    assert.doesNotThrow(() => ctx.mcpUI.applyData({ cover: value }));
    assert.equal(node.getAttribute("src"), null, String(value));
  });

  ctx.mcpUI.applyData({ cover: "HTTPS://CDN.EXAMPLE/case.png" });
  assert.equal(node.getAttribute("src"), "https://cdn.example/case.png");
});

test("list and root text bindings insert hostile markup as textContent", async () => {
  const title = textNode("title", "");
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "credits");
  const item = createElement("li");
  const label = textNode("label", "");
  item.appendChild(label);
  template.content.appendChild(item);
  const list = listHost(template);
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [title, list]);
  const ctx = loadEngine(windowLike);
  await flush();

  const payload = {
    title: "<script>alert(1)</script>",
    credits: [
      { label: "<img onerror=\"alert(1)\">" },
      { label: "quotes \"&'" }
    ]
  };
  ctx.mcpUI.applyData(payload);

  assert.equal(title.textContent, "<script>alert(1)</script>");
  assert.equal(title.innerHTML, undefined);
  const items = list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null);
  assert.equal(items[0].querySelectorAll("[data-mcp-text]")[0].textContent, "<img onerror=\"alert(1)\">");
  assert.equal(items[1].querySelectorAll("[data-mcp-text]")[0].textContent, "quotes \"&'");
  assert.equal(items[0].querySelectorAll("[data-mcp-text]")[0].innerHTML, undefined);
});

test("empty missing and non-array list fields render no copies", async () => {
  const template = creditTemplate();
  const list = listHost(template);
  const windowLike = bindingWindow(
    { widgetId: "generic.preview", data: { credits: [{ name: "Ada", photo: { url: "https://cdn.example/ada.png" } }] } },
    [list]
  );
  const ctx = loadEngine(windowLike);
  await flush();
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 1);

  ctx.mcpUI.applyData({ credits: [] });
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 0);

  ctx.mcpUI.applyData({ credits: [{ name: "Ada", photo: { url: "https://cdn.example/ada.png" } }] });
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 1);

  ctx.mcpUI.applyData({});
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 0);

  ctx.mcpUI.applyData({ credits: { name: "not-a-list" } });
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 0);

  ctx.mcpUI.applyData({ credits: "Ada" });
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 0);
});

test("nested field paths bind text and https images", async () => {
  const title = textNode("hero.kicker.line", "");
  const cover = img("hero.kicker.image_url");
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [title, cover]);
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({
    hero: { kicker: { line: "Live", image_url: "https://cdn.example/live.png" } }
  });
  assert.equal(title.textContent, "Live");
  assert.equal(cover.getAttribute("src"), "https://cdn.example/live.png");

  ctx.mcpUI.applyData({ hero: { kicker: { line: "Live", image_url: "javascript:alert(1)" } } });
  assert.equal(cover.getAttribute("src"), null);
  assert.equal(title.textContent, "Live");
});

test("list item images reject hostile urls without throwing", async () => {
  const template = creditTemplate();
  const list = listHost(template);
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [list]);
  const ctx = loadEngine(windowLike);
  await flush();

  assert.doesNotThrow(() => ctx.mcpUI.applyData({
    credits: [
      { name: "Ada", photo: { url: "javascript:alert(1)" } },
      { name: "Bo", photo: { url: "https://cdn.example/bo.png" } }
    ]
  }));
  const items = list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null);
  assert.equal(items[0].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), null);
  assert.equal(items[1].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), "https://cdn.example/bo.png");
});

test("blocked path keys and a second paint do not leak or double clones", async () => {
  const protoTitle = textNode("__proto__.title", "safe");
  const ctorTitle = textNode("constructor.title", "safe");
  const template = creditTemplate();
  const list = listHost(template);
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [protoTitle, ctorTitle, list]);
  const ctx = loadEngine(windowLike);
  await flush();

  const payload = {
    constructor: { title: "nope" },
    credits: [
      { name: "Ada", photo: { url: "https://cdn.example/ada.png" } },
      { name: "Bo", photo: { url: "https://cdn.example/bo.png" } }
    ]
  };
  Object.defineProperty(payload, "__proto__", {
    value: { title: "hack" },
    enumerable: true,
    configurable: true
  });

  ctx.mcpUI.applyData(payload);
  ctx.mcpUI.applyData(payload);

  assert.equal(protoTitle.textContent, "safe");
  assert.equal(ctorTitle.textContent, "safe");
  assert.equal(list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 2);
});

test("data-mcp-alt-field sets alt from strings and leaves other values alone", async () => {
  const cover = img("hero.image_url", null, "hero.alt", "server");
  const nested = img("hero.kicker.image_url", null, "hero.kicker.alt", "nested-server");
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [cover, nested]);
  const ctx = loadEngine(windowLike);
  await flush();

  assert.equal(cover.getAttribute("alt"), "server");
  ctx.mcpUI.applyData({ hero: { image_url: "https://cdn.example/hero.png", alt: "Cover" } });
  assert.equal(cover.getAttribute("alt"), "Cover");

  ctx.mcpUI.applyData({
    hero: { kicker: { image_url: "https://cdn.example/live.png", alt: "Live set" } }
  });
  assert.equal(nested.getAttribute("alt"), "Live set");

  const payload = { hero: { image_url: "https://cdn.example/hero.png", alt: "<img onerror=\"alert(1)\">" } };
  ctx.mcpUI.applyData(payload);
  assert.equal(cover.getAttribute("alt"), "<img onerror=\"alert(1)\">");
  assert.equal(cover.innerHTML, undefined);
  ctx.mcpUI.applyData(payload);
  assert.equal(cover.getAttribute("alt"), "<img onerror=\"alert(1)\">");

  [
    12,
    null,
    ["alt"],
    { text: "nope" }
  ].forEach((value) => {
    cover.setAttribute("alt", "keep");
    ctx.mcpUI.applyData({ hero: { image_url: "https://cdn.example/hero.png", alt: value } });
    assert.equal(cover.getAttribute("alt"), "keep", String(value));
  });

  ctx.mcpUI.applyData({ hero: { image_url: "https://cdn.example/hero.png" } });
  assert.equal(cover.getAttribute("alt"), "keep");
});

test("string arrays clone empty rows and a multi-root template renders nothing", async () => {
  const strings = createElement("template");
  strings.setAttribute("data-mcp-list-field", "credits");
  const row = createElement("li");
  row.appendChild(textNode("name", "keep"));
  strings.content.appendChild(row);
  const stringList = listHost(strings);

  const multi = createElement("template");
  multi.setAttribute("data-mcp-list-field", "credits");
  const first = createElement("li");
  first.appendChild(textNode("name", ""));
  const second = createElement("span");
  second.appendChild(textNode("name", ""));
  multi.content.appendChild(first);
  multi.content.appendChild(second);
  const multiList = listHost(multi);

  const windowLike = bindingWindow(
    { widgetId: "generic.preview", data: {} },
    [stringList, multiList]
  );
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({ credits: ["Ada", "Bo"] });
  const stringItems = stringList.children.filter((child) => child.getAttribute("data-mcp-list-item") != null);
  assert.equal(stringItems.length, 2);
  assert.equal(stringItems[0].querySelectorAll("[data-mcp-text]")[0].textContent, "keep");
  assert.equal(stringItems[1].querySelectorAll("[data-mcp-text]")[0].textContent, "keep");
  assert.equal(multiList.children.filter((child) => child.getAttribute("data-mcp-list-item") != null).length, 0);
});
