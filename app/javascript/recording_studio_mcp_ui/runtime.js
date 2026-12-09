(function (root) {
  "use strict";

  var config = {};
  var data = {};
  var dirty = false;
  var listeners = [];
  var displayModeListeners = [];
  var app = null;
  var displayMode = "inline";
  var APP_DISPLAY_MODES = [ "inline", "fullscreen" ];
  var outboundCalls = 0;
  var recentCallKeys = [];
  var RECENT_CALL_KEYS = 8;
  var hostOpenApplied = false;

  function readConfig() {
    var node = document.getElementById("mcp-ui-config");
    if (!node) return {};
    try {
      return JSON.parse(node.textContent || "{}");
    } catch (error) {
      return {};
    }
  }

  function notify(dataChanged) {
    listeners.slice().forEach(function (listener) {
      listener(data, { dirty: dirty, dataChanged: !!dataChanged });
    });
  }

  function setData(next) {
    data = next && typeof next === "object" ? next : {};
    notify(true);
  }

  function textContent(result) {
    var first = result && result.content && result.content[0];
    return first && typeof first.text === "string" ? first.text : "";
  }

  function mcpToolError(result) {
    if (result.structuredContent) return result.structuredContent;
    var text = textContent(result);
    return new Error(text || "Tool call failed");
  }

  function asUserError(error) {
    if (error && typeof error.message === "string" && error.message) {
      return error instanceof Error ? error : new Error(error.message);
    }
    if (error && typeof error.error === "string" && error.error) {
      return new Error(error.error);
    }
    return new Error("That didn't work.");
  }

  function actionMap() {
    var actions = config.actions;
    if (!actions || typeof actions !== "object" || Array.isArray(actions)) return null;
    return actions;
  }

  function toolNameFor(aliasName) {
    var actions = actionMap();
    if (!actions || !Object.prototype.hasOwnProperty.call(actions, aliasName)) return undefined;
    var name = actions[aliasName];
    if (typeof name !== "string" || !name) return undefined;
    return name;
  }

  function registeredTool(token) {
    if (typeof token !== "string" || !token) return undefined;
    var aliased = toolNameFor(token);
    if (aliased) return aliased;
    var actions = actionMap();
    if (!actions) return undefined;
    var keys = Object.keys(actions);
    var i;
    for (i = 0; i < keys.length; i++) {
      var name = actions[keys[i]];
      if (typeof name === "string" && name === token) return name;
    }
    return undefined;
  }

  function callResultApplies(record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) return false;
    var keys = Object.keys(record);
    var i;
    for (i = 0; i < keys.length; i++) {
      if (keys[i] !== "pressed" && keys[i] !== "ok" && keys[i] !== "contextUpdate") return true;
    }
    return false;
  }

  function recordId(record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(record, "id")) return undefined;
    var id = record.id;
    if (id == null || id === "") return undefined;
    return id;
  }

  function isCollectionRecord(record) {
    return !!(record && typeof record === "object" && !Array.isArray(record) && Array.isArray(record.records));
  }

  function emptyWidgetData() {
    if (!data || typeof data !== "object" || Array.isArray(data)) return true;
    return Object.keys(data).length === 0;
  }

  // A payload is the open record when it shares that record's `id`, when the
  // widget has no `id` yet and the payload does, or when both sides are a
  // root `records` collection (or the widget is still empty).
  function isOpenRecord(record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) return false;
    var currentId = recordId(data);
    var nextId = recordId(record);
    if (nextId !== undefined) {
      return currentId === undefined || String(currentId) === String(nextId);
    }
    if (currentId !== undefined) return false;
    return isCollectionRecord(record) && (emptyWidgetData() || isCollectionRecord(data));
  }

  function resultKey(result) {
    var payload = structuredPayload(result);
    if (!payload) return "";
    try {
      return JSON.stringify(payload);
    } catch (error) {
      return "";
    }
  }

  function rememberCallResult(result) {
    var key = resultKey(result);
    if (!key) return;
    recentCallKeys.push(key);
    if (recentCallKeys.length > RECENT_CALL_KEYS) recentCallKeys.shift();
  }

  function consumeCallResult(result) {
    var key = resultKey(result);
    if (!key) return false;
    var index = recentCallKeys.indexOf(key);
    if (index < 0) return false;
    recentCallKeys.splice(index, 1);
    return true;
  }

  function beginOutboundCall() {
    outboundCalls += 1;
  }

  function endOutboundCall() {
    if (outboundCalls > 0) outboundCalls -= 1;
  }

  function callBody(payload) {
    var body = Object.create(null);
    var source = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
    Object.keys(source).forEach(function (key) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") return;
      body[key] = source[key];
    });
    return body;
  }

  function dispatchTool(toolName, payload) {
    if (!app || typeof app.callServerTool !== "function") {
      return Promise.reject(new Error("No action transport"));
    }
    beginOutboundCall();
    return app.callServerTool({ name: toolName, arguments: payload }).then(function (result) {
      if (result && result.isError === true) {
        rememberCallResult(result);
        return Promise.reject(mcpToolError(result));
      }
      var payloadResult = structuredPayload(result);
      if (payloadResult && payloadResult.ok === false) {
        rememberCallResult(result);
        return Promise.reject(payloadResult);
      }
      rememberCallResult(result);
      return result;
    }, function (error) {
      return Promise.reject(error);
    }).then(function (result) {
      endOutboundCall();
      return result;
    }, function (error) {
      endOutboundCall();
      return Promise.reject(error);
    });
  }

  function structuredPayload(result) {
    if (!result || typeof result !== "object") return null;
    if (result.structuredContent != null && typeof result.structuredContent === "object") {
      return result.structuredContent;
    }
    return result;
  }

  function widgetDataFromToolResult(result) {
    var payload = structuredPayload(result);
    if (!payload) return null;
    if (payload.data != null && typeof payload.data === "object") return payload.data;
    return payload;
  }

  function applyHostToolResult(params) {
    if (!params || params.isError === true) return;
    if (outboundCalls > 0 || consumeCallResult(params)) return;
    var replace = hostOpenApplied ? "open" : "always";
    hostOpenApplied = true;
    applyAcceptedToolResult(params, { replace: replace });
  }

  function applyAcceptedToolResult(result, options) {
    var widgetData = widgetDataFromToolResult(result);
    var replace = options && options.replace;
    if (widgetData && (replace === "always" || (replace === "open" && callResultApplies(widgetData) && isOpenRecord(widgetData)))) {
      mcpUI.applyData(widgetData);
    }
    var payload = structuredPayload(result);
    if (payload && payload.contextUpdate) publishContext(payload.contextUpdate);
    return payload;
  }

  function argumentsForCall(payload) {
    var body = Object.assign({}, payload || {});
    [ "id", "revision" ].forEach(function (key) {
      if ((body[key] === "" || body[key] == null) && data[key] != null && data[key] !== "") {
        body[key] = data[key];
      }
    });
    return body;
  }

  function connectApp() {
    var Sdk = root.McpApps;
    if (!Sdk || !Sdk.App || !Sdk.PostMessageTransport) return Promise.resolve(null);
    if (window.parent === window) return Promise.resolve(null);

    var instance = new Sdk.App(
      { name: config.widgetId || "recording-studio-mcp-ui", version: config.version || "0.1.0" },
      { availableDisplayModes: APP_DISPLAY_MODES }
    );
    instance.ontoolresult = function (params) {
      applyHostToolResult(params);
    };
    instance.onhostcontextchanged = function (params) {
      if (params && typeof params.displayMode === "string") {
        applyDisplayMode(params.displayMode);
      }
    };
    var transport = new Sdk.PostMessageTransport(window.parent, window.parent);
    return instance.connect(transport).then(function () {
      return instance;
    }).catch(function () {
      return null;
    });
  }

  function contextBlocks(update) {
    if (typeof update === "string") {
      return { content: [{ type: "text", text: update }] };
    }
    if (update && typeof update === "object") {
      if (update.content || update.structuredContent) return update;
      return { structuredContent: update };
    }
    return null;
  }

  function publishContext(update) {
    var params = contextBlocks(update);
    if (!params || !app || typeof app.updateModelContext !== "function") return;
    Promise.resolve(app.updateModelContext(params)).catch(function () {
      return null;
    });
  }

  function absoluteHttpUrl(value) {
    if (typeof value !== "string" || value !== value.trim()) return null;
    if (/[\u0000-\u001F\u007F]/.test(value)) return null;
    if (!/^https?:\/\//i.test(value)) return null;
    var url;
    try {
      url = new URL(value);
    } catch (error) {
      return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.href;
  }

  function knownDisplayMode(value) {
    return APP_DISPLAY_MODES.indexOf(value) !== -1 ? value : null;
  }

  function hostContext() {
    if (!app || typeof app.getHostContext !== "function") return null;
    var context = app.getHostContext();
    return context && typeof context === "object" ? context : null;
  }

  function hostAllowsDisplayMode(mode) {
    var context = hostContext();
    if (!context) return false;
    var modes = context.availableDisplayModes;
    return Array.isArray(modes) && modes.indexOf(mode) !== -1;
  }

  function displayModeRoots() {
    var roots = [];
    if (document.documentElement) roots.push(document.documentElement);
    var widget = typeof document.getElementById === "function" ? document.getElementById("mcp-ui-root") : null;
    if (widget && roots.indexOf(widget) === -1) roots.push(widget);
    return roots;
  }

  function setDisplayModeClass(node, mode) {
    if (!node || !node.classList) return;
    APP_DISPLAY_MODES.forEach(function (name) {
      var className = "mcp-display-mode-" + name;
      if (name === mode) {
        if (typeof node.classList.add === "function") node.classList.add(className);
      } else if (typeof node.classList.remove === "function") {
        node.classList.remove(className);
      }
    });
  }

  function emitDisplayMode(mode) {
    if (typeof root.CustomEvent !== "function") return;
    var event = new root.CustomEvent("mcp-display-mode", { detail: { mode: mode } });
    if (document && typeof document.dispatchEvent === "function") document.dispatchEvent(event);
    if (typeof root.dispatchEvent === "function") root.dispatchEvent(event);
  }

  function applyDisplayMode(value) {
    var mode = knownDisplayMode(value);
    if (!mode) return displayMode;
    var changed = mode !== displayMode;
    displayMode = mode;
    displayModeRoots().forEach(function (node) {
      if (typeof node.setAttribute === "function") node.setAttribute("data-mcp-display-mode", mode);
      setDisplayModeClass(node, mode);
    });
    if (changed) {
      emitDisplayMode(mode);
      displayModeListeners.slice().forEach(function (listener) {
        listener(mode);
      });
    }
    return displayMode;
  }

  function syncDisplayModeFromHost() {
    var context = hostContext();
    var fromHost = context ? knownDisplayMode(context.displayMode) : null;
    return applyDisplayMode(fromHost || "inline");
  }

  var mcpUI = {
    config: function () { return config; },
    data: function () { return data; },
    isDirty: function () { return dirty; },
    onData: function (listener) {
      listeners.push(listener);
      return function () {
        listeners = listeners.filter(function (item) { return item !== listener; });
      };
    },
    httpsUrl: function (value) {
      var href = absoluteHttpUrl(value);
      if (!href || href.indexOf("https:") !== 0) return null;
      var url;
      try {
        url = new URL(href);
      } catch (error) {
        return null;
      }
      if (url.username || url.password) return null;
      return href;
    },
    applyData: function (next) {
      dirty = false;
      setData(next);
    },
    markDirty: function () {
      dirty = true;
      notify();
    },
    reset: function () {
      dirty = false;
      setData(config.data || {});
    },
    execute: function (aliasName, payload) {
      var toolName = toolNameFor(aliasName);
      if (!toolName) {
        return Promise.reject(new Error("Unknown action alias: " + aliasName));
      }
      return dispatchTool(toolName, argumentsForCall(payload)).then(function (result) {
        applyAcceptedToolResult(result, { replace: "open" });
        return structuredPayload(result);
      });
    },
    callTool: function (token, payload, options) {
      if (payload != null && (typeof payload !== "object" || Array.isArray(payload))) {
        return Promise.reject(new Error("Invalid arguments"));
      }
      if (payload && typeof payload === "object") {
        var keys = Object.keys(payload);
        var i;
        for (i = 0; i < keys.length; i++) {
          if (keys[i] === "__proto__" || keys[i] === "constructor" || keys[i] === "prototype") {
            return Promise.reject(new Error("Invalid arguments"));
          }
        }
      }
      var toolName = registeredTool(token);
      if (!toolName) {
        return Promise.reject(new Error("Unknown action: " + token));
      }
      var applyRecord = !options || options.applyRecord !== false;
      return dispatchTool(toolName, callBody(payload)).then(function (result) {
        if (applyRecord) applyAcceptedToolResult(result, { replace: "open" });
        else {
          var payloadResult = structuredPayload(result);
          if (payloadResult && payloadResult.contextUpdate) publishContext(payloadResult.contextUpdate);
        }
        return structuredPayload(result);
      }, function (error) {
        return Promise.reject(asUserError(error));
      });
    },
    openLink: function (url) {
      var href = absoluteHttpUrl(url);
      if (!href) {
        return Promise.reject(new Error("URL must be an absolute http or https URL"));
      }
      if (!app || typeof app.openLink !== "function") {
        return Promise.reject(new Error("No link transport"));
      }

      return Promise.resolve().then(function () {
        return app.openLink({ url: href });
      }).then(function (result) {
        if (result && result.isError === true) {
          return Promise.reject(new Error("Host could not open the link"));
        }
        return result;
      });
    },
    displayMode: function () {
      return displayMode;
    },
    onDisplayMode: function (listener) {
      displayModeListeners.push(listener);
      return function () {
        displayModeListeners = displayModeListeners.filter(function (item) { return item !== listener; });
      };
    },
    requestDisplayMode: function (mode) {
      var requested = knownDisplayMode(mode);
      if (!requested) {
        return Promise.resolve({ mode: displayMode });
      }
      if (!app || typeof app.requestDisplayMode !== "function" || !hostAllowsDisplayMode(requested)) {
        return Promise.resolve({ mode: displayMode });
      }

      return Promise.resolve().then(function () {
        return app.requestDisplayMode({ mode: requested });
      }).then(function (result) {
        var applied = result && knownDisplayMode(result.mode);
        if (applied) applyDisplayMode(applied);
        else syncDisplayModeFromHost();
        return { mode: displayMode };
      }).catch(function () {
        return { mode: displayMode };
      });
    },
    start: function () {
      config = readConfig();
      setData(config.data || {});
      return connectApp().then(function (instance) {
        app = instance;
        syncDisplayModeFromHost();
        return config;
      });
    }
  };

  root.mcpUI = mcpUI;
})(window);
