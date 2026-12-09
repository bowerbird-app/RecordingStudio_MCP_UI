const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { attachMockHost } = require("./mcp_apps_host_mock");

const ENGINE_JS = path.join(__dirname, "../../app/javascript/recording_studio_mcp_ui");

function createFragment() {
  return createNode(11, "#fragment");
}

function createNode(nodeType, tagName) {
  const node = {
    nodeType,
    tagName,
    nodeName: tagName,
    attrs: {},
    children: [],
    parentNode: null,
    style: {},
    _text: "",
    get nodeValue() {
      return nodeType === 3 ? node._text : null;
    },
    set nodeValue(value) {
      if (nodeType === 3) node._text = value == null ? "" : String(value);
    },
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
      const key = String(name).toLowerCase();
      return Object.prototype.hasOwnProperty.call(node.attrs, key) ? node.attrs[key] : null;
    },
    setAttribute(name, value) {
      const key = String(name).toLowerCase();
      node.attrs[key] = String(value);
      if (key === "src") node.src = String(value);
      if (key === "href") node.href = String(value);
    },
    removeAttribute(name) {
      const key = String(name).toLowerCase();
      delete node.attrs[key];
      if (key === "src") node.src = "";
      if (key === "href") node.href = "";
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
    contains(other) {
      if (!other) return false;
      if (other === node) return true;
      let current = other.parentNode;
      while (current) {
        if (current === node) return true;
        current = current.parentNode;
      }
      return false;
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
      copy.href = node.href;
      copy.classNames = Object.assign({}, node.classNames || {});
      if (node.content) copy.content = node.content.cloneNode(true);
      if (deep) {
        node.children.forEach((child) => copy.appendChild(child.cloneNode(true)));
      }
      return copy;
    },
    appendChild(child) {
      if (!child) return child;
      if (child.nodeType === 11) {
        while (child.firstChild) node.appendChild(child.firstChild);
        return child;
      }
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
    classNames: {},
    getBoundingClientRect() {
      return { height: 100, width: 400 };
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
  node.classList = {
    add(name) { node.classNames[name] = true; },
    remove(name) { delete node.classNames[name]; },
    contains(name) { return !!node.classNames[name]; }
  };
  if (tagName === "TEMPLATE") node.content = createFragment();
  return node;
}

function createTextNode(text) {
  const node = createNode(3, "#text");
  node._text = text == null ? "" : String(text);
  return node;
}

function createDocumentFragment() {
  return createNode(11, "#fragment");
}

const VOID_TAGS = {
  area: true,
  base: true,
  br: true,
  col: true,
  embed: true,
  hr: true,
  img: true,
  input: true,
  link: true,
  meta: true,
  param: true,
  source: true,
  track: true,
  wbr: true
};

function decodeEntities(value) {
  return String(value).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);?/g, (match, entity) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X"
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
      if (!code) return match;
      try {
        return String.fromCodePoint(code);
      } catch (error) {
        return match;
      }
    }
    const named = {
      amp: "&",
      apos: "'",
      colon: ":",
      gt: ">",
      lt: "<",
      nbsp: "\u00A0",
      quot: '"'
    };
    return Object.prototype.hasOwnProperty.call(named, entity.toLowerCase()) ? named[entity.toLowerCase()] : match;
  });
}

