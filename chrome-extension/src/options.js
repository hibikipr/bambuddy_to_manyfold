import { DEFAULT_BASE_URL, normalizeBaseUrl, originPatternFor } from "./lib.js";

const DEFAULT_ORIGIN = originPatternFor(DEFAULT_BASE_URL);
const $ = (id) => document.getElementById(id);

function setStatus(text, ok) {
  const el = $("status");
  el.textContent = text;
  el.style.color = ok === true ? "#2e9e4f" : ok === false ? "#d03030" : "";
}

async function load() {
  const { baseUrl, token } = await chrome.storage.local.get(["baseUrl", "token"]);
  $("baseUrl").value = baseUrl || "";
  $("token").value = token || "";
}

async function save() {
  const raw = $("baseUrl").value.trim();
  const baseUrl = raw ? normalizeBaseUrl(raw) : "";
  const pattern = originPatternFor(baseUrl || DEFAULT_BASE_URL);
  if (!pattern) {
    setStatus("Invalid server URL (must start with http:// or https://)", false);
    return;
  }

  if (pattern !== DEFAULT_ORIGIN) {
    const granted = await chrome.permissions.request({ origins: [pattern] });
    if (!granted) {
      setStatus("Host permission denied.", false);
      return;
    }
  }

  await chrome.storage.local.set({ baseUrl, token: $("token").value.trim() });
  $("baseUrl").value = baseUrl;
  setStatus("Saved.", true);
}

async function test() {
  const base = normalizeBaseUrl($("baseUrl").value);
  const pattern = originPatternFor(base);
  if (!pattern) {
    setStatus("Invalid server URL (must start with http:// or https://)", false);
    return;
  }

  if (pattern !== DEFAULT_ORIGIN) {
    const granted = await chrome.permissions.request({ origins: [pattern] });
    if (!granted) {
      setStatus("Host permission denied.", false);
      return;
    }
  }

  const token = $("token").value.trim();
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  setStatus("Testing\u2026");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${base}/api/health`, { headers, signal: ctrl.signal });
    if (!res.ok) {
      setStatus(`HTTP ${res.status}`, false);
      return;
    }
    const data = await res.json().catch(() => null);
    if (data && data.ok === false && data.error) {
      setStatus(data.error, false);
    } else {
      setStatus("OK", true);
    }
  } catch {
    setStatus("Unreachable", false);
  } finally {
    clearTimeout(timer);
  }
}

$("save").addEventListener("click", () => save().catch((e) => setStatus(String(e), false)));
$("test").addEventListener("click", () => test().catch((e) => setStatus(String(e), false)));
load().catch((e) => setStatus(String(e), false));
