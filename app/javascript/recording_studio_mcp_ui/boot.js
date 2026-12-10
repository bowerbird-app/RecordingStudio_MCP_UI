(function (root) {
  "use strict";

  var HTML_ALLOWED = {
    a: true,
    blockquote: true,
    br: true,
    em: true,
    h2: true,
    h3: true,
    h4: true,
    li: true,
    ol: true,
    p: true,
    strong: true,
    ul: true
  };

  var HTML_DROP = {
    applet: true,
    base: true,
    button: true,
    canvas: true,
    embed: true,
    form: true,
    frame: true,
    frameset: true,
    iframe: true,
    input: true,
    link: true,
    math: true,
    meta: true,
    noembed: true,
    noframes: true,
    noscript: true,
    object: true,
    option: true,
    plaintext: true,
    script: true,
    select: true,
    style: true,
    svg: true,
    template: true,
    textarea: true,
    xmp: true
  };

  function blockedKey(key) {
    return key === "__proto__" || key === "constructor" || key === "prototype";
  }

  function ownValue(data, field) {
    if (!field || typeof field !== "string" || !data || typeof data !== "object") return undefined;
    var parts = field.split(".");
    var current = data;
    var i;
    for (i = 0; i < parts.length; i++) {
      var key = parts[i];
      if (!key || blockedKey(key)) return undefined;
      if (!current || typeof current !== "object" || !Object.prototype.hasOwnProperty.call(current, key)) {
        return undefined;
      }
      current = current[key];
    }
    return current;
  }

  function skipped(node) {
    if (!node) return false;
    if (typeof node.closest === "function") return !!node.closest("[data-mcp-skip]");
    var current = node.nodeType === 1 ? node : node.parentNode;
    while (current && current.nodeType === 1) {
      if (current.getAttribute && current.getAttribute("data-mcp-skip") != null) return true;
      current = current.parentNode;
    }
    return false;
  }

  function inForeignList(node, scope) {
    if (!node || node === scope || typeof node.closest !== "function") return false;
    var item = node.closest("[data-mcp-list-item]");
    if (!item || item === scope) return false;
    if (scope && scope.nodeType === 1 && typeof item.contains === "function" && item.contains(scope)) {
      return false;
    }
    return true;
  }

  function collect(scope, attr) {
    var selector = "[" + attr + "]";
    var nodes = [];
    if (!scope) return nodes;
    if (scope.getAttribute && scope.getAttribute(attr) != null) nodes.push(scope);
    if (typeof scope.querySelectorAll !== "function") return nodes;
    Array.prototype.forEach.call(scope.querySelectorAll(selector), function (node) {
      if (!inForeignList(node, scope) && !skipped(node)) nodes.push(node);
    });
    return nodes.filter(function (node) { return !skipped(node); });
  }

  function bindText(scope, data) {
    collect(scope, "data-mcp-text").forEach(function (node) {
      var value = ownValue(data, node.getAttribute("data-mcp-text"));
      if (value != null) node.textContent = value;
    });
  }

  function bindLinks(scope, data) {
    collect(scope, "data-mcp-link-field").forEach(function (node) {
      if (!node.setAttribute) return;
      var value = ownValue(data, node.getAttribute("data-mcp-link-field"));
      if (typeof value === "string") {
        node.setAttribute("data-mcp-link", value);
      } else if (node.removeAttribute) {
        node.removeAttribute("data-mcp-link");
      }
    });
  }

  function eachBound(scope, data, attr, write) {
    collect(scope, attr).forEach(function (node) {
      write(node, ownValue(data, node.getAttribute(attr)));
    });
  }

  function bindSrc(scope, data) {
    eachBound(scope, data, "data-mcp-src-field", function (node, value) {
      try {
        var href = root.mcpUI.httpsUrl(value);
        if (href) {
          if (node.setAttribute) node.setAttribute("src", href);
          else node.src = href;
        } else if (node.removeAttribute) {
          node.removeAttribute("src");
        } else {
          node.src = "";
        }
      } catch (error) {
        return;
      }
    });
  }

  function bindAlt(scope, data) {
    eachBound(scope, data, "data-mcp-alt-field", function (node, value) {
      if (typeof value === "string" && node.setAttribute) node.setAttribute("alt", value);
    });
  }

  function tagNameOf(node) {
    return String(node.tagName || node.nodeName || "").toLowerCase();
  }

  function childList(node) {
    var children = [];
    var child = node && node.firstChild;
    while (child) {
      children.push(child);
      child = child.nextSibling;
    }
    return children;
  }

  function parseHtml(html) {
    if (typeof root.DOMParser === "function") {
      try {
        var doc = new root.DOMParser().parseFromString(html, "text/html");
        if (doc && doc.body) return doc.body;
      } catch (error) {}
    }
    if (!document.createElement) return null;
    var template = document.createElement("template");
    if (!template) return null;
    template.innerHTML = html;
    return template.content || null;
  }

  function appendNode(parent, node) {
    if (!parent || !node) return;
    if (node.nodeType === 11) {
      childList(node).forEach(function (child) {
        parent.appendChild(child);
      });
      return;
    }
    parent.appendChild(node);
  }

  function copySafe(source) {
    if (!source) return null;
    if (source.nodeType === 3) {
      return document.createTextNode(source.nodeValue != null ? source.nodeValue : source.textContent);
    }
    if (source.nodeType !== 1) return null;
    var tag = tagNameOf(source);
    if (HTML_DROP[tag]) return null;
    if (HTML_ALLOWED[tag]) {
      var el = document.createElement(tag);
      if (tag === "a" && source.getAttribute) {
        var href = root.mcpUI.httpsUrl(source.getAttribute("href"));
        if (href && el.setAttribute) {
          el.setAttribute("href", href);
          el.setAttribute("data-mcp-link", "");
        }
      }
      childList(source).forEach(function (child) {
        appendNode(el, copySafe(child));
      });
      return el;
    }
    var fragment = document.createDocumentFragment();
    childList(source).forEach(function (child) {
      appendNode(fragment, copySafe(child));
    });
    return fragment;
  }

  function fillSanitized(node, html) {
    var source = parseHtml(html);
    node.textContent = "";
    if (!source) return;
    childList(source).forEach(function (child) {
      appendNode(node, copySafe(child));
    });
  }

  function bindHtml(scope, data) {
    collect(scope, "data-mcp-html-field").forEach(function (node) {
      var value = ownValue(data, node.getAttribute("data-mcp-html-field"));
      if (typeof value !== "string") return;
      try {
        fillSanitized(node, value);
      } catch (error) {
        return;
      }
    });
  }

  function bindSubtree(scope, data, options) {
    bindLists(scope, data);
    bindText(scope, data);
    bindLinks(scope, data);
    bindSrc(scope, data);
    bindAlt(scope, data);
    bindHtml(scope, data);
    bindPressed(scope, data);
    if ((!options || !options.local) && !inListItem(scope)) bindRemoteRegion(scope, data);
  }

  function regionNameOf(node) {
    if (!node || !node.getAttribute) return "";
    return String(node.getAttribute("data-mcp-region") || "").trim();
  }

  function partBelongsToRegion(node, name) {
    if (!node || !name) return false;
    if (regionNameOf(node) === name) return true;
    if (typeof node.closest !== "function") return false;
    var host = node.closest("[data-mcp-region]");
    return !!(host && regionNameOf(host) === name);
  }

  function coveredBy(seen, node) {
    if (!node) return true;
    var i;
    for (i = 0; i < seen.length; i++) {
      if (seen[i] === node) return true;
      if (seen[i] && typeof seen[i].contains === "function" && seen[i].contains(node)) return true;
    }
    return false;
  }

  function bindRemoteRegion(scope, data) {
    var name = regionNameOf(scope);
    if (!name || !regionToken(name)) return;
    var seen = [scope];
    function take(node) {
      if (!node || node === scope || coveredBy(seen, node)) return;
      if (typeof scope.contains === "function" && scope.contains(node)) return;
      if (!partBelongsToRegion(node, name)) return;
      seen.push(node);
      if (node.getAttribute && node.getAttribute("data-mcp-list-field") != null) {
        try {
          bindList(node, data);
        } catch (error) {
          return;
        }
      }
      if (tagOf(node) === "TEMPLATE") return;
      bindSubtree(node, data, { local: true });
    }
    eachMarked("data-mcp-region", take);
    eachMarked("data-mcp-list-field", take);
    eachMarked("data-mcp-list-empty", take);
    eachMarked("data-mcp-form", take);
  }

  function clearGenerated(template) {
    var parent = template.parentNode;
    if (!parent || typeof parent.removeChild !== "function") return;
    var node = template.nextSibling;
    while (node && node.getAttribute && node.getAttribute("data-mcp-list-item") != null) {
      var next = node.nextSibling;
      parent.removeChild(node);
      node = next;
    }
  }

  function firstElement(fragment) {
    if (!fragment) return null;
    if (fragment.nodeType === 1) return fragment;
    var found = null;
    var extra = false;
    childList(fragment).forEach(function (child) {
      if (child.nodeType !== 1) return;
      if (found || extra) {
        extra = true;
        found = null;
        return;
      }
      found = child;
    });
    return extra ? null : found;
  }

  function materializeItem(template) {
    var source = template.content || template;
    if (!source || typeof source.cloneNode !== "function") return null;
    return firstElement(source.cloneNode(true));
  }

  function inListItem(node) {
    return !!(node && typeof node.closest === "function" && node.closest("[data-mcp-list-item]"));
  }

  function rememberRow(clone, item) {
    if (!clone) return;
    clone._mcpRow = item && typeof item === "object" && !Array.isArray(item) ? item : null;
  }

  function rememberItem(clone, item) {
    clone._mcpItem = item && typeof item === "object" ? item : null;
    if (clone._mcpItem && clone._mcpItem.id != null && clone.setAttribute) {
      clone.setAttribute("data-mcp-item-id", String(clone._mcpItem.id));
    }
  }

  function insertAfter(parent, clone, last) {
    if (typeof parent.insertBefore === "function") {
      parent.insertBefore(clone, last.nextSibling || null);
    } else if (typeof parent.appendChild === "function") {
      parent.appendChild(clone);
    }
  }

  function appendClones(template, parent, items, remember) {
    var last = template;
    var count = 0;
    items.forEach(function (item) {
      var clone = materializeItem(template);
      if (!clone) return;
      if (clone.setAttribute) clone.setAttribute("data-mcp-list-item", "");
      rememberRow(clone, item);
      if (remember) {
        if (clone.removeAttribute) {
          clone.removeAttribute("hidden");
          clone.removeAttribute("data-mcp-list-field");
        }
        rememberItem(clone, item);
      }
      bindSubtree(clone, item && typeof item === "object" ? item : {});
      insertAfter(parent, clone, last);
      last = clone;
      count += 1;
    });
    return count;
  }

  function collectionField(node) {
    return node && node.getAttribute ? node.getAttribute("data-mcp-list-field") : null;
  }

  function isRecordsCollection(template) {
    return collectionField(template) === "records" && !inListItem(template);
  }

  function layoutCount(count) {
    if (count >= 3) return "carousel";
    if (count === 2) return "row";
    if (count === 1) return "single";
    return "empty";
  }

  function collectionOwnChild(node, template) {
    if (!node || node.nodeType !== 1) return true;
    if (node === template) return true;
    if (!node.getAttribute) return false;
    return node.getAttribute("data-mcp-list-item") != null ||
      node.getAttribute("data-mcp-list-empty") != null;
  }

  function collectionOnlyHost(host, template) {
    if (!host) return false;
    var kids = childList(host);
    var i;
    for (i = 0; i < kids.length; i++) {
      if (!collectionOwnChild(kids[i], template)) return false;
    }
    return true;
  }

  function layoutCollection(host, template, count) {
    if (!host || !host.setAttribute) return;
    if (!collectionOnlyHost(host, template)) {
      clearCollectionLayout(host);
      return;
    }
    host.setAttribute("data-mcp-list-layout", layoutCount(count));
  }

  function clearCollectionLayout(host) {
    if (host && host.removeAttribute) host.removeAttribute("data-mcp-list-layout");
  }

  function emptyNodesOf(parent) {
    if (!parent) return [];
    return childList(parent).filter(function (node) {
      return node.nodeType === 1 && node.getAttribute && node.getAttribute("data-mcp-list-empty") != null && !skipped(node);
    });
  }

  function emptyNodesFor(template, parent) {
    var nodes = emptyNodesOf(parent);
    var name = regionNameOf(template);
    if (!name && template && typeof template.closest === "function") {
      name = regionNameOf(template.closest("[data-mcp-region]"));
    }
    if (!name || !regionToken(name) || !document.querySelectorAll) return nodes;
    Array.prototype.forEach.call(document.querySelectorAll("[data-mcp-list-empty]"), function (node) {
      if (skipped(node) || nodes.indexOf(node) !== -1) return;
      if (!partBelongsToRegion(node, name)) return;
      nodes.push(node);
    });
    return nodes;
  }

  function clearEmpty(template, parent) {
    if (!parent) return;
    emptyNodesFor(template, parent).forEach(function (node) {
      var host = node.parentNode || parent;
      if (node._mcpGeneratedEmpty && host && typeof host.removeChild === "function") {
        host.removeChild(node);
        return;
      }
      setHidden(node, true);
    });
  }

  function paintEmpty(template, parent) {
    if (!parent) return;
    var host = emptyNodesFor(template, parent).filter(function (node) {
      return !node._mcpGeneratedEmpty;
    })[0];
    if (host) {
      setHidden(host, false);
      return;
    }
    if (typeof document.createElement !== "function") return;
    var empty = document.createElement("p");
    empty._mcpGeneratedEmpty = true;
    if (empty.setAttribute) empty.setAttribute("data-mcp-list-empty", "");
    empty.textContent = "Nothing here yet.";
    if (typeof parent.appendChild === "function") parent.appendChild(empty);
  }

  function setHidden(node, hidden) {
    if (!node) return;
    if (hidden) {
      if (node.setAttribute) node.setAttribute("hidden", "");
    } else if (node.removeAttribute) {
      node.removeAttribute("hidden");
    }
  }

  function generatedRows(template) {
    var rows = [];
    var node = template ? template.nextSibling : null;
    while (node && node.getAttribute && node.getAttribute("data-mcp-list-item") != null) {
      rows.push(node);
      node = node.nextSibling;
    }
    return rows;
  }

  function rowItemId(row) {
    var item = row && (row._mcpItem || row._mcpRow);
    if (item && typeof item === "object" && !Array.isArray(item) && item.id != null && String(item.id) !== "") {
      return String(item.id);
    }
    if (row && row.getAttribute) {
      var marked = row.getAttribute("data-mcp-item-id");
      if (marked) return marked;
    }
    return "";
  }

  function snapshotPressed(template) {
    var remembered = {};
    generatedRows(template).forEach(function (row) {
      var id = rowItemId(row);
      if (!id) return;
      var states = {};
      collect(row, "data-mcp-pressed-path").forEach(function (node) {
        var path = pressedPath(node);
        if (!path) return;
        states[path] = pressedOn(node);
      });
      remembered[id] = states;
    });
    return remembered;
  }

  function restorePressedRows(template, remembered) {
    if (!remembered) return;
    generatedRows(template).forEach(function (row) {
      var id = rowItemId(row);
      if (!id) return;
      var states = remembered[id];
      if (!states) return;
      var item = row._mcpItem || row._mcpRow || {};
      collect(row, "data-mcp-pressed-path").forEach(function (node) {
        var path = pressedPath(node);
        if (!path || !Object.prototype.hasOwnProperty.call(states, path)) return;
        if (booleanAt(item, path) === true || booleanAt(item, path) === false) return;
        applyPressed(node, states[path]);
      });
    });
  }

  function bindList(template, data) {
    var parent = template.parentNode;
    if (!parent) return;
    var records = isRecordsCollection(template);
    var remembered = snapshotPressed(template);
    clearGenerated(template);
    if (records) clearEmpty(template, parent);
    var items = ownValue(data, collectionField(template));
    if (!Array.isArray(items)) {
      if (records) {
        if (tagNameOf(template) !== "template") setHidden(template, false);
        clearCollectionLayout(parent);
      }
      return;
    }
    if (records && tagNameOf(template) !== "template") setHidden(template, true);
    var count = appendClones(template, parent, items, records);
    restorePressedRows(template, remembered);
    if (records) {
      layoutCollection(parent, template, count);
      if (count === 0) paintEmpty(template, parent);
    }
  }

  function bindLists(scope, data) {
    collect(scope, "data-mcp-list-field").forEach(function (template) {
      if (template === scope) return;
      try {
        bindList(template, data);
      } catch (error) {
        return;
      }
    });
  }

  function paint(data) {
    bindSubtree(document, data);
    restoreRegions();
    syncPressedClasses(document);
    syncPressedAny();
  }

  function eachMarked(attr, visit) {
    if (!document.querySelectorAll) return;
    Array.prototype.forEach.call(document.querySelectorAll("[" + attr + "]"), function (node) {
      if (skipped(node)) return;
      visit(node);
    });
  }

  function restoreRegions() {
    var seen = [];
    function visit(node) {
      if (!node || seen.indexOf(node) !== -1) return;
      seen.push(node);
      if (node._mcpRegionData) bindSubtree(node, node._mcpRegionData);
    }
    eachMarked("data-mcp-load", visit);
    eachMarked("data-mcp-region", visit);
  }

  function urlFromLinkNode(node) {
    var explicit = node.getAttribute("data-mcp-link");
    if (explicit) return explicit;
    var tag = String(node.tagName || node.nodeName || "").toUpperCase();
    if (tag === "A") return node.getAttribute("href") || "";
    return "";
  }

  function tagOf(node) {
    return String((node && (node.tagName || node.nodeName)) || "").toUpperCase();
  }

  function isForm(node) {
    return tagOf(node) === "FORM";
  }

  function writeOptional(node, name, value) {
    if (value == null) node.removeAttribute(name);
    else node.setAttribute(name, value);
  }

  function setControlDisabled(node, disabled) {
    node.disabled = !!disabled;
    if (disabled) node.setAttribute("disabled", "disabled");
    else node.removeAttribute("disabled");
  }

  function readNamedArgs(node, name) {
    if (!node || !node.getAttribute) return null;
    var raw = node.getAttribute(name);
    if (raw == null || String(raw).trim() === "") return {};
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return null;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    var keys = Object.keys(parsed);
    var i;
    for (i = 0; i < keys.length; i++) {
      if (keys[i] === "__proto__" || keys[i] === "constructor" || keys[i] === "prototype") return null;
    }
    return parsed;
  }

  function readCallArgs(node) {
    return readNamedArgs(node, "data-mcp-args");
  }

  var ARG_REF = /^\$((record|item)(?:\.[A-Za-z_][A-Za-z0-9_]*)+)$/;

  function currentRecord() {
    if (!root.mcpUI || typeof root.mcpUI.data !== "function") return null;
    var data = root.mcpUI.data();
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return data;
  }

  function currentItem(node) {
    if (!node || typeof node.closest !== "function") return null;
    var row = node.closest("[data-mcp-list-item]");
    if (!row) return null;
    var item = row._mcpRow || row._mcpItem;
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    return item;
  }

  function jsonCopy(value) {
    if (value === null) return null;
    var kind = typeof value;
    if (kind === "string" || kind === "boolean") return value;
    if (kind === "number") return Number.isFinite(value) ? value : undefined;
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      return undefined;
    }
  }

  var ARG_SKIP = {};

  function resolveCallArgs(node, parsed, omitMissing) {
    var missing = false;
    function walk(value) {
      if (typeof value === "string") {
        var match = ARG_REF.exec(value);
        if (!match) return value;
        var spec = match[1];
        var dot = spec.indexOf(".");
        var source = spec.slice(0, dot) === "record" ? currentRecord() : currentItem(node);
        var found = source ? ownValue(source, spec.slice(dot + 1)) : undefined;
        if (found === undefined) {
          if (omitMissing) return ARG_SKIP;
          missing = true;
          return null;
        }
        var copied = jsonCopy(found);
        if (copied === undefined) {
          if (omitMissing) return ARG_SKIP;
          missing = true;
          return null;
        }
        return copied;
      }
      if (Array.isArray(value)) {
        var items = [];
        var i;
        for (i = 0; i < value.length; i++) {
          var item = walk(value[i]);
          if (item === ARG_SKIP) continue;
          items.push(item);
        }
        return items;
      }
      if (value && typeof value === "object") {
        var out = Object.create(null);
        var keys = Object.keys(value);
        var j;
        for (j = 0; j < keys.length; j++) {
          var next = walk(value[keys[j]]);
          if (next === ARG_SKIP) continue;
          out[keys[j]] = next;
        }
        return out;
      }
      return value;
    }
    var resolved = walk(parsed);
    if (resolved === ARG_SKIP) return omitMissing ? Object.create(null) : null;
    return missing ? null : resolved;
  }

  function resultMode(node) {
    if (!node || !node.getAttribute) return "replace";
    var raw = node.getAttribute("data-mcp-result");
    if (raw == null) return "replace";
    var mode = String(raw).trim();
    return mode || "replace";
  }

  function regionToken(mode) {
    return /^[A-Za-z][A-Za-z0-9_-]*$/.test(mode);
  }

  function regionNamed(name) {
    if (!document.querySelectorAll) return null;
    var nodes = document.querySelectorAll("[data-mcp-region]");
    var i;
    for (i = 0; i < nodes.length; i++) {
      if (skipped(nodes[i])) continue;
      if (nodes[i].getAttribute("data-mcp-region") === name) return nodes[i];
    }
    return null;
  }

  function recordFromPayload(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    var record = payload.data;
    if (record && typeof record === "object" && !Array.isArray(record)) return record;
    return payload;
  }

  function booleanAt(source, path) {
    if (!path || typeof path !== "string") return null;
    var value = ownValue(source, path);
    return typeof value === "boolean" ? value : null;
  }

  function pressedPath(node) {
    if (!node || !node.getAttribute) return "";
    var path = node.getAttribute("data-mcp-pressed-path");
    if (path == null) return "";
    return String(path).trim();
  }

  function pressedFrom(payload, node) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    var path = pressedPath(node);
    var record = payload.data;
    if (path) {
      var fromData = booleanAt(record, path);
      if (fromData === true || fromData === false) return fromData;
      return booleanAt(payload, path);
    }
    if (record && typeof record === "object" && !Array.isArray(record) &&
        Object.prototype.hasOwnProperty.call(record, "pressed") && typeof record.pressed === "boolean") {
      return record.pressed;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "pressed") && typeof payload.pressed === "boolean") {
      return payload.pressed;
    }
    return null;
  }

  function bindPressed(scope, data) {
    collect(scope, "data-mcp-pressed-path").forEach(function (node) {
      var pressed = booleanAt(data, pressedPath(node));
      if (pressed === true || pressed === false) applyPressed(node, pressed);
    });
  }

  function i18nText(path, fallback) {
    var cfg = root.mcpUI && typeof root.mcpUI.config === "function" ? root.mcpUI.config() : null;
    var node = cfg && cfg.i18n;
    var parts = String(path || "").split(".");
    var i;
    for (i = 0; i < parts.length && node; i += 1) node = node[parts[i]];
    return typeof node === "string" ? node : fallback;
  }

  function callMessage(key, fallback) {
    return i18nText("calls." + key, fallback);
  }

  function statusNode() {
    if (!document.querySelectorAll) return null;
    var nodes = document.querySelectorAll("[data-mcp-status]");
    return nodes && nodes.length ? nodes[0] : null;
  }

  function callErrorNode() {
    if (!document.querySelectorAll) return null;
    var nodes = document.querySelectorAll("[data-mcp-call-error]");
    return nodes && nodes.length ? nodes[0] : null;
  }

  function placeCallError(node, source) {
    if (source && tagOf(source) === "FORM" && typeof source.appendChild === "function") {
      source.appendChild(node);
      return;
    }
    if (source && source.parentNode && typeof source.parentNode.insertBefore === "function") {
      source.parentNode.insertBefore(node, source.nextSibling || null);
      return;
    }
    var rootEl = document.getElementById && document.getElementById("mcp-ui-root");
    if (rootEl && typeof rootEl.appendChild === "function") rootEl.appendChild(node);
  }

  function ensureCallError(source) {
    var existing = callErrorNode();
    if (existing) return existing;
    if (typeof document.createElement !== "function") return null;
    var node = document.createElement("p");
    node.setAttribute("data-mcp-call-error", "");
    node.setAttribute("role", "alert");
    if (node.classList && typeof node.classList.add === "function") node.classList.add("mcp-ui-error");
    else node.className = "mcp-ui-error";
    placeCallError(node, source);
    return node.parentNode ? node : null;
  }

  function hideCallError(node) {
    if (!node) return;
    if (node.dataset) node.dataset.kind = "";
    if (node.removeAttribute) node.removeAttribute("data-kind");
    node.textContent = "";
    node.hidden = true;
    if (node.setAttribute) node.setAttribute("hidden", "hidden");
  }

  function showCallError(message, source) {
    var node = statusNode() || ensureCallError(source);
    if (!node) return;
    if (node.dataset) node.dataset.kind = "error";
    node.setAttribute("data-kind", "error");
    node.textContent = message || "";
    node.hidden = false;
    if (node.removeAttribute) node.removeAttribute("hidden");
  }

  function clearCallError() {
    var node = statusNode();
    if (node && node.getAttribute("data-kind") === "error") hideCallError(node);
    hideCallError(callErrorNode());
  }

  function errorText(error) {
    if (error && typeof error.message === "string" && error.message) return error.message;
    if (error && typeof error.error === "string" && error.error) return error.error;
    return callMessage("failed", "That didn't work.");
  }

  function bindPayload(node, payload) {
    var data = recordFromPayload(payload);
    if (!node || !data) return;
    node._mcpRegionData = data;
    bindSubtree(node, data);
  }

  function paintResult(mode, payload) {
    if (mode === "replace" || mode === "local") return;
    bindPayload(regionNamed(mode), payload);
  }

  function writeOwn(source, path, value) {
    if (!source || typeof source !== "object" || Array.isArray(source) || !path) return;
    var parts = String(path).split(".");
    var current = source;
    var i;
    for (i = 0; i < parts.length - 1; i++) {
      var key = parts[i];
      if (!key || blockedKey(key) || !current || typeof current !== "object" ||
          !Object.prototype.hasOwnProperty.call(current, key)) return;
      current = current[key];
    }
    var leaf = parts[parts.length - 1];
    if (!leaf || blockedKey(leaf) || !current || typeof current !== "object" || Array.isArray(current)) return;
    current[leaf] = value;
  }

  var PRESSED_CLASS_TOKEN = /^[A-Za-z_][A-Za-z0-9_-]*$/;

  function pressedOn(node) {
    if (!node || !node.getAttribute) return false;
    return node.getAttribute("data-mcp-pressed") === "true" || node.getAttribute("aria-pressed") === "true";
  }

  function pressedClassTokens(node) {
    if (!node || !node.getAttribute) return [];
    var raw = node.getAttribute("data-mcp-pressed-class");
    if (raw == null) return [];
    return String(raw).trim().split(/\s+/).filter(function (token) {
      return PRESSED_CLASS_TOKEN.test(token);
    });
  }

  function syncPressedClass(node) {
    if (!node || !node.classList) return;
    var tokens = pressedClassTokens(node);
    if (!tokens.length) return;
    var on = pressedOn(node);
    tokens.forEach(function (token) {
      if (on) node.classList.add(token);
      else node.classList.remove(token);
    });
  }

  function syncPressedClasses(scope) {
    if (!scope || typeof scope.querySelectorAll !== "function") return;
    Array.prototype.forEach.call(scope.querySelectorAll("[data-mcp-pressed-class]"), function (node) {
      if (!skipped(node)) syncPressedClass(node);
    });
    if (scope.getAttribute && scope.getAttribute("data-mcp-pressed-class") != null && !skipped(scope)) {
      syncPressedClass(scope);
    }
  }

  function controlsIn(region) {
    var seen = [];
    function add(selector) {
      if (!region.querySelectorAll) return;
      Array.prototype.forEach.call(region.querySelectorAll(selector), function (node) {
        if (node !== region && !skipped(node) && seen.indexOf(node) === -1) seen.push(node);
      });
    }
    add("[data-mcp-pressed]");
    add("[aria-pressed]");
    return seen;
  }

  function syncPressedAny() {
    eachMarked("data-mcp-pressed-any", function (node) {
      var token = String(node.getAttribute("data-mcp-pressed-any") || "").trim();
      if (!regionToken(token)) return;
      var region = regionNamed(token);
      var pressed = false;
      if (region) {
        controlsIn(region).forEach(function (control) {
          if (control !== node && pressedOn(control)) pressed = true;
        });
      }
      applyPressed(node, pressed);
    });
  }

  function pressedCall(button) {
    var name = button.getAttribute("data-mcp-call");
    var argsName = "data-mcp-args";
    if (pressedOn(button)) {
      var pressedName = button.getAttribute("data-mcp-call-pressed");
      if (pressedName != null && String(pressedName).trim() !== "") name = String(pressedName).trim();
      if (button.getAttribute("data-mcp-args-pressed") != null) argsName = "data-mcp-args-pressed";
    }
    return { name: name, argsName: argsName };
  }

  function refreshTokens(node) {
    if (!node || !node.getAttribute) return { ok: true, tokens: [] };
    var raw = node.getAttribute("data-mcp-refresh");
    if (raw == null || String(raw).trim() === "") return { ok: true, tokens: [] };
    var tokens = String(raw).trim().split(/\s+/);
    var i;
    for (i = 0; i < tokens.length; i++) {
      if (!regionToken(tokens[i])) {
        showCallError(callMessage("bad_target", "That result target is not valid."));
        return { ok: false, tokens: [] };
      }
    }
    return { ok: true, tokens: tokens };
  }

  function loadMatches(node, token) {
    if (!node || !node.getAttribute || node.getAttribute("data-mcp-load") == null) return false;
    if (node.getAttribute("data-mcp-region") === token) return true;
    var painted = node.getAttribute("data-mcp-result");
    if (painted != null && String(painted).trim() === token) return true;
    if (typeof node.closest === "function") {
      var region = node.closest("[data-mcp-region]");
      if (region && region !== node && region.getAttribute("data-mcp-region") === token) return true;
    }
    return false;
  }

  function refreshLoads(tokens) {
    if (!tokens || !tokens.length || !document.querySelectorAll) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-mcp-load]"), function (node) {
      var i;
      for (i = 0; i < tokens.length; i++) {
        if (!loadMatches(node, tokens[i])) continue;
        node._mcpLoaded = false;
        node._mcpLoadMissed = false;
        runLoad(node);
        return;
      }
    });
  }

  function applyPressed(button, pressed) {
    var text = pressed ? "true" : "false";
    button.setAttribute("data-mcp-pressed", text);
    button.setAttribute("aria-pressed", text);
    syncPressedClass(button);
  }

  function formFor(token) {
    if (!token || !document.querySelectorAll) return null;
    var nodes = document.querySelectorAll("[data-mcp-form]");
    var i;
    for (i = 0; i < nodes.length; i++) {
      if (skipped(nodes[i]) || !isForm(nodes[i])) continue;
      if (nodes[i].getAttribute("data-mcp-form") === token) return nodes[i];
    }
    return null;
  }

  function reveal(form) {
    form.hidden = false;
    if (form.removeAttribute) form.removeAttribute("hidden");
  }

  var fullscreenForms = [];

  function rememberFullscreenForm(form) {
    if (!form) return;
    var i;
    for (i = 0; i < fullscreenForms.length; i++) {
      if (fullscreenForms[i] === form) return;
    }
    fullscreenForms.push(form);
  }

  function forgetFullscreenForm(form) {
    var i;
    for (i = fullscreenForms.length - 1; i >= 0; i--) {
      if (fullscreenForms[i] === form) fullscreenForms.splice(i, 1);
    }
  }

  function conceal(form) {
    if (!form) return;
    form.hidden = true;
    if (form.setAttribute) form.setAttribute("hidden", "hidden");
    forgetFullscreenForm(form);
  }

  function returnInlineIfFullscreen() {
    if (!root.mcpUI || typeof root.mcpUI.displayMode !== "function") return;
    if (root.mcpUI.displayMode() !== "fullscreen") return;
    if (typeof root.mcpUI.requestDisplayMode === "function") {
      root.mcpUI.requestDisplayMode("inline");
    }
  }

  function closeForm(form) {
    conceal(form);
    returnInlineIfFullscreen();
  }

  function hideFullscreenForms() {
    var forms = fullscreenForms.slice();
    var i;
    for (i = 0; i < forms.length; i++) conceal(forms[i]);
  }

  function formControls(form) {
    var buttons = form.querySelectorAll ? form.querySelectorAll("button") : [];
    var inputs = form.querySelectorAll ? form.querySelectorAll("input") : [];
    return Array.prototype.slice.call(buttons).concat(Array.prototype.slice.call(inputs));
  }

  function setFormBusy(form, busy) {
    formControls(form).forEach(function (node) {
      var type = String(node.type || (node.getAttribute && node.getAttribute("type")) || "").toLowerCase();
      if (tagOf(node) === "BUTTON" && type === "") type = "submit";
      if (type !== "submit") return;
      setControlDisabled(node, busy);
    });
  }

  function controlOf(node) {
    var current = node;
    while (current && current.nodeType === 1) {
      var tag = tagOf(current);
      if (tag === "BUTTON" || tag === "INPUT") return current;
      current = current.parentNode;
    }
    return null;
  }

  function submitsForm(node) {
    var control = controlOf(node);
    if (!control) return false;
    var type = String(control.type || (control.getAttribute && control.getAttribute("type")) || "").toLowerCase();
    if (tagOf(control) === "BUTTON") return type === "" || type === "submit";
    return type === "submit";
  }

  function submitForm(form) {
    if (!form || form.getAttribute("data-mcp-form-busy") === "true") return;
    if (!root.mcpUI || typeof root.mcpUI.callTool !== "function") return;
    if (!root.McpEditorController || typeof root.McpEditorController.collect !== "function") return;
    var mode = resultMode(form);
    var target = targetFor(form, mode);
    if (!target.ok) return;
    var refresh = refreshTokens(form);
    if (!refresh.ok) return;
    var resolved = resolveCallArgs(form, root.McpEditorController.collect(form), true);
    if (resolved == null) {
      showCallError(callMessage("missing_field", "That field is missing."), form);
      return;
    }
    form.setAttribute("data-mcp-form-busy", "true");
    setFormBusy(form, true);
    clearCallError();
    var tool = form.getAttribute("data-mcp-form");
    root.mcpUI.callTool(tool, resolved, {
      applyRecord: mode === "replace"
    }).then(function (payload) {
      if (mode !== "replace") paintResult(mode, payload);
      refreshLoads(refresh.tokens);
      resetFormOnSuccess(form);
      closeFormOnSuccess(form);
      emitFormCall(form, "mcp-ui:form-success", { tool: tool, result: payload });
    }).catch(function (error) {
      showCallError(errorText(error), form);
      emitFormCall(form, "mcp-ui:form-error", { tool: tool, error: error });
    }).then(function () {
      form.removeAttribute("data-mcp-form-busy");
      setFormBusy(form, false);
    });
  }

  function emitFormCall(form, type, detail) {
    if (!form || typeof form.dispatchEvent !== "function") return;
    var EventCtor = root.CustomEvent;
    if (typeof EventCtor !== "function") return;
    form.dispatchEvent(new EventCtor(type, { bubbles: true, detail: detail }));
  }

  function resetFormOnSuccess(form) {
    if (!form || form.getAttribute("data-mcp-reset-on-success") == null) return;
    if (typeof form.reset === "function") form.reset();
    if (typeof form.closest !== "function") return;
    var details = form.closest("details");
    if (details) details.open = false;
  }

  function closeFormOnSuccess(form) {
    if (!form || form.getAttribute("data-mcp-close-on-success") == null) return;
    closeForm(form);
  }

  function restorePressed(button, pressed, aria) {
    writeOptional(button, "data-mcp-pressed", pressed);
    writeOptional(button, "aria-pressed", aria);
    syncPressedClass(button);
  }

  function targetFor(node, mode) {
    if (mode === "local") return { ok: true, node: null };
    if (mode === "replace") return { ok: true, node: node };
    if (!regionToken(mode)) {
      showCallError(callMessage("bad_target", "That result target is not valid."), node);
      return { ok: false };
    }
    var region = regionNamed(mode);
    if (!region) {
      showCallError(callMessage("missing_spot", "That spot is missing."), node);
      return { ok: false };
    }
    return { ok: true, node: region };
  }

  function callButton(button) {
    if (!button || button.disabled || button.getAttribute("data-mcp-call-busy") === "true") return;
    if (!root.mcpUI || typeof root.mcpUI.callTool !== "function") return;
    var mode = resultMode(button);
    var target = targetFor(button, mode);
    if (!target.ok) return;
    var refresh = refreshTokens(button);
    if (!refresh.ok) return;
    var spec = pressedCall(button);
    var args = readNamedArgs(button, spec.argsName);
    if (args == null) return;
    var resolved = resolveCallArgs(button, args);
    if (resolved == null) {
      showCallError(callMessage("missing_field", "That field is missing."), button);
      return;
    }
    var priorPressed = button.getAttribute("data-mcp-pressed");
    var priorAria = button.getAttribute("aria-pressed");
    button.setAttribute("data-mcp-call-busy", "true");
    setControlDisabled(button, true);
    clearCallError();
    root.mcpUI.callTool(spec.name, resolved, {
      applyRecord: mode === "replace"
    }).then(function (payload) {
      var pressed = pressedFrom(payload, button);
      if (pressed === true || pressed === false) {
        applyPressed(button, pressed);
        var path = pressedPath(button);
        if (path) writeOwn(currentItem(button), path, pressed);
      } else restorePressed(button, priorPressed, priorAria);
      if (mode !== "replace") paintResult(mode, payload);
      refreshLoads(refresh.tokens);
      syncPressedAny();
    }).catch(function (error) {
      restorePressed(button, priorPressed, priorAria);
      syncPressedAny();
      showCallError(errorText(error), button);
    }).then(function () {
      button.removeAttribute("data-mcp-call-busy");
      setControlDisabled(button, false);
    });
  }

  function runLoad(node) {
    if (!node || skipped(node) || node._mcpLoaded || tagOf(node) === "TEMPLATE") return;
    if (!root.mcpUI || typeof root.mcpUI.callTool !== "function") return;
    var mode = resultMode(node);
    var target = targetFor(node, mode);
    if (!target.ok) return;
    var args = readCallArgs(node);
    if (args == null) return;
    var resolved = resolveCallArgs(node, args);
    if (resolved == null) {
      showCallError(callMessage("missing_field", "That field is missing."), node);
      node._mcpLoadMissed = true;
      return;
    }
    node._mcpLoaded = true;
    clearCallError();
    root.mcpUI.callTool(node.getAttribute("data-mcp-load"), resolved, { applyRecord: false }).then(function (payload) {
      var host = mode === "replace" ? node : target.node;
      if (host) bindPayload(host, payload);
      var pressed = pressedFrom(payload, node);
      if (pressed === true || pressed === false) applyPressed(node, pressed);
      syncPressedAny();
    }).catch(function (error) {
      showCallError(errorText(error), node);
    });
  }

  function runPendingLoads() {
    if (!document.querySelectorAll) return;
    var nodes = document.querySelectorAll("[data-mcp-load]");
    Array.prototype.forEach.call(nodes, runLoad);
  }

  function openForm(opener) {
    var token = opener.getAttribute("data-mcp-form") || "";
    var form = formFor(token);
    if (!form || !root.mcpUI) return;
    var request = typeof root.mcpUI.requestDisplayMode === "function"
      ? root.mcpUI.requestDisplayMode("fullscreen")
      : Promise.resolve({ mode: "inline" });
    Promise.resolve(request).then(function (result) {
      reveal(form);
      if (!result || result.mode !== "fullscreen") return;
      rememberFullscreenForm(form);
      if (typeof root.mcpUI.displayMode === "function" && root.mcpUI.displayMode() === "inline") {
        conceal(form);
      }
    }).catch(function () {
      reveal(form);
    });
  }

  function onWidgetClick(event) {
    var target = event && event.target;
    if (!target || typeof target.closest !== "function") return;
    if (skipped(target)) return;
    var link = target.closest("[data-mcp-link]");
    if (link) {
      if (!root.mcpUI || typeof root.mcpUI.openLink !== "function") return;
      if (event.preventDefault) event.preventDefault();
      root.mcpUI.openLink(urlFromLinkNode(link)).catch(function () {
        return null;
      });
      return;
    }
    var call = target.closest("[data-mcp-call]");
    if (call) {
      if (event.preventDefault) event.preventDefault();
      callButton(call);
      return;
    }
    var closer = target.closest("[data-mcp-form-close]");
    if (closer) {
      if (event.preventDefault) event.preventDefault();
      closeForm(formFor(closer.getAttribute("data-mcp-form-close")));
      return;
    }
    var marked = target.closest("[data-mcp-form]");
    if (marked && isForm(marked)) {
      if (submitsForm(target)) {
        if (event.preventDefault) event.preventDefault();
        submitForm(marked);
      }
      return;
    }
    if (marked) {
      if (event.preventDefault) event.preventDefault();
      openForm(marked);
      return;
    }
    var expand = target.closest("[data-mcp-expand]");
    if (!expand || !root.mcpUI || typeof root.mcpUI.requestDisplayMode !== "function") return;
    if (event.preventDefault) event.preventDefault();
    if (expandPending) return;
    expandToFullscreen(collectionItemFrom(expand));
  }

  function onWidgetKeyDown(event) {
    if (!event || event.key !== "Enter") return;
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    if (skipped(target)) return;
    if (tagOf(target) === "TEXTAREA" || submitsForm(target)) return;
    var form = target.closest("[data-mcp-form]");
    if (!form || !isForm(form)) return;
    if (event.preventDefault) event.preventDefault();
    submitForm(form);
  }

  function onWidgetSubmit(event) {
    var form = event && event.target;
    if (!form || typeof form.getAttribute !== "function") return;
    if (skipped(form)) return;
    if (form.getAttribute("data-mcp-form") == null || !isForm(form)) return;
    if (event.preventDefault) event.preventDefault();
    submitForm(form);
  }

  function collectionItemFrom(expand) {
    var node = expand.closest("[data-mcp-list-item]");
    if (!node) return null;
    var parent = node.parentNode;
    if (parent && typeof parent.closest === "function" && parent.closest("[data-mcp-list-item]")) {
      return null;
    }
    var item = node._mcpItem;
    return item && typeof item === "object" ? item : null;
  }

  var expandToken = 0;
  var expandPending = false;
  var expandCancelled = false;
  var collectionData = null;
  var expandedFromCollection = false;

  function applyCollectionData() {
    if (!collectionData || typeof root.mcpUI.applyData !== "function") return;
    root.mcpUI.applyData(collectionData);
  }

  function restoreCollection() {
    if (expandPending) {
      expandCancelled = true;
    }
    if (!expandedFromCollection || !collectionData) return;
    expandedFromCollection = false;
    applyCollectionData();
  }

  function settleExpand(token) {
    if (token !== expandToken) return;
    expandPending = false;
  }

  function reapplyCollectionIfStale(token) {
    if (!expandCancelled && token === expandToken) return;
    applyCollectionData();
  }

  function expandToFullscreen(item) {
    if (expandPending) return;
    expandPending = true;
    expandCancelled = false;
    var token = (expandToken += 1);
    var show = Promise.resolve();
    if (item) {
      collectionData = typeof root.mcpUI.data === "function" ? root.mcpUI.data() : null;
      expandedFromCollection = true;
      show = root.mcpUI.execute("show", { id: item.id }).then(function (result) {
        reapplyCollectionIfStale(token);
        return result;
      }).catch(function () {
        reapplyCollectionIfStale(token);
        var stale = expandCancelled || token !== expandToken;
        settleExpand(token);
        if (stale) return;
        if (typeof root.mcpUI.applyData === "function") root.mcpUI.applyData(item);
      });
    }
    var mode = root.mcpUI.requestDisplayMode("fullscreen");
    Promise.all([ show, mode ]).then(function (results) {
      if (token !== expandToken) return;
      var applied = results[1];
      if (!applied || applied.mode !== "fullscreen") restoreCollection();
    }).catch(function () {
      return null;
    }).then(function () {
      settleExpand(token);
    });
  }

  var readySent = false;

  function signalReady() {
    if (readySent || !root.mcpUI) return;
    readySent = true;
    if (document.documentElement && typeof document.documentElement.setAttribute === "function") {
      document.documentElement.setAttribute("data-mcp-ui-ready", "");
    }
    var EventCtor = root.CustomEvent;
    if (typeof document.dispatchEvent === "function" && typeof EventCtor === "function") {
      document.dispatchEvent(new EventCtor("mcp-ui:ready"));
    }
  }

  function boot() {
    if (!root.mcpUI) return;
    var loadsReady = false;
    if (document.addEventListener) {
      document.addEventListener("click", onWidgetClick);
      document.addEventListener("keydown", onWidgetKeyDown);
      document.addEventListener("submit", onWidgetSubmit);
    }
    root.mcpUI.onData(function (data) {
      paint(data);
      if (loadsReady) runPendingLoads();
    });
    if (typeof root.mcpUI.onDisplayMode === "function") {
      root.mcpUI.onDisplayMode(function (mode) {
        if (mode === "inline") {
          hideFullscreenForms();
          restoreCollection();
        }
      });
    }
    root.mcpUI.start().then(function () {
      loadsReady = true;
      paint(root.mcpUI.data());
      runPendingLoads();
      var roots = document.querySelectorAll("[data-controller~='mcp-editor']");
      Array.prototype.forEach.call(roots, function (node) {
        if (skipped(node)) return;
        if (root.McpEditorController) root.McpEditorController.connect(node);
      });
      signalReady();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