function parseOpenTag(source, start) {
  const open = /^<([a-zA-Z][\w:-]*)/.exec(source.slice(start));
  if (!open) return null;
  let pos = start + open[0].length;
  const attrs = {};
  while (pos < source.length) {
    while (pos < source.length && /\s/.test(source[pos])) pos += 1;
    if (source[pos] === ">" || source[pos] === "/") break;
    const attr = /^([^\s"'>\/=]+)(\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/.exec(source.slice(pos));
    if (!attr) {
      pos += 1;
      continue;
    }
    const raw = attr[3] != null ? attr[3] : attr[4] != null ? attr[4] : attr[5] != null ? attr[5] : "";
    attrs[attr[1]] = decodeEntities(raw);
    pos += attr[0].length;
  }
  const selfClosing = source[pos] === "/";
  if (source[pos] === "/") pos += 1;
  if (source[pos] === ">") pos += 1;
  return { name: open[1], attrs, selfClosing, end: pos };
}

function parseHtmlBody(html) {
  const body = createElement("body");
  const stack = [body];
  const source = String(html);
  let i = 0;
  function current() {
    return stack[stack.length - 1];
  }
  while (i < source.length) {
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      i = end === -1 ? source.length : end + 3;
      continue;
    }
    if (source[i] === "<") {
      const close = /^<\/([a-zA-Z][\w:-]*)\s*>/.exec(source.slice(i));
      if (close) {
        const name = close[1].toUpperCase();
        for (let depth = stack.length - 1; depth > 0; depth -= 1) {
          if (stack[depth].tagName === name) {
            stack.length = depth;
            break;
          }
        }
        i += close[0].length;
        continue;
      }
      const open = parseOpenTag(source, i);
      if (open) {
        const el = createElement(open.name);
        Object.keys(open.attrs).forEach((name) => el.setAttribute(name, open.attrs[name]));
        current().appendChild(el);
        i = open.end;
        const tag = open.name.toLowerCase();
        if (!open.selfClosing && !VOID_TAGS[tag]) stack.push(el);
        continue;
      }
      current().appendChild(createTextNode("<"));
      i += 1;
      continue;
    }
    const next = source.indexOf("<", i);
    const text = source.slice(i, next === -1 ? source.length : next);
    current().appendChild(createTextNode(decodeEntities(text)));
    i += text.length;
  }
  return body;
}

class TestDOMParser {
  parseFromString(html, type) {
    if (type && type !== "text/html") throw new TypeError(type);
    return { body: parseHtmlBody(html) };
  }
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

function bindingWindow(config, extraNodes, extras) {
  extraNodes = extraNodes || [];
  extras = extras || {};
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
    setTimeout,
    clearTimeout,
    queueMicrotask,
    innerWidth: 400,
    location: { origin: "https://example.test", pathname: "/", search: "" },
    postMessage() {},
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame(fn) { fn(); },
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
    DOMParser: extras.DOMParser || TestDOMParser,
    document: {
      readyState: "complete",
      documentElement,
      body,
      createElement,
      createTextNode,
      createDocumentFragment,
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
      addEventListener(type, fn) {
        if (!extras.listeners) return;
        (extras.listeners[type] = extras.listeners[type] || []).push(fn);
      },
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

function loadEngine(windowLike, { sdk = false } = {}) {
  const files = [];
  if (sdk) files.push("vendor/ext-apps.iife.js");
  files.push("runtime.js", "boot.js");
  const context = vm.createContext(windowLike);
  files.forEach((file) => {
    vm.runInContext(
      fs.readFileSync(path.join(ENGINE_JS, file), "utf8"),
      context,
      { filename: file }
    );
  });
  return context;
}

function dispatchClick(listeners, target) {
  const event = {
    target,
    prevented: false,
    preventDefault() { event.prevented = true; }
  };
  (listeners.click || []).forEach((fn) => fn(event));
  return event;
}

function firstTag(node, tag) {
  let found = null;
  walkChildren(node, (child) => {
    if (!found && child.tagName === tag) found = child;
  });
  return found;
}

function realDOMParserCtor() {
  const loaders = {
    linkedom(mod) {
      const parsed = mod.parseHTML("<!doctype html><html><body></body></html>");
      return parsed.window && parsed.window.DOMParser;
    },
    jsdom(mod) {
      const dom = new mod.JSDOM("<!doctype html><html><body></body></html>");
      return dom.window && dom.window.DOMParser;
    },
    "happy-dom"(mod) {
      const win = new mod.Window();
      return win.DOMParser;
    }
  };
  for (const name of Object.keys(loaders)) {
    let mod;
    try {
      mod = require(name);
    } catch (error) {
      continue;
    }
    try {
      const Ctor = loaders[name](mod);
      if (typeof Ctor === "function") return Ctor;
    } catch (error) {}
  }
  return null;
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0))
    .then(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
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

function htmlNode(field) {
  const node = createElement("div");
  node.setAttribute("data-mcp-html-field", field);
  return node;
}

function listItems(list) {
  return list.children.filter((child) => child.getAttribute("data-mcp-list-item") != null);
}

function descendantTags(node) {
  const tags = [];
  walkChildren(node, (child) => {
    if (child.nodeType === 1) tags.push(child.tagName);
  });
  return tags;
}

function descendantAttrNames(node) {
  const names = [];
  walkChildren(node, (child) => {
    if (child.nodeType === 1) names.push(...Object.keys(child.attrs));
  });
  if (node.nodeType === 1) names.push(...Object.keys(node.attrs));
  return names;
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

function sectionTemplate() {
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "sections");
  const item = createElement("article");
  item.appendChild(textNode("title", ""));
  item.appendChild(htmlNode("body"));
  const images = createElement("template");
  images.setAttribute("data-mcp-list-field", "images");
  const imageRow = createElement("figure");
  imageRow.appendChild(img("url", null, "alt", ""));
  images.content.appendChild(imageRow);
  item.appendChild(images);
  const quotes = createElement("template");
  quotes.setAttribute("data-mcp-list-field", "quotes");
  const quoteRow = createElement("blockquote");
  quoteRow.appendChild(textNode("author.name", ""));
  quoteRow.appendChild(textNode("text", ""));
  quotes.content.appendChild(quoteRow);
  item.appendChild(quotes);
  template.content.appendChild(item);
  return template;
}

test("nested list templates bind relative dotted paths at two levels", async () => {
  const heading = textNode("title", "root");
  const template = sectionTemplate();
  const host = listHost(template);
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [heading, host]);
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({
    title: "Press kit",
    sections: [
      {
        title: "Tape",
        body: "<p>Warm <strong>heads</strong></p>",
        images: [
          { url: "https://cdn.example/a.png", alt: "A" },
          { url: "https://cdn.example/b.png", alt: "B" }
        ],
        quotes: [{ author: { name: "Ada" }, text: "Go." }]
      },
      {
        title: "Stage",
        images: [{ url: "https://cdn.example/c.png", alt: "C" }],
        quotes: []
      }
    ]
  });

  assert.equal(heading.textContent, "Press kit");
  const sections = listItems(host);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Tape");
  assert.equal(sections[1].querySelectorAll("[data-mcp-text]")[0].textContent, "Stage");
  const images = sections[0].children.filter((child) => child.tagName === "FIGURE");
  assert.equal(images.length, 2);
  assert.equal(images[0].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), "https://cdn.example/a.png");
  assert.equal(images[0].querySelectorAll("[data-mcp-alt-field]")[0].getAttribute("alt"), "A");
  assert.equal(images[1].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), "https://cdn.example/b.png");
  const quoteItems = sections[0].children.filter((child) => child.tagName === "BLOCKQUOTE");
  assert.equal(quoteItems.length, 1);
  assert.equal(quoteItems[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Ada");
  assert.equal(quoteItems[0].querySelectorAll("[data-mcp-text]")[1].textContent, "Go.");
  const nestedImageOnSecond = sections[1].children.filter((child) => child.tagName === "FIGURE");
  assert.equal(nestedImageOnSecond.length, 1);
  assert.equal(nestedImageOnSecond[0].querySelectorAll("[data-mcp-src-field]")[0].getAttribute("src"), "https://cdn.example/c.png");
  const body = sections[0].querySelectorAll("[data-mcp-html-field]")[0];
  assert.deepEqual(descendantTags(body), ["P", "STRONG"]);
  assert.equal(body.textContent, "Warm heads");
});

test("nested lists ignore empty or missing arrays and leave outer bindings alone", async () => {
  const heading = textNode("title", "keep-root");
  const unrelated = textNode("kicker", "stay");
  const template = sectionTemplate();
  const host = listHost(template);
  const windowLike = bindingWindow(
    { widgetId: "generic.preview", data: { title: "keep-root", kicker: "stay" } },
    [heading, unrelated, host]
  );
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({
    title: "Outer",
    kicker: "Still outer",
    sections: [
      { title: "One", images: [], quotes: [{ author: { name: "Bo" }, text: "Hi" }] },
      { title: "Two" }
    ]
  });
  let sections = listItems(host);
  assert.equal(heading.textContent, "Outer");
  assert.equal(unrelated.textContent, "Still outer");
  assert.equal(sections.length, 2);
  assert.equal(sections[0].children.filter((child) => child.tagName === "FIGURE").length, 0);
  assert.equal(sections[0].children.filter((child) => child.tagName === "BLOCKQUOTE").length, 1);
  assert.equal(sections[1].children.filter((child) => child.tagName === "FIGURE").length, 0);
  assert.equal(sections[1].children.filter((child) => child.tagName === "BLOCKQUOTE").length, 0);

  ctx.mcpUI.applyData({ title: "Outer", kicker: "Still outer", sections: [] });
  assert.equal(listItems(host).length, 0);
  assert.equal(heading.textContent, "Outer");
  assert.equal(unrelated.textContent, "Still outer");

  ctx.mcpUI.applyData({ title: "After", kicker: "Later" });
  assert.equal(listItems(host).length, 0);
  assert.equal(heading.textContent, "After");
  assert.equal(unrelated.textContent, "Later");
});

test("data-mcp-html-field keeps allowlisted markup and drops hostile input", async () => {
  const node = htmlNode("body");
  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [node]);
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({
    body: '<h2>Show</h2><p>Hello <strong>band</strong> and <em>crew</em></p><ul><li>One</li></ul><ol><li>Two</li></ol><blockquote>Said</blockquote><h3>More</h3><h4>Bits</h4><p>Line<br>Break</p><p>Visit <a href="https://cdn.example/page">here</a></p>'
  });
  assert.deepEqual(descendantTags(node), ["H2", "P", "STRONG", "EM", "UL", "LI", "OL", "LI", "BLOCKQUOTE", "H3", "H4", "P", "BR", "P", "A"]);
  const anchors = [];
  walkChildren(node, (child) => {
    if (child.tagName === "A") anchors.push(child);
  });
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].getAttribute("href"), "https://cdn.example/page");
  assert.equal(anchors[0].getAttribute("data-mcp-link"), "");
  assert.equal(node.children[0].textContent, "Show");
  assert.equal(node.children[1].textContent, "Hello band and crew");
  assert.ok(!descendantAttrNames(node).includes("style"));
  assert.ok(!descendantAttrNames(node).includes("onclick"));

  const attacks = {
    script: "<script>alert(1)</script><p>ok</p>",
    img: '<p>x</p><img src=x onerror="alert(1)">',
    svg: '<svg onload="alert(1)"><p>no</p></svg><p>yes</p>',
    jsHref: '<a href="javascript:alert(1)">x</a>',
    entity: '<a href="jav&#x61;script:alert(1)">x</a>',
    spaced: '<a href=" javascript:alert(1)">x</a>',
    tabbed: '<a href="\tjavascript:alert(1)">x</a>',
    newlined: '<a href="\njavascript:alert(1)">x</a>',
    dataUri: '<a href="data:text/html,hi">x</a>',
    protocolRelative: '<a href="//evil.com">x</a>',
    http: '<a href="http://cdn.example/x">x</a>',
    vbscript: '<a href="vbscript:alert(1)">x</a>',
    styled: '<p style="color:red" class="x" id="y">z</p>',
    iframe: '<iframe src="https://evil.test"></iframe><p>keep</p>',
    styleTag: "<style>body{display:none}</style><p>keep</p>",
    nestedA: '<p><a href="https://cdn.example/ok">safe <a href="javascript:alert(1)">inner</a></a></p>',
    noscript: '<noscript><iframe src="https://evil.test"></iframe></noscript><p>keep</p>',
    templateNest: '<template><img src=x onerror="alert(1)"></template><p>keep</p>',
    unclosed: "<p>hello <em>world"
  };

  ctx.mcpUI.applyData({ body: attacks.script });
  assert.ok(!descendantTags(node).includes("SCRIPT"));
  assert.equal(node.textContent, "ok");
  assert.deepEqual(descendantTags(node), ["P"]);

  ctx.mcpUI.applyData({ body: attacks.img });
  assert.ok(!descendantTags(node).includes("IMG"));
  assert.ok(!descendantAttrNames(node).includes("onerror"));
  assert.ok(!descendantAttrNames(node).includes("src"));

  ctx.mcpUI.applyData({ body: attacks.svg });
  assert.ok(!descendantTags(node).includes("SVG"));
  assert.ok(!descendantAttrNames(node).includes("onload"));
  assert.equal(node.textContent, "yes");

  ["jsHref", "entity", "spaced", "tabbed", "newlined", "dataUri", "protocolRelative", "http", "vbscript"].forEach((key) => {
    ctx.mcpUI.applyData({ body: attacks[key] });
    walkChildren(node, (child) => {
      if (child.nodeType === 1) {
        assert.equal(child.getAttribute("href"), null, key);
        assert.equal(child.getAttribute("data-mcp-link"), null, key);
        assert.ok(!/javascript:|data:|vbscript:/i.test(child.textContent), key);
      }
    });
    if (node.getAttribute) assert.equal(node.getAttribute("href"), null, key);
  });

  ctx.mcpUI.applyData({ body: attacks.styled });
  assert.deepEqual(descendantTags(node), ["P"]);
  assert.equal(node.children[0].getAttribute("style"), null);
  assert.equal(node.children[0].getAttribute("class"), null);
  assert.equal(node.children[0].getAttribute("id"), null);
  assert.equal(node.children[0].textContent, "z");

  ctx.mcpUI.applyData({ body: attacks.iframe });
  assert.ok(!descendantTags(node).includes("IFRAME"));
  assert.equal(node.textContent, "keep");

  ctx.mcpUI.applyData({ body: attacks.styleTag });
  assert.ok(!descendantTags(node).includes("STYLE"));
  assert.ok(!node.textContent.includes("display:none"));
  assert.equal(node.textContent, "keep");

  ctx.mcpUI.applyData({ body: attacks.nestedA });
  walkChildren(node, (child) => {
    if (child.getAttribute && child.getAttribute("href")) {
      assert.equal(child.getAttribute("href"), "https://cdn.example/ok");
    }
  });
  assert.ok(!descendantAttrNames(node).some((name) => name.startsWith("on")));

  ctx.mcpUI.applyData({ body: attacks.noscript });
  assert.ok(!descendantTags(node).includes("NOSCRIPT"));
  assert.ok(!descendantTags(node).includes("IFRAME"));
  assert.equal(node.textContent, "keep");

  ctx.mcpUI.applyData({ body: attacks.templateNest });
  assert.ok(!descendantTags(node).includes("TEMPLATE"));
  assert.ok(!descendantTags(node).includes("IMG"));
  assert.ok(!descendantAttrNames(node).includes("onerror"));
  assert.equal(node.textContent, "keep");

  ctx.mcpUI.applyData({ body: attacks.unclosed });
  assert.ok(descendantTags(node).includes("P"));
  assert.ok(descendantTags(node).includes("EM"));
  assert.equal(node.textContent, "hello world");

  ctx.mcpUI.applyData({ body: 12 });
  assert.equal(node.textContent, "hello world");
});

