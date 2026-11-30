(function (root) {
  "use strict";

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

  function absoluteHttpsUrl(value) {
    if (typeof value !== "string" || value !== value.trim()) return null;
    if (/[\u0000-\u001F\u007F]/.test(value)) return null;
    if (!/^https:\/\//i.test(value)) return null;
    var url;
    try {
      url = new URL(value);
    } catch (error) {
      return null;
    }
    if (url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.href;
  }

  function insideGeneratedList(node) {
    return !!(node && node.closest && node.closest("[data-mcp-list-item]"));
  }

  function collect(root, attr) {
    var selector = "[" + attr + "]";
    var nodes = [];
    if (!root) return nodes;
    if (root === document) {
      if (typeof document.querySelectorAll !== "function") return nodes;
      Array.prototype.forEach.call(document.querySelectorAll(selector), function (node) {
        if (!insideGeneratedList(node)) nodes.push(node);
      });
      return nodes;
    }
    if (root.getAttribute && root.getAttribute(attr) != null) nodes.push(root);
    if (typeof root.querySelectorAll === "function") {
      Array.prototype.forEach.call(root.querySelectorAll(selector), function (node) {
        nodes.push(node);
      });
    }
    return nodes;
  }

  function bindText(root, data) {
    collect(root, "data-mcp-text").forEach(function (node) {
      var value = ownValue(data, node.getAttribute("data-mcp-text"));
      if (value != null) node.textContent = value;
    });
  }

  function bindLinks(root, data) {
    collect(root, "data-mcp-link-field").forEach(function (node) {
      if (!node.setAttribute) return;
      var value = ownValue(data, node.getAttribute("data-mcp-link-field"));
      if (typeof value === "string") {
        node.setAttribute("data-mcp-link", value);
      } else if (node.removeAttribute) {
        node.removeAttribute("data-mcp-link");
      }
    });
  }

  function bindSrc(root, data) {
    collect(root, "data-mcp-src-field").forEach(function (node) {
      var href = absoluteHttpsUrl(ownValue(data, node.getAttribute("data-mcp-src-field")));
      try {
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

  function bindSubtree(root, data) {
    bindText(root, data);
    bindLinks(root, data);
    bindSrc(root, data);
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

  function bindList(template, data) {
    var parent = template.parentNode;
    if (!parent) return;
    clearGenerated(template);
    var items = ownValue(data, template.getAttribute("data-mcp-list-field"));
    if (!Array.isArray(items)) return;
    var last = template;
    items.forEach(function (item) {
      var clone = materializeItem(template);
      if (!clone) return;
      if (clone.setAttribute) clone.setAttribute("data-mcp-list-item", "");
      bindSubtree(clone, item && typeof item === "object" ? item : {});
      if (typeof parent.insertBefore === "function") {
        parent.insertBefore(clone, last.nextSibling || null);
      } else if (typeof parent.appendChild === "function") {
        parent.appendChild(clone);
      }
      last = clone;
    });
  }

  function bindLists(data) {
    var nodes = document.querySelectorAll("[data-mcp-list-field]");
    Array.prototype.forEach.call(nodes, function (template) {
      if (insideGeneratedList(template)) return;
      try {
        bindList(template, data);
      } catch (error) {
        return;
      }
    });
  }

  function paint(data) {
    bindLists(data);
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
    root.mcpUI.requestDisplayMode("fullscreen").catch(function () {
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
