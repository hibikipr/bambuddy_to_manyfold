import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import {
  DEFAULT_BASE_URL,
  isModelUrl,
  normalizeBaseUrl,
  originPatternFor,
  resultFor,
} from "../src/lib.js";

test("isModelUrl positives", () => {
  for (const u of [
    "https://makerworld.com/models/123456",
    "https://makerworld.com/en/models/123456-some-title",
    "https://makerworld.com/zh-hans/models/99?from=x#plate-1",
    "https://makerworld.com/en/models/123456/",
  ]) {
    assert.equal(isModelUrl(u), true, u);
  }
});

test("isModelUrl negatives", () => {
  for (const u of [
    "http://makerworld.com/models/123",
    "https://makerworld.com/models",
    "https://makerworld.com/models/",
    "https://makerworld.com/en/models/abc",
    "https://makerworld.com/en/@someuser",
    "https://makerworld.com/en/u/someuser/upload",
    "https://makerworld.com.evil.com/models/123",
    "https://evil.com/makerworld.com/models/123",
    "https://example.com/models/123",
    "not a url",
    "",
    undefined,
    null,
  ]) {
    assert.equal(isModelUrl(u), false, String(u));
  }
});

test("normalizeBaseUrl", () => {
  assert.equal(normalizeBaseUrl("  https://a.b/// "), "https://a.b");
  assert.equal(normalizeBaseUrl(""), DEFAULT_BASE_URL);
  assert.equal(normalizeBaseUrl("   "), DEFAULT_BASE_URL);
  assert.equal(normalizeBaseUrl(undefined), DEFAULT_BASE_URL);
  assert.equal(normalizeBaseUrl("http://x:8080/"), "http://x:8080");
});

test("originPatternFor", () => {
  assert.equal(originPatternFor(DEFAULT_BASE_URL), "https://modelsync.townsville.cc/*");
  assert.equal(originPatternFor("https://b2m.example.com/subpath/"), "https://b2m.example.com/*");
  assert.equal(originPatternFor("http://192.168.1.50:8089"), "http://192.168.1.50/*");
  assert.equal(originPatternFor("http://localhost:8089/api"), "http://localhost/*");
  assert.equal(originPatternFor("http://[::1]:8089"), "http://[::1]/*");

  for (const bad of ["", "   ", undefined, null, "not a url", "ftp://example.com", "chrome://extensions", "file:///tmp/x"]) {
    assert.equal(originPatternFor(bad), null, String(bad));
  }
});

test("resultFor branches", () => {
  assert.equal(resultFor(202).badge, "✓");
  assert.match(resultFor(202).message, /import started/);
  assert.match(resultFor(409).message, /^Busy/);
  assert.match(resultFor(400).message, /config is missing/);
  for (const s of [401, 403]) assert.match(resultFor(s).message, /Not authorised/);
  assert.match(resultFor("permission").message, /Host permission not granted/);
  assert.match(resultFor("network").message, /Can't reach the server/);
  assert.equal(resultFor(500).message, "Server error (HTTP 500)");
  for (const s of [202, 409, 400, 401, 403, "permission", "network", 500, 418]) {
    const r = resultFor(s);
    assert.ok(r.badge.length <= 4);
    assert.match(r.color, /^#[0-9a-f]{6}$/i);
  }
});

test("resultFor badges and messages use the intended symbols", () => {
  assert.equal(resultFor(202).badge, "✓");
  assert.match(resultFor(202).message, /—/);
  assert.equal(resultFor(500).badge, "✗");
});

test("manifest.json is valid Chrome MV3 and all referenced files exist", async () => {
  const srcDir = new URL("../src/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", srcDir), "utf8"));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background?.service_worker, "background.js");
  assert.equal(manifest.background?.type, "module");
  assert.equal("scripts" in (manifest.background ?? {}), false);
  assert.equal("persistent" in (manifest.background ?? {}), false);

  assert.ok(manifest.host_permissions.includes(originPatternFor(DEFAULT_BASE_URL)));
  assert.ok(manifest.optional_host_permissions.includes("http://*/*"));
  assert.ok(manifest.optional_host_permissions.includes("https://*/*"));

  const files = new Set([
    manifest.background.service_worker,
    manifest.options_ui.page,
    ...Object.values(manifest.icons ?? {}),
    ...Object.values(manifest.action?.default_icon ?? {}),
  ]);
  for (const rel of files) {
    await access(new URL(rel, srcDir));
  }
});