test("a sanitized rich-text link click opens through mcpUI and a dropped href has no data-mcp-link", async () => {
  const node = htmlNode("body");
  const listeners = {};
  const opened = [];
  const windowLike = bindingWindow(
    { widgetId: "generic.preview", data: {} },
    [node],
    { listeners }
  );
  attachMockHost(windowLike, {
    onOpenLink(params) {
      opened.push(params);
      return {};
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({
    body: '<p>Visit <a href="https://cdn.example/page">here</a></p>'
  });
  const kept = firstTag(node, "A");
  assert.ok(kept);
  assert.equal(kept.getAttribute("href"), "https://cdn.example/page");
  assert.equal(kept.getAttribute("data-mcp-link"), "");

  const mcpOpened = [];
  const originalOpenLink = ctx.mcpUI.openLink;
  ctx.mcpUI.openLink = function (url) {
    mcpOpened.push(url);
    return originalOpenLink.call(ctx.mcpUI, url);
  };

  const event = dispatchClick(listeners, kept);
  await flush();
  assert.equal(event.prevented, true);
  assert.deepEqual(mcpOpened, ["https://cdn.example/page"]);
  assert.deepEqual(opened.map((params) => params.url), ["https://cdn.example/page"]);

  ctx.mcpUI.applyData({ body: '<a href="javascript:alert(1)">x</a>' });
  const dropped = firstTag(node, "A");
  assert.ok(dropped);
  assert.equal(dropped.getAttribute("href"), null);
  assert.equal(dropped.getAttribute("data-mcp-link"), null);
  const skipped = dispatchClick(listeners, dropped);
  await flush();
  assert.equal(skipped.prevented, false);
  assert.equal(opened.length, 1);
});

const RealDOMParser = realDOMParserCtor();
(RealDOMParser ? test : test.skip)("html sanitizer drops hostile input through a real DOMParser", async () => {
  const node = htmlNode("body");
  const windowLike = bindingWindow(
    { widgetId: "generic.preview", data: {} },
    [node],
    { DOMParser: RealDOMParser }
  );
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({
    body: '<p>ok</p><script>alert(1)</script><a href="javascript:alert(1)">x</a><a href="https://cdn.example/ok">safe</a>'
  });
  assert.ok(!descendantTags(node).includes("SCRIPT"));
  const anchors = [];
  walkChildren(node, (child) => {
    if (child.tagName === "A") anchors.push(child);
  });
  assert.equal(anchors.length, 2);
  assert.equal(anchors[0].getAttribute("href"), null);
  assert.equal(anchors[0].getAttribute("data-mcp-link"), null);
  assert.equal(anchors[1].getAttribute("href"), "https://cdn.example/ok");
  assert.equal(anchors[1].getAttribute("data-mcp-link"), "");
  assert.ok(node.textContent.includes("ok"));
  assert.ok(node.textContent.includes("safe"));
});

function previewCard(records) {
  const card = createElement("article");
  if (records) card.setAttribute("data-mcp-list-field", "records");
  card.appendChild(textNode("title", "placeholder"));
  const expand = createElement("button");
  expand.setAttribute("data-mcp-expand", "");
  card.appendChild(expand);
  return card;
}

function emptyNodes(list) {
  return list.children.filter((child) => child.getAttribute("data-mcp-list-empty") != null);
}

function recordsOf(count) {
  const items = [];
  let i;
  for (i = 0; i < count; i++) {
    items.push({ id: "kit-" + (i + 1), title: "Kit " + (i + 1) });
  }
  return items;
}

function expandHost(config, nodes, extras) {
  extras = extras || {};
  const listeners = {};
  const requested = [];
  const calls = [];
  const windowLike = bindingWindow(config, nodes, { listeners });
  const parent = attachMockHost(windowLike, {
    hostContext: extras.hostContext || { displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] },
    hangDisplayMode: extras.hangDisplayMode,
    onRequestDisplayMode(params) {
      requested.push(params);
      if (extras.onRequestDisplayMode) return extras.onRequestDisplayMode(params);
      return { mode: "fullscreen" };
    },
    onToolCall(params) {
      calls.push(params);
      if (extras.onToolCall) return extras.onToolCall(params);
      const args = params.arguments || {};
      return { id: args.id, title: "Full " + String(args.id || "").replace(/^kit-/, "Kit ") };
    }
  });
  return { windowLike, listeners, requested, calls, parent };
}

test("a root records array clones the widget card for 0 1 2 and 3 plus items", async () => {
  const card = previewCard(true);
  const windowLike = bindingWindow({ widgetId: "projects.preview", data: {} }, [card]);
  const ctx = loadEngine(windowLike);
  await flush();
  const root = windowLike.document.getElementById("mcp-ui-root");

  ctx.mcpUI.applyData({ records: [] });
  assert.equal(listItems(root).length, 0);
  assert.equal(root.getAttribute("data-mcp-list-layout"), "empty");
  assert.equal(card.getAttribute("hidden"), "");
  assert.equal(emptyNodes(root).length, 1);
  assert.equal(emptyNodes(root)[0].textContent, "Nothing here yet.");

  ctx.mcpUI.applyData({ records: recordsOf(1) });
  let items = listItems(root);
  assert.equal(items.length, 1);
  assert.equal(root.getAttribute("data-mcp-list-layout"), "single");
  assert.equal(items[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Kit 1");
  assert.equal(items[0].getAttribute("data-mcp-item-id"), "kit-1");
  assert.equal(items[0]._mcpItem.id, "kit-1");
  assert.equal(items[0].getAttribute("data-mcp-list-field"), null);
  assert.equal(card.getAttribute("hidden"), "");
  assert.equal(emptyNodes(root).length, 0);

  ctx.mcpUI.applyData({ records: recordsOf(2) });
  items = listItems(root);
  assert.equal(items.length, 2);
  assert.equal(root.getAttribute("data-mcp-list-layout"), "row");
  assert.equal(items[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Kit 1");
  assert.equal(items[1].querySelectorAll("[data-mcp-text]")[0].textContent, "Kit 2");

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  items = listItems(root);
  assert.equal(items.length, 3);
  assert.equal(root.getAttribute("data-mcp-list-layout"), "carousel");
  assert.equal(items[2].querySelectorAll("[data-mcp-text]")[0].textContent, "Kit 3");

  ctx.mcpUI.applyData({ id: "solo", title: "Solo" });
  assert.equal(listItems(root).length, 0);
  assert.equal(root.getAttribute("data-mcp-list-layout"), null);
  assert.equal(card.getAttribute("hidden"), null);
  assert.equal(card.querySelectorAll("[data-mcp-text]")[0].textContent, "Solo");
});

test("a records list template clones 0 1 2 and 3 plus cards and skips nested lists", async () => {
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "records");
  template.content.appendChild(previewCard());
  const host = createElement("div");
  host.appendChild(template);

  const credits = creditTemplate();
  const creditList = listHost(credits);

  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [host, creditList]);
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({ records: [] });
  assert.equal(listItems(host).length, 0);
  assert.equal(host.getAttribute("data-mcp-list-layout"), "empty");
  assert.equal(emptyNodes(host).length, 1);
  assert.equal(emptyNodes(host)[0].textContent, "Nothing here yet.");
  assert.equal(creditList.getAttribute("data-mcp-list-layout"), null);
  assert.equal(emptyNodes(creditList).length, 0);

  ctx.mcpUI.applyData({ records: recordsOf(1) });
  assert.equal(listItems(host).length, 1);
  assert.equal(host.getAttribute("data-mcp-list-layout"), "single");

  ctx.mcpUI.applyData({ records: recordsOf(2) });
  assert.equal(listItems(host).length, 2);
  assert.equal(host.getAttribute("data-mcp-list-layout"), "row");

  ctx.mcpUI.applyData({
    records: recordsOf(4),
    credits: [
      { name: "Ada", photo: { url: "https://cdn.example/ada.png" } },
      { name: "Bo", photo: { url: "https://cdn.example/bo.png" } },
      { name: "Cy", photo: { url: "https://cdn.example/cy.png" } }
    ]
  });
  const cards = listItems(host);
  assert.equal(cards.length, 4);
  assert.equal(host.getAttribute("data-mcp-list-layout"), "carousel");
  assert.equal(listItems(creditList).length, 3);
  assert.equal(creditList.getAttribute("data-mcp-list-layout"), null);
});

test("a host empty node is shown instead of the fallback copy", async () => {
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "records");
  template.content.appendChild(previewCard());
  const host = createElement("div");
  const empty = createElement("p");
  empty.setAttribute("data-mcp-list-empty", "");
  empty.textContent = "No kits in this pile.";
  host.appendChild(template);
  host.appendChild(empty);

  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [host]);
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({ records: [] });
  assert.equal(emptyNodes(host).length, 1);
  assert.equal(emptyNodes(host)[0].textContent, "No kits in this pile.");
  assert.equal(empty.getAttribute("hidden"), null);

  ctx.mcpUI.applyData({ records: recordsOf(1) });
  assert.equal(listItems(host).length, 1);
  assert.equal(empty.getAttribute("hidden"), "");
  assert.equal(emptyNodes(host).length, 1);

  ctx.mcpUI.applyData({ records: [] });
  assert.equal(empty.getAttribute("hidden"), null);
  assert.equal(emptyNodes(host).length, 1);
  assert.equal(empty.textContent, "No kits in this pile.");
});

test("expand on a collection card applies that item then requests fullscreen", async () => {
  const card = previewCard(true);
  const applied = [];
  const { windowLike, listeners, requested } = expandHost(
    { widgetId: "projects.preview", data: {} },
    [card]
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  const originalApply = ctx.mcpUI.applyData;
  ctx.mcpUI.applyData = function (next) {
    applied.push(next);
    return originalApply.call(ctx.mcpUI, next);
  };

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  const expand = listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0];
  dispatchClick(listeners, expand);
  await flush();

  assert.equal(applied.some((row) => row && row.id === "kit-2" && row.title === "Kit 2"), true);
  assert.deepEqual(requested.map((params) => params.mode), ["fullscreen"]);
  assert.equal(ctx.mcpUI.data().id, "kit-2");
  assert.equal(ctx.mcpUI.displayMode(), "fullscreen");
});

test("expand on a collection card executes show with that item id", async () => {
  const card = previewCard(true);
  const { windowLike, listeners, requested, calls } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [card]
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "projects.show");
  assert.equal(calls[0].arguments.id, "kit-2");
  assert.equal(calls[0].arguments.title, undefined);
  assert.deepEqual(requested.map((params) => params.mode), ["fullscreen"]);
  assert.equal(ctx.mcpUI.data().id, "kit-2");
  assert.equal(ctx.mcpUI.data().title, "Full Kit 2");
  assert.equal(ctx.mcpUI.displayMode(), "fullscreen");
});

test("expand outside a collection card still requests fullscreen", async () => {
  const card = previewCard();
  const { windowLike, listeners, requested, calls } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: { id: "solo", title: "Solo" } },
    [card]
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  dispatchClick(listeners, card.querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(calls.length, 0);
  assert.deepEqual(requested.map((params) => params.mode), ["fullscreen"]);
  assert.equal(ctx.mcpUI.data().title, "Solo");
  assert.equal(ctx.mcpUI.displayMode(), "fullscreen");
});

test("a single-record widget with a records key still paints one card", async () => {
  const card = previewCard();
  const windowLike = bindingWindow(
    { widgetId: "projects.preview", data: { title: "Solo", records: recordsOf(3) } },
    [card]
  );
  const ctx = loadEngine(windowLike);
  await flush();
  const root = windowLike.document.getElementById("mcp-ui-root");

  assert.equal(listItems(root).length, 0);
  assert.equal(root.getAttribute("data-mcp-list-layout"), null);
  assert.equal(card.getAttribute("hidden"), null);
  assert.equal(card.getAttribute("data-mcp-item-id"), null);
  assert.equal(card.querySelectorAll("[data-mcp-text]")[0].textContent, "Solo");
  assert.equal(emptyNodes(root).length, 0);

  ctx.mcpUI.applyData({ title: "Later", records: recordsOf(2) });
  assert.equal(listItems(root).length, 0);
  assert.equal(card.querySelectorAll("[data-mcp-text]")[0].textContent, "Later");
});

test("show failing on a collection card falls back to applyData", async () => {
  const card = previewCard(true);
  const applied = [];
  const { windowLike, listeners, requested, calls } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [card],
    {
      onToolCall() {
        return { isError: true, content: [{ type: "text", text: "missing" }] };
      }
    }
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  const originalApply = ctx.mcpUI.applyData;
  ctx.mcpUI.applyData = function (next) {
    applied.push(next);
    return originalApply.call(ctx.mcpUI, next);
  };

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "projects.show");
  assert.equal(calls[0].arguments.id, "kit-2");
  assert.equal(applied.some((row) => row && row.id === "kit-2" && row.title === "Kit 2"), true);
  assert.deepEqual(requested.map((params) => params.mode), ["fullscreen"]);
  assert.equal(ctx.mcpUI.data().id, "kit-2");
  assert.equal(ctx.mcpUI.data().title, "Kit 2");
  assert.equal(ctx.mcpUI.displayMode(), "fullscreen");
});

