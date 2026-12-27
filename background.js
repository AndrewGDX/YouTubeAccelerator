'use strict';
importScripts('analysis.js');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function readPanel(id) {
  const url = VideoAnalysis.watch(id);
  const tab = await chrome.tabs.create({active:false, url:'about:blank'});
  let navigating = false, visited = false;
  const activated = info => {
    if (info.tabId === tab.id) visited = true;
  };
  chrome.tabs.onActivated.addListener(activated);
  try {
    await chrome.tabs.update(tab.id, {muted:true});
    await chrome.tabs.update(tab.id, {url});
    navigating = true;
    for (let i = 0; i < 36; i++) {
      await delay(400);
      const current = await chrome.tabs.get(tab.id);
      if (current.active) visited = true;
      if (current.url && current.url !== 'about:blank' && !current.url.startsWith(url)) {
        throw Error('The transcript tab navigated away from the video.');
      }
      const result = await Promise.race([
        // The content script may still be loading when the first message arrives.
        chrome.tabs.sendMessage(tab.id, {type:'read-panel', id}, {frameId:0}).catch(() => null),
        delay(28000).then(() => ({error:'The transcript tab timed out. Please retry.'}))
      ]);
      if (result?.error) throw Error(result.error);
      if (Array.isArray(result?.lines)) return result.lines;
    }
    throw Error('The transcript tab did not finish loading. Please retry.');
  } finally {
    const current = await chrome.tabs.get(tab.id).catch(() => null);
    chrome.tabs.onActivated.removeListener(activated);
    if (current && !visited && !current.active && (!navigating || (current.pendingUrl || current.url)?.startsWith(url))) {
      await chrome.tabs.remove(tab.id).catch(() => {});
    }
  }
}
async function handle(message, sender) {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.tab.incognito || sender.frameId !== 0 ||
      !sender.url?.startsWith('https://www.youtube.com/') || !VideoAnalysis.valid(message.id)) {
    throw Error('Analysis requires a regular YouTube tab.');
  }
  const {fastGPTId, analysisPrompt} = await chrome.storage.local.get(['fastGPTId', 'analysisPrompt']);
  if (!/^[a-p]{32}$/.test(fastGPTId) || fastGPTId === chrome.runtime.id) {
    throw Error('Set your FastGPT extension ID in YouTube Accelerator settings first.');
  }
  switch (message.type) {
    case 'check-pairing': return {ok:true};
    case 'fallback': return {lines:await readPanel(message.id)};
    case 'analyze': {
      const {data, requestId} = message;
      if (data.metadata.id !== message.id || data.metadata.url !== VideoAnalysis.watch(message.id) ||
          (!data.lines.length && !message.allowMissing)) throw Error('Incomplete video data.');
      const prompt = VideoAnalysis.prompt(data, analysisPrompt);
      try {
        return await chrome.runtime.sendMessage(fastGPTId, {
          type:'open-temporary-chat', requestId, prompt, submit:true
        }) || {error:'delivery-unknown'};
      } catch { return {error:'delivery-unknown'}; }
    }
    default: throw Error('Unknown action.');
  }
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message,sender).then(reply, e => reply({error:e.message}));
  return true;
});
