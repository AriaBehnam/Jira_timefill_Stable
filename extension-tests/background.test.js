// Timefill — Jira hours from your Outlook calendar.
// Copyright (c) 2026 Aria Behnam. Designed by Aria Behnam.
// SPDX-License-Identifier: Apache-2.0 (see LICENSE and NOTICE)

// The background page: going to an Outlook tab asks Timefill to connect it; Timefill is reloaded only when the
// browser has unloaded it (a loaded Timefill page is never reloaded, so a read is never cut off).
import assert from "node:assert/strict";
import { test } from "node:test";

const listeners = {}, sent = [], reloaded = [];
let app = null; // the Timefill tab
const on = (name) => ({ addListener: (f) => { listeners[name] = f; } });
const OUTLOOK = { id: 7, url: "https://outlook.office.com/calendar/view/week" };
globalThis.chrome = {
  runtime: { getURL: (p) => `chrome-extension://x/${p}`, onMessage: on("message"),
    sendMessage: async (m) => { sent.push(m); return { ok: true }; } },
  storage: { local: { get: async () => ({}), remove: async () => {} } },
  action: { onClicked: on("click") },
  tabs: { onActivated: on("activated"), onUpdated: on("updated"), get: async (id) => (id === 7 ? OUTLOOK : { id, url: "https://example.com/" }),
    query: async (q) => (q.url && app ? [app] : q.active ? [OUTLOOK] : []), reload: async (id) => { reloaded.push(id); } },
  windows: { onFocusChanged: on("focus") },
};
await import("../extension/background.js");
const settle = () => new Promise((r) => setTimeout(r, 10));

test("going to Outlook: a loaded Timefill is asked to connect, never reloaded; nothing when Timefill is closed", async () => {
  app = { id: 3, status: "complete", discarded: false };
  listeners.activated({ tabId: 7 });
  listeners.updated(7, { status: "complete" }, OUTLOOK);
  listeners.updated(7, { url: OUTLOOK.url + "/2026/12/7" }, OUTLOOK); // a week change in Outlook: left to Timefill
  listeners.focus(1);
  await settle();
  assert.deepEqual(sent.map((m) => [m.type, m.tabId]), [["timefill-connect", 7], ["timefill-connect", 7], ["timefill-connect", 7]]);
  assert.deepEqual(reloaded, []);
  sent.length = 0;
  listeners.activated({ tabId: 5 }); // not Outlook
  app = null;
  listeners.activated({ tabId: 7 }); // Timefill closed
  await settle();
  assert.deepEqual(sent, []);
});

test("a Timefill tab the browser unloaded is loaded again, once", async () => {
  app = { id: 3, status: "complete", discarded: true };
  listeners.activated({ tabId: 7 });
  await settle();
  listeners.activated({ tabId: 7 });
  await settle();
  assert.deepEqual(reloaded, [3]);
});
