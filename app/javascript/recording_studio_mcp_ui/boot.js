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
      if (!inForeignList(node, scope)) nodes.push(node);
    });
    return nodes;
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

  function bindSubtree(scope, data) {
    bindLists(scope, data);
    bindText(scope, data);
    bindLinks(scope, data);
    bindSrc(scope, data);
    bindAlt(scope, data);
    bindHtml(scope, data);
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
    var child = fragment.firstChild;
    var found = null;
    while (child) {
      if (child.nodeType === 1) {
        if (found) return null;
        found = child;
      }
      child = child.nextSibling;
    }
    return found;
  }

  function materializeItem(template) {
    var source = template.content || template;
    if (!source || typeof source.cloneNode !== "function") return null;
    return firstElement(source.cloneNode(true));
  }

  function inListItem(node) {
    return !!(node && typeof node.closest === "function" && node.closest("[data-mcp-list-item]"));
  }

  function widgetRoot() {
    return typeof document.getElementById === "function" ? document.getElementById("mcp-ui-root") : null;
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

  function appendClones(template, parent, items) {
    var last = template;
    var count = 0;
    items.forEach(function (item) {
      var clone = materializeItem(template);
      if (!clone) return;
      if (clone.setAttribute) clone.setAttribute("data-mcp-list-item", "");
      if (clone.removeAttribute) clone.removeAttribute("hidden");
      rememberItem(clone, item);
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

  function layoutCollection(host, count) {
    if (!host || !host.setAttribute) return;
    host.setAttribute("data-mcp-list-layout", layoutCount(count));
  }

  function clearCollectionLayout(host) {
    if (host && host.removeAttribute) host.removeAttribute("data-mcp-list-layout");
  }

  function bindList(template, data) {
    var parent = template.parentNode;
    if (!parent) return;
    clearGenerated(template);
    var items = ownValue(data, collectionField(template));
    if (!Array.isArray(items)) {
      if (isRecordsCollection(template)) clearCollectionLayout(parent);
      return;
    }
    var count = appendClones(template, parent, items);
    if (isRecordsCollection(template)) layoutCollection(parent, count);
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

  function hasRecordsTemplate(scope) {
    var found = false;
    collect(scope, "data-mcp-list-field").forEach(function (node) {
      if (found || node === scope) return;
      if (collectionField(node) === "records" && !inListItem(node)) found = true;
    });
    return found;
  }

  function originalChildren(parent) {
    var kids = [];
    var child = parent && parent.firstChild;
    while (child) {
      if (child.nodeType === 1 && (!child.getAttribute || child.getAttribute("data-mcp-list-item") == null)) {
        var tag = tagNameOf(child);
        if (tag !== "script") kids.push(child);
      }
      child = child.nextSibling;
    }
    return kids;
  }

  function setHidden(node, hidden) {
    if (!node) return;
    if (hidden) {
      if (node.setAttribute) node.setAttribute("hidden", "");
    } else if (node.removeAttribute) {
      node.removeAttribute("hidden");
    }
  }

  function bindRootRecords(data) {
    var root = widgetRoot();
    if (!root || hasRecordsTemplate(root)) return;
    var originals = originalChildren(root);
    if (originals.length !== 1) return;
    var prototype = originals[0];
    if (tagNameOf(prototype) === "template") return;
    clearGenerated(prototype);
    var items = ownValue(data, "records");
    if (!Array.isArray(items)) {
      setHidden(prototype, false);
      clearCollectionLayout(root);
      return;
    }
    setHidden(prototype, true);
    layoutCollection(root, appendClones(prototype, root, items));
  }

  function paint(data) {
    bindRootRecords(data);
    bindSubtree(document, data);
  }

  function urlFromLinkNode(node) {
    var explicit = node.getAttribute("data-mcp-link");
    if (explicit) return explicit;
    var tag = String(node.tagName || node.nodeName || "").toUpperCase();
    if (tag === "A") return node.getAttribute("href") || "";
    return "";
  }

  function onWidgetClick(event) {
    var target = event && event.target;
    if (!target || typeof target.closest !== "function") return;
    var link = target.closest("[data-mcp-link]");
    if (link) {
      if (!root.mcpUI || typeof root.mcpUI.openLink !== "function") return;
      if (event.preventDefault) event.preventDefault();
      root.mcpUI.openLink(urlFromLinkNode(link)).catch(function () {
        return null;
      });
      return;
    }
    var expand = target.closest("[data-mcp-expand]");
    if (!expand || !root.mcpUI || typeof root.mcpUI.requestDisplayMode !== "function") return;
    if (event.preventDefault) event.preventDefault();
    expandToFullscreen(collectionItemFrom(expand));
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

  function showActionAlias() {
    var config = root.mcpUI.config && root.mcpUI.config();
    var actions = config && config.actions;
    if (!actions || typeof actions !== "object" || Array.isArray(actions)) return null;
    if (!Object.prototype.hasOwnProperty.call(actions, "show")) return null;
    return typeof actions.show === "string" && actions.show ? "show" : null;
  }

  function expandToFullscreen(item) {
    var next = Promise.resolve();
    if (item) {
      if (showActionAlias() && typeof root.mcpUI.execute === "function") {
        next = root.mcpUI.execute("show", item).catch(function () {
          if (typeof root.mcpUI.applyData === "function") root.mcpUI.applyData(item);
        });
      } else if (typeof root.mcpUI.applyData === "function") {
        root.mcpUI.applyData(item);
      }
    }
    Promise.resolve(next).then(function () {
      return root.mcpUI.requestDisplayMode("fullscreen");
    }).catch(function () {
      return null;
    });
  }

  function boot() {
    if (!root.mcpUI) return;
    if (document.addEventListener) document.addEventListener("click", onWidgetClick);
    root.mcpUI.onData(function (data) {
      paint(data);
    });
    root.mcpUI.start().then(function () {
      paint(root.mcpUI.data());
      var roots = document.querySelectorAll("[data-controller~='mcp-editor']");
      Array.prototype.forEach.call(roots, function (node) {
        if (root.McpEditorController) root.McpEditorController.connect(node);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
