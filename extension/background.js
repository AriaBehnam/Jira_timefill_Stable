// Timefill — Jira hours from your Outlook calendar.
// Copyright (c) 2026 Aria Behnam. Designed by Aria Behnam.
// SPDX-License-Identifier: Apache-2.0 (see LICENSE and NOTICE)

// Opens the Timefill page when you click the toolbar icon or the badge in Outlook.
const APP = chrome.runtime.getURL("app.html");

async function openApp() {
  try {
    const [tab] = await chrome.tabs.query({ url: APP + "*" });
    if (tab) {
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return;
    }
  } catch { /* fall through and open a new tab */ }
  await chrome.tabs.create({ url: APP + "#/status" });
}

chrome.action.onClicked.addListener(openApp);

// After "Update" in Timefill, the extension restarts with the new version: open Timefill again.
chrome.storage.local.get("reopen_after_update").then((o) => {
  if (!o.reopen_after_update) return;
  chrome.storage.local.remove("reopen_after_update");
  openApp();
}).catch(() => {});
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "open-app") openApp();
});

/* When you go to an Outlook tab while Timefill is open, make sure Timefill is connected to it. Timefill may have
   lost the connection while its tab was unloaded by the browser (Edge "sleeping tabs", Chrome "Memory Saver"):
   then the badge in Outlook is gone and nothing is read. An unloaded Timefill tab is loaded again; it connects
   every Outlook tab as it starts. A Timefill page that is loaded is only asked to connect the tab (if it isn't
   connected or connecting already); it is never reloaded, so a read is never cut off. When Timefill is closed,
   nothing happens: Outlook is read only while Timefill is open. */
const OUTLOOK = /^https:\/\/outlook\.(office\.com|office365\.com|cloud\.microsoft)\//i;
let reloadedAt = 0;
async function reconnect(tab) {
  if (!tab || !OUTLOOK.test(tab.url || "")) return;
  let app;
  try { [app] = await chrome.tabs.query({ url: APP + "*" }); } catch { return; }
  if (!app || app.status === "loading") return;
  if (app.discarded) {
    if (Date.now() - reloadedAt < 30000) return;
    reloadedAt = Date.now();
    chrome.tabs.reload(app.id).catch(() => {});
    return;
  }
  chrome.runtime.sendMessage({ type: "timefill-connect", tabId: tab.id }).catch(() => {});
}
chrome.tabs.onActivated.addListener(({ tabId }) => { chrome.tabs.get(tabId).then(reconnect, () => {}); });
// (a page change inside Outlook is handled by the Timefill page itself; only a tab that finished loading is checked)
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (info.status === "complete") reconnect(tab); });
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId < 0) return;
  chrome.tabs.query({ active: true, windowId }).then(([t]) => reconnect(t), () => {});
});
