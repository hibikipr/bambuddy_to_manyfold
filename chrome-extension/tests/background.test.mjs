import test from "node:test";
import assert from "node:assert/strict";

const state = {
  storage: {},
  permissionGranted: true,
  executeScriptError: null,
  badgeCalls: [],
  scriptCalls: [],
  fetchCalls: [],
  fetchImpl: async () => ({ status: 202 }),
  clickListener: null,
};

globalThis.chrome = {
  storage: {
    local: {
      async get(keys) {
        const out = {};
        for (const k of keys) {
          if (k in state.storage) out[k] = state.storage[k];
        }
        return out;
      },
    },
  },
  permissions: {
    async contains() {
      return state.permissionGranted;
    },
  },
  scripting: {
    async executeScript(details) {
      state.scriptCalls.push(details);
      if (state.executeScriptError) throw state.executeScriptError;
    },
  },
  action: {
    async setBadgeText(details) {
      state.badgeCalls.push({ fn: "setBadgeText", ...details });
    },
    async setBadgeBackgroundColor(details) {
      state.badgeCalls.push({ fn: "setBadgeBackgroundColor", ...details });
    },
    async setBadgeTextColor(details) {
      state.badgeCalls.push({ fn: "setBadgeTextColor", ...details });
    },
    onClicked: {
      addListener(fn) {
        state.clickListener = fn;
      },
    },
  },
};

globalThis.fetch = async (url, init) => {
  state.fetchCalls.push({ url, init });
  return state.fetchImpl(url, init);
};

await import("../src/background.js");

function resetState() {
  state.storage = {};
  state.permissionGranted = true;
  state.executeScriptError = null;
  state.badgeCalls = [];
  state.scriptCalls = [];
  state.fetchCalls = [];
  state.fetchImpl = async () => ({ status: 202 });
}

test("clicking on a MakerWorld model page sends POST with token, sets badge, and shows toast", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  resetState();
  state.storage = { baseUrl: "http://192.168.1.50:8089", token: "  s3cret  " };
  state.fetchImpl = async () => ({ status: 202 });

  const url = "https://makerworld.com/en/models/123456-test-model";
  await state.clickListener({ id: 7, url });

  assert.equal(state.fetchCalls.length, 1);
  assert.equal(state.fetchCalls[0].url, "http://192.168.1.50:8089/api/makerworld-urls/start");
  assert.equal(state.fetchCalls[0].init.method, "POST");
  assert.equal(state.fetchCalls[0].init.headers["Content-Type"], "application/json");
  assert.equal(state.fetchCalls[0].init.headers.Authorization, "Bearer s3cret");
  assert.deepEqual(JSON.parse(state.fetchCalls[0].init.body), { urls: url });

  const textBadges = state.badgeCalls.filter((c) => c.fn === "setBadgeText");
  assert.deepEqual(
    textBadges.map((c) => c.text),
    ["...", "✓"]
  );

  assert.equal(state.scriptCalls.length, 1);
  assert.equal(state.scriptCalls[0].target.tabId, 7);
  assert.match(state.scriptCalls[0].args[0], /import started/);
  assert.equal(state.scriptCalls[0].args[1], "#2e9e4f");

  t.mock.timers.tick(8000);
  const finalBadges = state.badgeCalls.filter((c) => c.fn === "setBadgeText");
  assert.equal(finalBadges.at(-1).text, "");
});

test("clicking on a non-MakerWorld page shows error toast without calling fetch", async () => {
  resetState();
  await state.clickListener({ id: 9, url: "https://example.com/models/123" });

  assert.equal(state.fetchCalls.length, 0);
  assert.equal(state.scriptCalls.length, 1);
  assert.equal(state.scriptCalls[0].args[0], "Open a MakerWorld model page first");
  assert.equal(state.scriptCalls[0].args[1], "#d03030");
  assert.equal(state.badgeCalls.length, 0);
});

test("clicking on a restricted tab where executeScript fails falls back to red X badge", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  resetState();
  state.executeScriptError = new Error("Cannot access a chrome:// URL");

  await state.clickListener({ id: 11, url: "chrome://extensions" });

  assert.equal(state.fetchCalls.length, 0);
  const textBadges = state.badgeCalls.filter((c) => c.fn === "setBadgeText");
  assert.deepEqual(
    textBadges.map((c) => c.text),
    ["✗"]
  );
  const bgBadges = state.badgeCalls.filter((c) => c.fn === "setBadgeBackgroundColor");
  assert.equal(bgBadges[0].color, "#d03030");

  t.mock.timers.tick(8000);
  assert.equal(state.badgeCalls.filter((c) => c.fn === "setBadgeText").at(-1).text, "");
});

test("missing host permission returns permission error without calling fetch", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  resetState();
  state.permissionGranted = false;
  state.storage = { baseUrl: "https://custom.example.com" };

  await state.clickListener({ id: 15, url: "https://makerworld.com/models/42" });

  assert.equal(state.fetchCalls.length, 0);
  const textBadges = state.badgeCalls.filter((c) => c.fn === "setBadgeText");
  assert.deepEqual(
    textBadges.map((c) => c.text),
    ["...", "✗"]
  );
  assert.equal(state.scriptCalls.length, 1);
  assert.match(state.scriptCalls[0].args[0], /Host permission not granted/);

  t.mock.timers.tick(8000);
});