test("expand inside a non-records list only requests fullscreen", async () => {
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "credits");
  const item = createElement("li");
  item.appendChild(textNode("name", ""));
  const expand = createElement("button");
  expand.setAttribute("data-mcp-expand", "");
  item.appendChild(expand);
  template.content.appendChild(item);
  const list = listHost(template);

  const { windowLike, listeners, requested, calls } = expandHost(
    { widgetId: "generic.preview", actions: { show: "projects.show" }, data: {} },
    [list]
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({
    credits: [
      { id: "ada", name: "Ada" },
      { id: "bo", name: "Bo" }
    ]
  });
  const clones = listItems(list);
  assert.equal(clones.length, 2);
  assert.equal(clones[0].getAttribute("data-mcp-item-id"), null);
  assert.equal(clones[0]._mcpItem, undefined);
  assert.equal(list.getAttribute("data-mcp-list-layout"), null);

  dispatchClick(listeners, clones[0].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(calls.length, 0);
  assert.deepEqual(requested.map((params) => params.mode), ["fullscreen"]);
  assert.equal(ctx.mcpUI.data().credits.length, 2);
  assert.equal(ctx.mcpUI.displayMode(), "fullscreen");
});

test("a host that refuses fullscreen restores the records collection", async () => {
  const card = previewCard(true);
  const { windowLike, listeners, requested } = expandHost(
    { widgetId: "projects.preview", data: {} },
    [card],
    {
      onRequestDisplayMode() {
        return { mode: "inline" };
      }
    }
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.deepEqual(requested.map((params) => params.mode), ["fullscreen"]);
  assert.equal(ctx.mcpUI.displayMode(), "inline");
  assert.equal(ctx.mcpUI.data().records.length, 3);
  assert.equal(listItems(root).length, 3);
});

test("returning to inline restores the records collection", async () => {
  const card = previewCard(true);
  const { windowLike, listeners, parent } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [card]
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[0].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(ctx.mcpUI.displayMode(), "fullscreen");
  assert.equal(ctx.mcpUI.data().id, "kit-1");
  assert.equal(listItems(root).length, 0);

  parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();

  assert.equal(ctx.mcpUI.displayMode(), "inline");
  assert.equal(ctx.mcpUI.data().records.length, 3);
  assert.equal(listItems(root).length, 3);
});

test("a slow show for kit-1 then a fast show for kit-2 never paints kit-1 after kit-2", async () => {
  const pending = deferred();
  const { windowLike, listeners, calls, parent } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [previewCard(true)],
    {
      onToolCall(params) {
        const args = params.arguments || {};
        if (args.id === "kit-1") {
          return pending.promise.then(function () {
            return { id: "kit-1", title: "Full Kit 1" };
          });
        }
        return { id: args.id, title: "Full " + String(args.id || "").replace(/^kit-/, "Kit ") };
      }
    }
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  const items = listItems(root);
  dispatchClick(listeners, items[0].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();
  const ignored = dispatchClick(listeners, items[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(ignored.prevented, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].arguments.id, "kit-1");

  pending.resolve();
  await flush();
  assert.equal(ctx.mcpUI.data().id, "kit-1");

  parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();
  dispatchClick(listeners, listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(calls.length, 2);
  assert.equal(calls[1].arguments.id, "kit-2");
  assert.equal(ctx.mcpUI.data().id, "kit-2");
});

test("a hung kit-1 show keeps the expand lock after return to inline", async () => {
  const pending = deferred();
  const { windowLike, listeners, requested, calls, parent } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [previewCard(true)],
    {
      onToolCall(params) {
        const args = params.arguments || {};
        if (args.id === "kit-1") {
          return pending.promise.then(function () {
            return { id: "kit-1", title: "Full Kit 1" };
          });
        }
        return { id: args.id, title: "Full " + String(args.id || "").replace(/^kit-/, "Kit ") };
      }
    }
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[0].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].arguments.id, "kit-1");
  assert.equal(requested.length, 1);

  parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();
  assert.equal(listItems(root).length, 3);

  const blocked = dispatchClick(listeners, listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();
  assert.equal(blocked.prevented, true);
  assert.equal(calls.length, 1);
  assert.equal(requested.length, 1);

  pending.resolve();
  await flush();

  assert.equal(ctx.mcpUI.displayMode(), "inline");
  assert.equal(ctx.mcpUI.data().id, undefined);
  assert.equal(ctx.mcpUI.data().records && ctx.mcpUI.data().records.length, 3);
  assert.equal(listItems(root).length, 3);

  dispatchClick(listeners, listItems(root)[1].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  assert.equal(calls.length, 2);
  assert.equal(calls[1].arguments.id, "kit-2");
  assert.equal(requested.length, 2);
  assert.equal(ctx.mcpUI.data().id, "kit-2");
});

test("a failed show after returning to inline keeps the carousel", async () => {
  const pending = deferred();
  const { windowLike, listeners, parent } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [previewCard(true)],
    {
      onToolCall() {
        return pending.promise.then(function () {
          return {
            isError: true,
            content: [{ type: "text", text: "missing" }]
          };
        });
      }
    }
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[0].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();
  assert.equal(listItems(root).length, 3);

  pending.resolve();
  await flush();

  assert.equal(ctx.mcpUI.displayMode(), "inline");
  assert.equal(listItems(root).length, 3);
  assert.equal(ctx.mcpUI.data().records && ctx.mcpUI.data().records.length, 3);
  assert.equal(ctx.mcpUI.data().id, undefined);
});

test("a late show does not wipe the restored carousel", async () => {
  const pending = deferred();
  const { windowLike, listeners, parent } = expandHost(
    { widgetId: "projects.preview", actions: { show: "projects.show" }, data: {} },
    [previewCard(true)],
    {
      onToolCall() {
        return pending.promise.then(function () {
          return { id: "kit-1", title: "Full Kit 1" };
        });
      }
    }
  );
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();

  ctx.mcpUI.applyData({ records: recordsOf(3) });
  const root = windowLike.document.getElementById("mcp-ui-root");
  dispatchClick(listeners, listItems(root)[0].querySelectorAll("[data-mcp-expand]")[0]);
  await flush();

  parent.notify("ui/notifications/host-context-changed", { displayMode: "inline" });
  await flush();
  assert.equal(listItems(root).length, 3);
  assert.equal(ctx.mcpUI.data().records.length, 3);

  pending.resolve();
  await flush();

  assert.equal(ctx.mcpUI.displayMode(), "inline");
  assert.equal(ctx.mcpUI.data().records && ctx.mcpUI.data().records.length, 3);
  assert.equal(listItems(root).length, 3);
  assert.equal(ctx.mcpUI.data().id, undefined);
});

test("a hidden template item stays hidden outside records lists", async () => {
  const credits = createElement("template");
  credits.setAttribute("data-mcp-list-field", "credits");
  const creditItem = createElement("li");
  creditItem.setAttribute("hidden", "");
  creditItem.appendChild(textNode("name", ""));
  credits.content.appendChild(creditItem);
  const creditList = listHost(credits);

  const records = createElement("template");
  records.setAttribute("data-mcp-list-field", "records");
  const recordItem = createElement("article");
  recordItem.setAttribute("hidden", "");
  recordItem.appendChild(textNode("title", ""));
  records.content.appendChild(recordItem);
  const recordHost = createElement("div");
  recordHost.appendChild(records);

  const windowLike = bindingWindow({ widgetId: "generic.preview", data: {} }, [creditList, recordHost]);
  const ctx = loadEngine(windowLike);
  await flush();

  ctx.mcpUI.applyData({
    credits: [{ name: "Ada" }],
    records: recordsOf(1)
  });

  const creditClones = listItems(creditList);
  assert.equal(creditClones.length, 1);
  assert.equal(creditClones[0].getAttribute("hidden"), "");
  assert.equal(creditClones[0].getAttribute("data-mcp-item-id"), null);

  const recordClones = listItems(recordHost);
  assert.equal(recordClones.length, 1);
  assert.equal(recordClones[0].getAttribute("hidden"), null);
  assert.equal(recordClones[0].getAttribute("data-mcp-item-id"), "kit-1");
});

test("a loaded template renders choice rows and a local toggle keeps the open record", async () => {
  const title = textNode("title", "Beach");
  const status = createElement("p");
  status.setAttribute("data-mcp-status", "");
  status.setAttribute("hidden", "");
  const region = createElement("ul");
  region.setAttribute("data-mcp-load", "projects.choices");
  region.setAttribute("data-mcp-args", JSON.stringify({ parent_id: "$record.id" }));
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "items");
  const row = createElement("li");
  row.appendChild(textNode("name", ""));
  const note = htmlNode("note");
  row.appendChild(note);
  const button = createElement("button");
  button.setAttribute("type", "button");
  button.setAttribute("data-mcp-call", "projects.choose");
  button.setAttribute("data-mcp-args", JSON.stringify({
    parent_id: "$record.id",
    choice_id: "$item.id"
  }));
  button.setAttribute("data-mcp-pressed-path", "selected");
  button.setAttribute("data-mcp-result", "local");
  button.setAttribute("data-mcp-pressed", "false");
  button.setAttribute("aria-pressed", "false");
  row.appendChild(button);
  template.content.appendChild(row);
  region.appendChild(template);

  const calls = [];
  const listeners = {};
  let failNext = false;
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: { choices: "projects.choices", choose: "projects.choose" },
      data: { id: "proj-1", title: "Beach" }
    },
    [title, status, region],
    { listeners }
  );
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "projects.choices") {
        return {
          ok: true,
          data: {
            title: "Gone",
            items: [
              { id: "sunrise", name: "Sunrise", selected: true, note: "<p>Hi</p><script>alert(1)</script>" },
              { id: "harbor", name: "<img src=x onerror=alert(1)>", selected: "yes", note: "Plain" }
            ]
          }
        };
      }
      if (failNext) {
        return { isError: true, content: [{ type: "text", text: "nope" }] };
      }
      return { ok: true, data: { title: "Gone", selected: true, name: "Replaced" } };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "projects.choices");
  assert.equal(calls[0].arguments.parent_id, "proj-1");
  assert.equal(title.textContent, "Beach");
  assert.equal(ctx.mcpUI.data().title, "Beach");

  const items = listItems(region);
  assert.equal(items.length, 2);
  assert.equal(items[0]._mcpItem, undefined);
  assert.equal(items[0]._mcpRow.id, "sunrise");
  assert.equal(items[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Sunrise");
  assert.equal(items[0].querySelectorAll("[data-mcp-call]")[0].getAttribute("data-mcp-pressed"), "true");
  assert.ok(items[0].textContent.includes("Hi"));
  assert.equal(descendantTags(items[0]).includes("SCRIPT"), false);
  assert.equal(items[1].querySelectorAll("[data-mcp-text]")[0].textContent, "<img src=x onerror=alert(1)>");
  assert.equal(items[1].querySelectorAll("[data-mcp-text]")[0].children.length, 0);
  assert.equal(descendantTags(items[1]).includes("IMG"), false);
  assert.equal(items[1].querySelectorAll("[data-mcp-call]")[0].getAttribute("aria-pressed"), "false");

  const choose = items[1].querySelectorAll("[data-mcp-call]")[0];
  dispatchClick(listeners, choose);
  await flush();
  await flush();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].name, "projects.choose");
  assert.equal(calls[1].arguments.parent_id, "proj-1");
  assert.equal(calls[1].arguments.choice_id, "harbor");
  assert.equal(choose.getAttribute("data-mcp-pressed"), "true");
  assert.equal(ctx.mcpUI.data().title, "Beach");
  assert.equal(title.textContent, "Beach");
  assert.equal(items[1].querySelectorAll("[data-mcp-text]")[0].textContent, "<img src=x onerror=alert(1)>");

  ctx.mcpUI.applyData({ id: "proj-1", title: "Beach" });
  const rebuilt = listItems(region);
  assert.equal(rebuilt.length, 2);
  assert.equal(rebuilt[1].querySelectorAll("[data-mcp-call]")[0].getAttribute("aria-pressed"), "true");
  assert.equal(rebuilt[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Sunrise");
  assert.equal(title.textContent, "Beach");

  failNext = true;
  const again = rebuilt[1].querySelectorAll("[data-mcp-call]")[0];
  dispatchClick(listeners, again);
  await flush();
  await flush();
  assert.equal(calls.length, 3);
  assert.equal(again.getAttribute("data-mcp-pressed"), "true");
  assert.equal(again.getAttribute("aria-pressed"), "true");
  assert.equal(ctx.mcpUI.data().title, "Beach");
  assert.equal(status.textContent, "nope");
  assert.equal(status.getAttribute("data-kind"), "error");

  again.setAttribute("data-mcp-call", "projects.destroy");
  dispatchClick(listeners, again);
  await flush();
  await flush();
  assert.equal(calls.length, 3);
  assert.equal(ctx.mcpUI.data().id, "proj-1");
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

function showSlot(owner, which) {
  return owner.querySelectorAll("[data-mcp-pressed-show]").filter((node) => {
    return node.getAttribute("data-mcp-pressed-show") === which;
  })[0];
}

test("row stars and a pressed-any parent follow load, toggle, rollback, and refresh", async () => {
  const status = createElement("p");
  status.setAttribute("data-mcp-status", "");
  const parent = createElement("button");
  parent.setAttribute("type", "button");
  parent.setAttribute("data-mcp-pressed-any", "groups");
  parent.setAttribute("data-mcp-pressed-class", "is-on");
  parent.setAttribute("data-mcp-pressed", "false");
  parent.setAttribute("aria-pressed", "false");
  const parentWrap = createElement("span");
  ["off", "on"].forEach((which) => {
    const slot = createElement("span");
    slot.setAttribute("data-mcp-pressed-show", which);
    parentWrap.appendChild(slot);
  });
  parent.appendChild(parentWrap);

  const region = createElement("ul");
  region.setAttribute("data-mcp-load", "projects.groups");
  region.setAttribute("data-mcp-region", "groups");
  region.setAttribute("data-mcp-args", JSON.stringify({ parent_id: "$record.id" }));
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "items");
  const row = createElement("li");
  row.appendChild(textNode("name", ""));
  const button = createElement("button");
  button.setAttribute("type", "button");
  button.setAttribute("data-mcp-call", "projects.star");
  button.setAttribute("data-mcp-call-pressed", "projects.unstar");
  button.setAttribute("data-mcp-args", JSON.stringify({ parent_id: "$record.id", group_id: "$item.id" }));
  button.setAttribute("data-mcp-args-pressed", JSON.stringify({ parent_id: "$record.id", group_id: "$item.id" }));
  button.setAttribute("data-mcp-result", "local");
  button.setAttribute("data-mcp-pressed-path", "starred");
  button.setAttribute("data-mcp-pressed-class", "is-on");
  button.setAttribute("data-mcp-pressed", "false");
  button.setAttribute("aria-pressed", "false");
  const rowWrap = createElement("span");
  ["off", "on"].forEach((which) => {
    const slot = createElement("span");
    slot.setAttribute("data-mcp-pressed-show", which);
    rowWrap.appendChild(slot);
  });
  button.appendChild(rowWrap);
  row.appendChild(button);
  template.content.appendChild(row);
  region.appendChild(template);

  const refresher = createElement("button");
  refresher.setAttribute("type", "button");
  refresher.setAttribute("data-mcp-call", "projects.group");
  refresher.setAttribute("data-mcp-result", "local");
  refresher.setAttribute("data-mcp-refresh", "groups");
  refresher.setAttribute("data-mcp-args", "{}");

  const items = [
    { id: "north", name: "North", starred: false },
    { id: "south", name: "South", starred: true }
  ];
  let failUnstar = false;
  const calls = [];
  const listeners = {};
  const title = textNode("title", "Beach");
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: {
        groups: "projects.groups",
        star: "projects.star",
        unstar: "projects.unstar",
        group: "projects.group"
      },
      data: { id: "proj-1", title: "Beach" }
    },
    [title, status, parent, region, refresher],
    { listeners }
  );
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "projects.groups") {
        return {
          ok: true,
          data: {
            title: "Gone",
            items: items.map((item) => ({ id: item.id, name: item.name, starred: item.starred === true }))
          }
        };
      }
      if (params.name === "projects.group") return { ok: true, data: { title: "Gone" } };
      const group = items.filter((item) => item.id === params.arguments.group_id)[0];
      if (params.name === "projects.unstar" && failUnstar) {
        return { isError: true, content: [{ type: "text", text: "nope" }] };
      }
      if (group) group.starred = params.name === "projects.star";
      return { ok: true, data: { title: "Gone", starred: !!(group && group.starred) } };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();

  let rows = listItems(region);
  assert.equal(rows.length, 2);
  const north = () => listItems(region)[0].querySelectorAll("[data-mcp-call]")[0];
  const south = () => listItems(region)[1].querySelectorAll("[data-mcp-call]")[0];
  assert.equal(north().getAttribute("data-mcp-pressed"), "false");
  assert.equal(north().classList.contains("is-on"), false);
  assert.equal(slotShown(showSlot(north(), "off")), true);
  assert.equal(slotShown(showSlot(north(), "on")), false);
  assert.equal(south().getAttribute("aria-pressed"), "true");
  assert.equal(south().classList.contains("is-on"), true);
  assert.equal(slotShown(showSlot(south(), "on")), true);
  assert.equal(parent.getAttribute("data-mcp-pressed"), "true");
  assert.equal(parent.classList.contains("is-on"), true);
  assert.equal(slotShown(showSlot(parent, "on")), true);
  assert.equal(title.textContent, "Beach");
  assert.equal(ctx.mcpUI.data().title, "Beach");

  failUnstar = true;
  dispatchClick(listeners, south());
  await flush();
  await flush();
  assert.equal(calls[calls.length - 1].name, "projects.unstar");
  assert.equal(south().getAttribute("data-mcp-pressed"), "true");
  assert.equal(parent.getAttribute("aria-pressed"), "true");
  assert.equal(status.textContent, "nope");

  failUnstar = false;
  dispatchClick(listeners, south());
  await flush();
  await flush();
  assert.equal(south().getAttribute("data-mcp-pressed"), "false");
  assert.equal(south().classList.contains("is-on"), false);
  assert.equal(slotShown(showSlot(south(), "off")), true);
  assert.equal(parent.getAttribute("data-mcp-pressed"), "false");
  assert.equal(parent.classList.contains("is-on"), false);

  dispatchClick(listeners, north());
  await flush();
  await flush();
  assert.equal(calls[calls.length - 1].name, "projects.star");
  assert.equal(calls[calls.length - 1].arguments.group_id, "north");
  assert.equal(calls[calls.length - 1].arguments.parent_id, "proj-1");
  assert.equal(north().getAttribute("data-mcp-pressed"), "true");
  assert.equal(north().classList.contains("is-on"), true);
  assert.equal(parent.getAttribute("aria-pressed"), "true");

  dispatchClick(listeners, north());
  await flush();
  await flush();
  assert.equal(calls[calls.length - 1].name, "projects.unstar");
  assert.equal(north().getAttribute("data-mcp-pressed"), "false");
  assert.equal(parent.getAttribute("data-mcp-pressed"), "false");

  items[1].starred = true;
  const loadsBefore = calls.filter((call) => call.name === "projects.groups").length;
  dispatchClick(listeners, refresher);
  await flush();
  await flush();
  rows = listItems(region);
  assert.equal(calls.filter((call) => call.name === "projects.groups").length, loadsBefore + 1);
  assert.equal(rows[1].querySelectorAll("[data-mcp-call]")[0].getAttribute("aria-pressed"), "true");
  assert.equal(parent.getAttribute("data-mcp-pressed"), "true");
  assert.equal(slotShown(showSlot(parent, "on")), true);
  assert.equal(ctx.mcpUI.data().title, "Beach");
  assert.equal(title.textContent, "Beach");
});

