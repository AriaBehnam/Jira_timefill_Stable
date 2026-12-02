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
   lost the connection while its tab was asleep (Edge "sleeping tabs", Chrome "Memory Saver"): then the badge in
   Outlook is gone and nothing is read. An asleep Timefill tab is woken up (reloaded); it connects every Outlook
   tab as it starts. When Timefill is closed, nothing happens: Outlook is read only while Timefill is open. */
const OUTLOOK = /^https:\/\/outlook\.(office\.com|office365\.com|cloud\.microsoft)\//i;
let wokenAt = 0;
async function reconnect(tab) {
  if (!tab || !OUTLOOK.test(tab.url || "")) return;
  let app;
  try { [app] = await chrome.tabs.query({ url: APP + "*" }); } catch { return; }
  if (!app || app.status === "loading") return;
  const wake = () => {
    if (Date.now() - wokenAt < 30000) return; // once, not on every page change Outlook makes
    wokenAt = Date.now();
    chrome.tabs.reload(app.id).catch(() => {});
  };
  if (app.discarded) return wake();
  const answer = chrome.runtime.sendMessage({ type: "timefill-connect", tabId: tab.id }).then((r) => !!r?.ok, () => false);
  if (!(await Promise.race([answer, new Promise((r) => setTimeout(() => r(false), 3000))]))) wake(); // frozen: no answer
}
chrome.tabs.onActivated.addListener(({ tabId }) => { chrome.tabs.get(tabId).then(reconnect, () => {}); });
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (info.url || info.status === "complete") reconnect(tab); });
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId < 0) return;
  chrome.tabs.query({ active: true, windowId }).then(([t]) => reconnect(t), () => {});
});
