function initializeResult(params, extras) {
  extras = extras || {};
  return {
    protocolVersion: (params && params.protocolVersion) || "2026-01-26",
    hostInfo: { name: "recording-studio-js-test", version: "0.1.0" },
    hostCapabilities: extras.hostCapabilities || {
      serverTools: { listChanged: true },
      updateModelContext: { text: {}, structuredContent: {} }
    },
    hostContext: extras.hostContext || {}
  };
}

function attachMockHost(windowLike, { onToolCall, onOpenLink, onRequestDisplayMode, requestDisplayModeError, hangDisplayMode, hostContext, hostCapabilities, echoToolResult } = {}) {
  const listeners = [];
  const parent = {
    postMessage(message) {
      queueMicrotask(() => {
        let reply = null;
        if (message.method === "ui/initialize") {
          reply = {
            jsonrpc: "2.0",
            id: message.id,
            result: initializeResult(message.params, { hostContext, hostCapabilities })
          };
        } else if (message.method === "tools/call") {
          Promise.resolve(onToolCall ? onToolCall(message.params) : { ok: true, data: {} }).then((payload) => {
            const result = payload && payload.isError === true
              ? payload
              : { content: [], structuredContent: payload };
            const toolReply = {
              jsonrpc: "2.0",
              id: message.id,
              result: result
            };
            listeners.forEach((listener) => listener({ data: toolReply, source: parent }));
            if (echoToolResult) {
              listeners.forEach((listener) => listener({
                data: { jsonrpc: "2.0", method: "ui/notifications/tool-result", params: result },
                source: parent
              }));
            }
          });
          return;
        } else if (message.method === "ui/update-model-context") {
          reply = { jsonrpc: "2.0", id: message.id, result: {} };
        } else if (message.method === "ui/open-link") {
          const opened = onOpenLink ? onOpenLink(message.params) : {};
          reply = { jsonrpc: "2.0", id: message.id, result: opened || {} };
        } else if (message.method === "ui/request-display-mode") {
          if (hangDisplayMode) return;
          if (requestDisplayModeError) {
            reply = { jsonrpc: "2.0", id: message.id, error: requestDisplayModeError };
          } else {
            const changed = onRequestDisplayMode ? onRequestDisplayMode(message.params) : { mode: message.params && message.params.mode };
            reply = { jsonrpc: "2.0", id: message.id, result: changed || { mode: "inline" } };
          }
        }
        if (!reply) return;
        listeners.forEach((listener) => listener({ data: reply, source: parent }));
      });
    },
    notify(method, params) {
      queueMicrotask(() => {
        const message = { jsonrpc: "2.0", method, params };
        listeners.forEach((listener) => listener({ data: message, source: parent }));
      });
    }
  };

  windowLike.parent = parent;
  windowLike.addEventListener = function (name, fn) {
    if (name === "message") listeners.push(fn);
  };
  windowLike.removeEventListener = function (name, fn) {
    if (name !== "message") return;
    const index = listeners.indexOf(fn);
    if (index >= 0) listeners.splice(index, 1);
  };
  return parent;
}

module.exports = { attachMockHost };