function recordsRowTemplate(options) {
  const template = createElement("template");
  template.setAttribute("data-mcp-list-field", "records");
  const row = createElement("li");
  row.appendChild(textNode("name", ""));
  const add = createElement("button");
  add.setAttribute("type", "button");
  add.setAttribute("data-mcp-call", "add_to_list");
  add.setAttribute("data-mcp-call-pressed", "remove_from_list");
  add.setAttribute("data-mcp-args", JSON.stringify({ list_id: "$item.id" }));
  add.setAttribute("data-mcp-result", "local");
  add.setAttribute("data-mcp-pressed-path", "contains");
  add.setAttribute("data-mcp-pressed", "false");
  add.setAttribute("aria-pressed", "false");
  if (!options || options.refresh !== false) add.setAttribute("data-mcp-refresh", "lists");
  row.appendChild(add);
  template.content.appendChild(row);
  return template;
}

function listMenu(regionName, options) {
  const menu = createElement("div");
  menu.setAttribute("data-mcp-region", regionName);
  const template = recordsRowTemplate(options);
  const empty = createElement("p");
  empty.setAttribute("data-mcp-list-empty", "");
  empty.textContent = "None yet";
  const form = createElement("form");
  form.setAttribute("data-mcp-form", "create_list");
  form.setAttribute("data-mcp-result", "lists");
  const hint = textNode("hint", "before");
  const create = createElement("button");
  create.setAttribute("type", "button");
  create.setAttribute("data-mcp-call", "create_list");
  create.setAttribute("data-mcp-args", "{}");
  create.setAttribute("data-mcp-result", "lists");
  form.appendChild(hint);
  form.appendChild(create);
  menu.appendChild(template);
  menu.appendChild(empty);
  menu.appendChild(form);
  return { menu, template, empty, form, hint, create };
}

