'use strict';
(() => {
  const A = VideoAnalysis;
  function videoId(href) {
    if (!href) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    const id = url.pathname === '/watch' ? url.searchParams.get('v') :
      url.pathname.match(/^\/(?:shorts|live)\/([\w-]{11})/)?.[1];
    if (A.valid(id)) return id;
  }

  chrome.runtime.onMessage.addListener((msg,sender,reply) => {
    if (sender.id !== chrome.runtime.id || msg.type !== 'read-panel') return;
    TranscriptPanel.read(msg.id, true).then(lines => reply({lines}), () => reply({error:'Could not read the YouTube transcript panel. Please retry.'}));
    return true;
  });

  let notice, busy = false;
  function status(message, temporary = false) {
    notice?.remove();
    const box = document.createElement('div');
    box.className = 'yta-status';
    box.setAttribute('role','status');
    box.textContent = message;
    document.body.append(box);
    notice = box;
    if (temporary) setTimeout(() => box.remove(), 9000);
    return box;
  }
  function confirmMissing() {
    const box = status('No captions could be retrieved. Send only the available video details and comments?');
    box.append(document.createElement('br'));
    return new Promise(resolve => {
      function finish(answer) {
        box.remove();
        document.removeEventListener('yt-navigate-start', cancel);
        resolve(answer);
      }
      const cancel = () => finish(false);
      document.addEventListener('yt-navigate-start', cancel);
      for (const label of ['Send without captions','Cancel']) {
        const button = document.createElement('button');
        button.textContent = label;
        button.onclick = e => { if (e.isTrusted) finish(label !== 'Cancel'); };
        box.append(button);
      }
    });
  }
  const errors = {
    unauthorized:'Allow YouTube Accelerator’s ID in FastGPT → Extension access.',
    busy:'FastGPT is busy. Wait for the current chat to finish opening.',
    'delivery-unknown':'Could not confirm delivery. Check FastGPT and the chat before trying again.'
  };
  async function analyze(id) {
    if (busy || !A.valid(id)) return;
    busy = true;
    const requestId = crypto.randomUUID();
    async function send(type, extra = {}) {
      const response = await chrome.runtime.sendMessage({type,id,requestId,...extra})
        .catch(() => ({error:'delivery-unknown'}));
      if (!response || response.error) {
        const code = response?.error || 'delivery-unknown';
        throw Error(errors[code] || (type === 'analyze' ? 'FastGPT: ' + code + '. Check the chat before retrying.' : code));
      }
      return response;
    }
    try {
      await send('check-pairing');
      status('Getting captions, video details and top comments…');
      const data = await A.collect(id);
      if (!data.lines.length && location.pathname === '/watch' && videoId(location.href) === id) {
        status('Reading YouTube’s Show transcript panel…');
        data.lines = await TranscriptPanel.read(id, false).catch(() => []);
      }
      if (!data.lines.length) {
        status('Checking YouTube’s transcript in a muted background tab…');
        data.lines = (await send('fallback')).lines;
      }
      const allowMissing = !data.lines.length;
      if (allowMissing && !await confirmMissing()) return;
      status('Opening FastGPT… Keep the new chat selected.');
      const result = await send('analyze',{data,allowMissing});
      status(result.status === 'clicked' ? 'FastGPT clicked Send.' : 'Check your FastGPT draft.', true);
    } catch (e) { status(e.message, true); }
    finally { busy = false; }
  }

  const label = 'Analyze with ChatGPT';
  function makeButton(menu, getId) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'yta-analyze' + (menu ? ' yta-menu' : '');
    button.title = label;
    button.setAttribute('aria-label',label);
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path = document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('width','24');
    svg.setAttribute('height','24');
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d','M10 4c1 6 2 7 8 8-6 1-7 2-8 8-1-6-2-7-8-8 6-1 7-2 8-8Z M18 2v6m-3-3h6m-2 11v5m-2.5-2.5h5');
    path.setAttribute('stroke','currentColor');
    path.setAttribute('stroke-width','1.8');
    path.setAttribute('stroke-linejoin','round');
    path.setAttribute('fill','none');
    svg.append(path);
    button.append(svg);
    if (menu) {
      button.setAttribute('role','menuitem');
      button.append(label);
    }
    button.addEventListener('click', e => {
      e.stopPropagation();
      e.preventDefault();
      if (!e.isTrusted) return;
      const id = getId();
      if (menu) {
        clearMenu();
        document.body.click();
      }
      analyze(id);
    });
    return button;
  }

  const cardSelector = 'yt-lockup-view-model, yt-lockup-view-model-wiz, .yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer, ytm-shorts-lockup-view-model, ytd-reel-item-renderer, ytd-reel-video-renderer';
  const menus = 'tp-yt-iron-dropdown yt-list-view-model, yt-sheet-view-model .ytListViewModelHost, yt-sheet-view-model [role="listbox"], ytd-popup-container yt-list-view-model-wiz, ytd-popup-container yt-list-view-model, yt-sheet-view-model yt-list-view-model, ytd-menu-popup-renderer #items, ytd-popup-container [role="menu"], yt-sheet-view-model .yt-list-view-model';
  let pending, menuButton, watchButton, anchor, scheduled = false;
  function clearMenu() {
    pending = null;
    menuButton?.remove();
    menuButton = null;
  }
  document.addEventListener('click', event => {
    if (!event.isTrusted || !event.target.closest || event.target.closest('.yta-analyze')) return;
    clearMenu();
    const trigger = event.target.closest('button, yt-icon-button, [role="button"]');
    const card = trigger?.closest(cardSelector);
    if (!card || !trigger.closest('ytd-menu-renderer, [class*="menuButton"], [class*="MenuButton"], [class*="menu-button"], #menu, #menu-button, [aria-haspopup]')) return;
    const link = card.querySelector('a[href*="/watch?"], a[href*="/shorts/"], a[href*="/live/"]');
    const id = videoId(link?.href) || (card.matches('ytd-reel-video-renderer') && videoId(location.href));
    if (!id) return;
    pending = {id, until:performance.now() + 2500};
    schedule();
  },true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') clearMenu(); },true);

  function update() {
    scheduled = false;
    if (location.pathname === '/watch' && videoId(location.href)) {
      if (!watchButton?.isConnected || watchButton.nextElementSibling !== anchor || anchor.hidden) placeWatchButton();
    } else if (watchButton?.isConnected) watchButton.remove();
    updateMenu();
  }
  function placeWatchButton() {
      const row = document.querySelector('ytd-watch-metadata #actions ytd-menu-renderer, ytd-watch-metadata #menu ytd-menu-renderer, #info #menu-container ytd-menu-renderer');
      const more = row && [...row.querySelectorAll('#button-shape, :scope > #button, :scope > yt-button-shape, :scope > yt-icon-button, #button[aria-haspopup]')]
        .find(el => !el.closest('#top-level-buttons-computed, #flexible-item-buttons') && el.getClientRects().length);
      if (more && watchButton?.nextElementSibling !== more) {
        watchButton ??= makeButton(false, () => videoId(location.href));
        anchor = more;
        more.before(watchButton);
      }
  }
  function updateMenu() {
    if (!pending) return;
    if (menuButton?.isConnected) {
      if (!menuButton.getClientRects().length) clearMenu();
      return;
    }
    if (performance.now() > pending.until) return clearMenu();
    const list = [...document.querySelectorAll(menus)].reverse().find(el => el.getClientRects().length &&
      el.querySelector('yt-list-item-view-model, yt-list-item-view-model-wiz, .ytListItemViewModelHost, ytd-menu-service-item-renderer, [role="menuitem"], [class*="list-item"]'));
    if (list) {
      const {id} = pending;
      menuButton = makeButton(true, () => id);
      list.prepend(menuButton);
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  }
  new MutationObserver(schedule).observe(document.documentElement, {
    childList:true, subtree:true, attributes:true, attributeFilter:['hidden','aria-hidden','opened']
  });
  document.addEventListener('yt-navigate-start', clearMenu);
  document.addEventListener('yt-navigate-finish', schedule);
  schedule();
})();
