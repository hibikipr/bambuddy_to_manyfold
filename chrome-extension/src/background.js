import {
  DEFAULT_BASE_URL,
  isModelUrl,
  normalizeBaseUrl,
  originPatternFor,
  resultFor,
} from "./lib.js";

const TIMEOUT_MS = 15000;
const BADGE_CLEAR_MS = 8000;
const COLOR_ERROR = "#d03030";
const COLOR_PENDING = "#0a84ff";

const badgeTimers = new Map();
const inFlightTabs = new Set();

function toastInPage(message, color) {
  const id = "b2m-sender-toast";
  const old = document.getElementById(id);
  if (old) old.remove();
  const d = document.createElement("div");
  d.id = id;
  d.textContent = message;
  d.style.cssText =
    "position:fixed;top:16px;right:16px;max-width:320px;padding:12px 16px;" +
    "z-index:2147483647;border-radius:10px;color:#fff;font:14px/1.4 -apple-system,system-ui,sans-serif;" +
    "box-shadow:0 4px 16px rgba(0,0,0,.35);background:" + color + ";";
  document.documentElement.appendChild(d);
  setTimeout(() => d.remove(), 5000);
}

async function toast(tabId, message, color) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: toastInPage,
      args: [message, color],
    });
    return true;
  } catch (e) {
    console.warn("toast failed", e);
    return false;
  }
}

async function setBadge(tabId, text, color) {
  try {
    await chrome.action.setBadgeText({ tabId, text });
    if (color) await chrome.action.setBadgeBackgroundColor({ tabId, color });
    if (text && chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ tabId, color: "#ffffff" });
    }
  } catch {
    // Tab may have been closed before badge update
  }
}

function clearBadgeTimer(tabId) {
  const existing = badgeTimers.get(tabId);
  if (existing !== undefined) {
    clearTimeout(existing);
    badgeTimers.delete(tabId);
  }
}

function scheduleBadgeClear(tabId) {
  clearBadgeTimer(tabId);
  const timer = setTimeout(() => {
    badgeTimers.delete(tabId);
    setBadge(tabId, "");
  }, BADGE_CLEAR_MS);
  badgeTimers.set(tabId, timer);
}

async function send(url) {
  const { baseUrl, token } = await chrome.storage.local.get(["baseUrl", "token"]);
  const base = normalizeBaseUrl(baseUrl || DEFAULT_BASE_URL);
  const origin = originPatternFor(base);
  if (!origin) return resultFor("network");

  const hasPermission = await chrome.permissions.contains({ origins: [origin] });
  if (!hasPermission) return resultFor("permission");

  const headers = { "Content-Type": "application/json" };
  const trimmedToken = String(token ?? "").trim();
  if (trimmedToken) headers.Authorization = `Bearer ${trimmedToken}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/api/makerworld-urls/start`, {
      method: "POST",
      headers,
      body: JSON.stringify({ urls: url }),
      signal: ctrl.signal,
    });
    return resultFor(res.status);
  } catch {
    return resultFor("network");
  } finally {
    clearTimeout(timer);
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || tab.id == null) return;
  const tabId = tab.id;

  if (!isModelUrl(tab.url)) {
    const shown = await toast(tabId, "Open a MakerWorld model page first", COLOR_ERROR);
    if (!shown) {
      await setBadge(tabId, "\u2717", COLOR_ERROR);
      scheduleBadgeClear(tabId);
    }
    return;
  }

  if (inFlightTabs.has(tabId)) return;
  inFlightTabs.add(tabId);
  clearBadgeTimer(tabId);

  try {
    await setBadge(tabId, "...", COLOR_PENDING);
    const result = await send(tab.url);
    await setBadge(tabId, result.badge, result.color);
    scheduleBadgeClear(tabId);
    await toast(tabId, result.message, result.color);
  } finally {
    inFlightTabs.delete(tabId);
  }
});