test("a list template on body still paints after load and after create_list or add_to_list", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists");
  const title = textNode("title", "Beach");
  let lists = [{ id: "one", name: "Saved" }];
  const calls = [];
  const listeners = {};
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: {
        list_lists: "list_lists",
        create_list: "create_list",
        add_to_list: "add_to_list"
      },
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  windowLike.document.body.appendChild(parts.menu);
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "list_lists") {
        return { ok: true, data: { title: "Gone", records: lists.map((item) => ({ id: item.id, name: item.name })) } };
      }
      if (params.name === "create_list") {
        return {
          ok: true,
          data: {
            hint: "named",
            records: [
              { id: "one", name: "Saved" },
              { id: "two", name: "New" }
            ]
          }
        };
      }
      if (params.name === "add_to_list") {
        lists = [{ id: "one", name: "Saved" }, { id: "two", name: "New" }, { id: "three", name: "Added" }];
        return { ok: true, data: { ok: true, list_id: params.arguments.list_id } };
      }
      return { ok: true, data: {} };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();

  assert.equal(calls[0].name, "list_lists");
  assert.equal(listItems(picker).length, 0);
  assert.equal(listItems(parts.menu).length, 1);
  assert.equal(listItems(parts.menu)[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Saved");
  assert.equal(parts.empty.getAttribute("hidden"), "");
  assert.equal(ctx.mcpUI.data().title, "Beach");

  dispatchClick(listeners, parts.create);
  await flush();
  await flush();
  assert.equal(calls[1].name, "create_list");
  assert.equal(listItems(parts.menu).length, 2);
  assert.equal(listItems(parts.menu)[1].querySelectorAll("[data-mcp-text]")[0].textContent, "New");
  assert.equal(parts.hint.textContent, "named");
  assert.equal(ctx.mcpUI.data().title, "Beach");

  dispatchClick(listeners, listItems(parts.menu)[0].querySelectorAll("[data-mcp-call]")[0]);
  await flush();
  await flush();
  assert.equal(calls.some((call) => call.name === "add_to_list"), true);
  assert.equal(listItems(parts.menu).length, 3);
  assert.equal(listItems(parts.menu)[2].querySelectorAll("[data-mcp-text]")[0].textContent, "Added");
  assert.equal(ctx.mcpUI.data().title, "Beach");
});

