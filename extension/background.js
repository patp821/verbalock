const DEFAULTS = {
  slotA: 'en-US',
  slotB: 'es-ES',
  activeSlot: 'a',
  mode: 'raw',
  stripFillers: true
};

function updateBadge(state) {
  const code = state.activeSlot === 'a' ? state.slotA : state.slotB;
  const short = (code || 'EN').split('-')[0].toUpperCase().slice(0, 2);
  chrome.action.setBadgeText({ text: short });
  chrome.action.setBadgeBackgroundColor({ color: '#1d6a4a' });
}

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const merged = { ...DEFAULTS, ...current };
  await chrome.storage.local.set(merged);
  updateBadge(merged);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.activeSlot || changes.slotA || changes.slotB) {
    chrome.storage.local.get(['slotA', 'slotB', 'activeSlot'], (state) => {
      updateBadge({ ...DEFAULTS, ...state });
    });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'swap-language') return;
  const state = await chrome.storage.local.get(['slotA', 'slotB', 'activeSlot']);
  const merged = { ...DEFAULTS, ...state };
  merged.activeSlot = merged.activeSlot === 'a' ? 'b' : 'a';
  await chrome.storage.local.set({ activeSlot: merged.activeSlot });
  updateBadge(merged);
});