test("a menu moved after the first render still paints on the next result", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists");
  picker.appendChild(parts.menu);
  const title = textNode("title", "Beach");
  const calls = [];
  const listeners = {};
  let lists = [{ id: "one", name: "Saved" }];
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: { list_lists: "list_lists", create_list: "create_list" },
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "list_lists") {
        return { ok: true, data: { records: lists.map((item) => ({ id: item.id, name: item.name })) } };
      }
      return {
        ok: true,
        data: { records: [{ id: "one", name: "Saved" }, { id: "two", name: "Moved" }] }
      };
    }
  });
  loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  assert.equal(listItems(parts.menu).length, 1);
  windowLike.document.body.appendChild(parts.menu);
  assert.equal(listItems(picker).length, 0);
  assert.equal(listItems(parts.menu).length, 1);
  dispatchClick(listeners, parts.create);
  await flush();
  await flush();
  assert.equal(calls[1].name, "create_list");
  assert.equal(listItems(picker).length, 0);
  assert.equal(listItems(parts.menu).length, 2);
  assert.equal(listItems(parts.menu)[1].querySelectorAll("[data-mcp-text]")[0].textContent, "Moved");
});

test("two named regions never cross-bind list templates", async () => {
  const listsPicker = createElement("div");
  listsPicker.setAttribute("data-mcp-load", "list_lists");
  listsPicker.setAttribute("data-mcp-region", "lists");
  listsPicker.setAttribute("data-mcp-args", "{}");
  const otherPicker = createElement("div");
  otherPicker.setAttribute("data-mcp-load", "other_lists");
  otherPicker.setAttribute("data-mcp-region", "other");
  otherPicker.setAttribute("data-mcp-args", "{}");
  const lists = listMenu("lists");
  const other = listMenu("other");
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: { list_lists: "list_lists", other_lists: "other_lists" },
      data: { id: "proj-1", title: "Beach" }
    },
    [listsPicker, otherPicker]
  );
  windowLike.document.body.appendChild(lists.menu);
  windowLike.document.body.appendChild(other.menu);
  attachMockHost(windowLike, {
    onToolCall(params) {
      if (params.name === "list_lists") {
        return { ok: true, data: { records: [{ id: "one", name: "Lists" }] } };
      }
      return { ok: true, data: { records: [{ id: "two", name: "Other" }] } };
    }
  });
  loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  assert.equal(listItems(lists.menu).length, 1);
  assert.equal(listItems(lists.menu)[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Lists");
  assert.equal(listItems(other.menu).length, 1);
  assert.equal(listItems(other.menu)[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Other");
});

function listPickerActions() {
  return {
    list_lists: "list_lists",
    create_list: "create_list",
    add_to_list: "add_to_list",
    remove_from_list: "remove_from_list"
  };
}

function listButton(row) {
  return row.querySelectorAll("[data-mcp-call]")[0];
}

function listRecord(item) {
  const row = { id: item.id, name: item.name };
  if (!Object.prototype.hasOwnProperty.call(item, "contains")) return row;
  row.contains = item.contains;
  return row;
}

async function startListPicker(options) {
  options = options || {};
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists", options.menu);
  if (options.inside) picker.appendChild(parts.menu);
  const title = textNode("title", "Beach");
  const calls = [];
  const listeners = {};
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: listPickerActions(),
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  if (!options.inside) windowLike.document.body.appendChild(parts.menu);
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      return options.onToolCall(params, calls);
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  return { picker, parts, title, calls, listeners, windowLike, ctx };
}

test("a records template in a mixed menu stays stacked while a dedicated host keeps its layout", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists");
  const divider = createElement("hr");
  parts.menu.insertBefore(divider, parts.form);
  const dedicated = createElement("div");
  dedicated.appendChild(recordsRowTemplate());
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: listPickerActions(),
      data: { id: "proj-1", title: "Beach" }
    },
    [picker, dedicated]
  );
  windowLike.document.body.appendChild(parts.menu);
  attachMockHost(windowLike, {
    onToolCall() {
      return {
        ok: true,
        data: {
          records: [
            { id: "one", name: "Saved", contains: false },
            { id: "two", name: "Later", contains: false }
          ]
        }
      };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  ctx.mcpUI.applyData({
    id: "proj-1",
    title: "Beach",
    records: [
      { id: "one", name: "Saved" },
      { id: "two", name: "Later" }
    ]
  });
  assert.equal(listItems(parts.menu).length, 2);
  assert.equal(parts.menu.getAttribute("data-mcp-list-layout"), null);
  assert.equal(listItems(dedicated).length, 2);
  assert.equal(dedicated.getAttribute("data-mcp-list-layout"), "row");
  assert.equal(ctx.mcpUI.data().title, "Beach");
});

test("list_lists contains sets pressed and the next click removes", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists", { refresh: false });
  const title = textNode("title", "Beach");
  const calls = [];
  const listeners = {};
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: listPickerActions(),
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  windowLike.document.body.appendChild(parts.menu);
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "list_lists") {
        return {
          ok: true,
          data: {
            title: "Gone",
            records: [
              { id: "one", name: "Saved", contains: true },
              { id: "two", name: "Later", contains: false }
            ]
          }
        };
      }
      return { ok: true, data: { list_id: params.arguments.list_id, contains: false } };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  const rows = listItems(parts.menu);
  assert.equal(listButton(rows[0]).getAttribute("data-mcp-pressed"), "true");
  assert.equal(listButton(rows[1]).getAttribute("aria-pressed"), "false");
  dispatchClick(listeners, listButton(rows[0]));
  await flush();
  await flush();
  assert.equal(calls[1].name, "remove_from_list");
  assert.equal(calls[1].arguments.list_id, "one");
  assert.equal(listButton(rows[0]).getAttribute("data-mcp-pressed"), "false");
  assert.equal(ctx.mcpUI.data().title, "Beach");
  assert.equal(title.textContent, "Beach");
});

test("a membership result with contains flips pressed and the next action", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists", { refresh: false });
  const title = textNode("title", "Beach");
  const calls = [];
  const listeners = {};
  let lists = [{ id: "one", name: "Saved", contains: false }];
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: listPickerActions(),
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  windowLike.document.body.appendChild(parts.menu);
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "list_lists") {
        return { ok: true, data: { title: "Gone", records: lists.map((item) => ({ id: item.id, name: item.name, contains: item.contains })) } };
      }
      if (params.name === "add_to_list") {
        return { ok: true, data: { list_id: params.arguments.list_id, contains: true } };
      }
      return { ok: true, data: { list_id: params.arguments.list_id, contains: false } };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  const button = listButton(listItems(parts.menu)[0]);
  assert.equal(button.getAttribute("data-mcp-pressed"), "false");
  dispatchClick(listeners, button);
  await flush();
  await flush();
  assert.equal(calls[1].name, "add_to_list");
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(ctx.mcpUI.data().title, "Beach");
  dispatchClick(listeners, button);
  await flush();
  await flush();
  assert.equal(calls[2].name, "remove_from_list");
  assert.equal(button.getAttribute("data-mcp-pressed"), "false");
  assert.equal(title.textContent, "Beach");
});

test("a membership result without contains leaves pressed and the next action alone", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists", { refresh: false });
  const title = textNode("title", "Beach");
  const calls = [];
  const listeners = {};
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: listPickerActions(),
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  windowLike.document.body.appendChild(parts.menu);
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "list_lists") {
        return {
          ok: true,
          data: { records: [{ id: "one", name: "Saved", contains: true }] }
        };
      }
      return { ok: true, data: { ok: true, list_id: params.arguments.list_id } };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  const button = listButton(listItems(parts.menu)[0]);
  assert.equal(button.getAttribute("data-mcp-pressed"), "true");
  dispatchClick(listeners, button);
  await flush();
  await flush();
  assert.equal(calls[1].name, "remove_from_list");
  assert.equal(button.getAttribute("data-mcp-pressed"), "true");
  assert.equal(button.getAttribute("aria-pressed"), "true");
  dispatchClick(listeners, button);
  await flush();
  await flush();
  assert.equal(calls[2].name, "remove_from_list");
  assert.equal(ctx.mcpUI.data().title, "Beach");
  assert.equal(title.textContent, "Beach");
});

test("contains pressed state still works after the menu moves out of the load node", async () => {
  const picker = createElement("div");
  picker.setAttribute("data-mcp-load", "list_lists");
  picker.setAttribute("data-mcp-region", "lists");
  picker.setAttribute("data-mcp-args", "{}");
  const parts = listMenu("lists");
  picker.appendChild(parts.menu);
  const title = textNode("title", "Beach");
  const calls = [];
  const listeners = {};
  let lists = [{ id: "one", name: "Saved", contains: false }];
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: listPickerActions(),
      data: { id: "proj-1", title: "Beach" }
    },
    [title, picker],
    { listeners }
  );
  attachMockHost(windowLike, {
    onToolCall(params) {
      calls.push(params);
      if (params.name === "list_lists") {
        return { ok: true, data: { title: "Gone", records: lists.map((item) => ({ id: item.id, name: item.name, contains: item.contains })) } };
      }
      if (params.name === "add_to_list") {
        return { ok: true, data: { list_id: params.arguments.list_id, contains: true } };
      }
      return { ok: true, data: { ok: true, list_id: params.arguments.list_id } };
    }
  });
  const ctx = loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  windowLike.document.body.appendChild(parts.menu);
  lists = [{ id: "one", name: "Saved", contains: true }];
  dispatchClick(listeners, listButton(listItems(parts.menu)[0]));
  await flush();
  await flush();
  assert.equal(calls.some((call) => call.name === "add_to_list"), true);
  let button = listButton(listItems(parts.menu)[0]);
  assert.equal(button.getAttribute("data-mcp-pressed"), "true");
  assert.equal(parts.menu.getAttribute("data-mcp-list-layout"), null);
  dispatchClick(listeners, button);
  await flush();
  await flush();
  assert.equal(calls.some((call) => call.name === "remove_from_list"), true);
  button = listButton(listItems(parts.menu)[0]);
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(ctx.mcpUI.data().title, "Beach");
  assert.equal(title.textContent, "Beach");
});

test("a load still paints a records template inside the load node", async () => {
  const region = createElement("ul");
  region.setAttribute("data-mcp-load", "list_lists");
  region.setAttribute("data-mcp-region", "lists");
  region.setAttribute("data-mcp-args", "{}");
  const template = recordsRowTemplate();
  region.appendChild(template);
  const decoy = listMenu("other");
  const windowLike = bindingWindow(
    {
      widgetId: "projects.preview",
      actions: { list_lists: "list_lists" },
      data: { id: "proj-1", title: "Beach" }
    },
    [region]
  );
  windowLike.document.body.appendChild(decoy.menu);
  attachMockHost(windowLike, {
    onToolCall() {
      return { ok: true, data: { records: [{ id: "one", name: "Inside" }] } };
    }
  });
  loadEngine(windowLike, { sdk: true });
  await flush();
  await flush();
  assert.equal(listItems(region).length, 1);
  assert.equal(listItems(region)[0].querySelectorAll("[data-mcp-text]")[0].textContent, "Inside");
  assert.equal(listItems(decoy.menu).length, 0);
});

test("refresh keeps pressed when contains is missing or null", async () => {
  const lists = [
    { id: "one", name: "Saved", contains: false },
    { id: "two", name: "Later", contains: false }
  ];
  const widget = await startListPicker({
    onToolCall(params) {
      if (params.name === "list_lists") {
        return { ok: true, data: { records: lists.map(listRecord) } };
      }
      const item = lists.find((row) => row.id === params.arguments.list_id);
      if (item) {
        delete item.contains;
        if (item.id === "two") item.contains = null;
      }
      return { ok: true, data: { list_id: params.arguments.list_id, contains: true } };
    }
  });
  dispatchClick(widget.listeners, listButton(listItems(widget.parts.menu)[0]));
  await flush();
  await flush();
  dispatchClick(widget.listeners, listButton(listItems(widget.parts.menu)[1]));
  await flush();
  await flush();
  const rows = listItems(widget.parts.menu);
  assert.equal(listButton(rows[0]).getAttribute("data-mcp-pressed"), "true");
  assert.equal(listButton(rows[1]).getAttribute("aria-pressed"), "true");
  assert.equal(widget.ctx.mcpUI.data().title, "Beach");
});

test("refresh with contains false unpresses", async () => {
  const lists = [{ id: "one", name: "Saved", contains: false }];
  const widget = await startListPicker({
    onToolCall(params) {
      if (params.name === "list_lists") {
        return { ok: true, data: { records: lists.map(listRecord) } };
      }
      lists[0].contains = false;
      return { ok: true, data: { list_id: params.arguments.list_id, contains: true } };
    }
  });
  dispatchClick(widget.listeners, listButton(listItems(widget.parts.menu)[0]));
  await flush();
  await flush();
  const button = listButton(listItems(widget.parts.menu)[0]);
  assert.equal(button.getAttribute("data-mcp-pressed"), "false");
  dispatchClick(widget.listeners, button);
  await flush();
  await flush();
  assert.equal(widget.calls.some((call) => call.name === "add_to_list"), true);
  assert.equal(widget.calls.filter((call) => call.name === "add_to_list").length, 2);
});

test("refresh does not carry pressed without an item id", async () => {
  const lists = [{ name: "Saved", contains: true }];
  const widget = await startListPicker({
    menu: { refresh: false },
    onToolCall(params) {
      if (params.name === "list_lists") {
        return { ok: true, data: { records: lists.map((item) => ({ name: item.name, contains: item.contains })) } };
      }
      return { ok: true, data: { ok: true } };
    }
  });
  const refresher = createElement("button");
  refresher.setAttribute("type", "button");
  refresher.setAttribute("data-mcp-call", "create_list");
  refresher.setAttribute("data-mcp-args", "{}");
  refresher.setAttribute("data-mcp-result", "local");
  refresher.setAttribute("data-mcp-refresh", "lists");
  widget.parts.menu.appendChild(refresher);
  assert.equal(listButton(listItems(widget.parts.menu)[0]).getAttribute("data-mcp-pressed"), "true");
  lists[0] = { name: "Saved" };
  dispatchClick(widget.listeners, refresher);
  await flush();
  await flush();
  assert.equal(listButton(listItems(widget.parts.menu)[0]).getAttribute("data-mcp-pressed"), "false");
});

test("refresh keeps pressed in a moved menu when contains is missing", async () => {
  const lists = [{ id: "one", name: "Saved", contains: false }];
  const widget = await startListPicker({
    inside: true,
    onToolCall(params) {
      if (params.name === "list_lists") {
        return { ok: true, data: { records: lists.map(listRecord) } };
      }
      delete lists[0].contains;
      return { ok: true, data: { list_id: params.arguments.list_id, contains: true } };
    }
  });
  widget.windowLike.document.body.appendChild(widget.parts.menu);
  dispatchClick(widget.listeners, listButton(listItems(widget.parts.menu)[0]));
  await flush();
  await flush();
  const button = listButton(listItems(widget.parts.menu)[0]);
  assert.equal(button.getAttribute("data-mcp-pressed"), "true");
  dispatchClick(widget.listeners, button);
  await flush();
  await flush();
  assert.equal(widget.calls.some((call) => call.name === "remove_from_list"), true);
  assert.equal(listButton(listItems(widget.parts.menu)[0]).getAttribute("aria-pressed"), "true");
  assert.equal(widget.title.textContent, "Beach");
});

