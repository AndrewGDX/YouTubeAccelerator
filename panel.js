'use strict';

// YouTube can mount the transcript inside the shared Chapters / Transcript panel.
const TranscriptPanel = (() => {
  const panels = [
    'ytd-engagement-panel-section-list-renderer[target-id*="transcript" i]',
    '[target-id="engagement-panel-timeline-view-consolidated"]',
    'ytd-transcript-renderer', 'yt-transcript-view-model',
    'yt-transcript-segment-list-view-model', 'yt-timeline-view-model'
  ].join(',');
  const segments = [
    'ytd-transcript-segment-renderer', 'transcript-segment-view-model',
    'yt-transcript-segment-view-model', 'yt-transcript-segment-renderer',
    '[class*="transcriptSegmentViewModelHost" i]'
  ].join(',');
  const timestamp = /^(?:\d+:)?\d{1,3}:\d{2}$/;
  const clean = value => value?.replace(/[\u200e\u200f]/g,'').trim() || '';

  function readRow(row) {
    const clock = row.querySelector('.segment-timestamp, [class*="timestamp" i], [class*="timecode" i], time');
    const stamp = clean(clock?.textContent) || clean(row.textContent).match(/^(?:\d+:)?\d{1,3}:\d{2}/)?.[0];
    if (!stamp || !timestamp.test(stamp)) return '';
    const label = row.querySelector('.segment-text, [class*="segmentText" i], [class*="segment-text" i], [class*="ViewModelSegment" i]');
    const content = clean(label?.textContent) || clean(row.textContent);
    return VideoAnalysis.line(stamp, content.startsWith(stamp) ? content.slice(stamp.length) : content);
  }

  function extract(root, requested) {
    const rows = [...root.querySelectorAll(segments)];
    if (rows.length) return rows.map(readRow).filter(Boolean);

    // The consolidated panel also shows chapters. Only consider its generic
    // timestamp rows after requesting transcripts or finding a transcript view.
    const view = root.querySelector('yt-transcript-view-model, [class*="transcript" i][class*="list" i]');
    if (!requested && !view && !root.matches('[target-id*="transcript" i], ytd-transcript-renderer, yt-transcript-view-model, yt-transcript-segment-list-view-model')) return [];
    const list = view || root;
    const lines = [];
    for (const clock of list.querySelectorAll('span, time, div, yt-formatted-string, yt-core-attributed-string, button')) {
      if (clock.childElementCount || !timestamp.test(clean(clock.textContent))) continue;
      const stamp = clean(clock.textContent);
      let row = clock.parentElement;
      while (row && row !== list && clean(row.textContent) === stamp) row = row.parentElement;
      if (!row || row === list || row.closest('ytd-macro-markers-list-item-renderer, yt-chapter-view-model, [class*="chapter" i]') ||
          row.querySelector('img, ytd-thumbnail, yt-thumbnail-view-model, video')) continue;
      const content = clean(row.textContent);
      if (content.startsWith(stamp)) {
        const line = VideoAnalysis.line(stamp, content.slice(stamp.length));
        if (line) lines.push(line);
      }
    }
    return lines;
  }

  const transcriptSections = [
    'ytd-video-description-transcript-section-renderer',
    'yt-video-description-transcript-section-view-model',
    'yt-video-description-transcript-section-renderer'
  ].join(',');
  const controls = 'button, [role="button"]';

  function findButton() {
    // The description renderer owns a primaryButton. Its localized label and
    // position among other controls can change independently of that role.
    for (const section of document.querySelectorAll(transcriptSections)) {
      if (section.closest('ytd-watch-flexy[hidden]')) continue;
      const primary = section.querySelector('#primary-button, #primaryButton, [class*="transcriptSectionViewModelPrimaryButton" i]');
      if (primary) {
        const button = primary.querySelector('button') || primary.querySelector('[role="button"]') ||
          (primary.matches(controls) && primary);
        if (button) return button;
        continue;
      }
      const buttons = section.querySelectorAll('button');
      if (buttons.length === 1) return buttons[0];
      if (!buttons.length) {
        const roles = section.querySelectorAll('[role="button"]');
        if (roles.length === 1) return roles[0];
      }
    }
    // The shared timeline also opens chapters. Only accept an explicit
    // transcript target when the dedicated description renderer is absent.
    return document.querySelector(
      ':is(ytd-watch-metadata, ytd-structured-description-content-renderer) ' +
      ':is(button, [role="button"]):is([aria-controls~="engagement-panel-searchable-transcript"], [aria-controls~="PAmodern_transcript_view"])'
    );
  }

  async function read(id, background) {
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    let opened = false, expanded = false, previous = '', stable = 0;
    const deadline = Date.now() + (background ? 24000 : 8500);
    while (Date.now() < deadline) {
      if (location.pathname !== '/watch' || new URL(location.href).searchParams.get('v') !== id) return [];
      const watch = document.querySelector('ytd-watch-flexy[video-id]:not([hidden])');
      if (watch && watch.getAttribute('video-id') !== id) return [];
      if (background && document.hidden) document.querySelector('#movie_player video')?.pause();
      let best = [];
      for (const root of document.querySelectorAll(panels)) {
        if (root.closest('[hidden], [visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"]')) continue;
        const lines = extract(root, opened);
        if (lines.length > best.length) best = lines;
      }
      // Some layouts render segments outside the engagement panel host.
      if (!best.length) {
        best = [...document.querySelectorAll(segments)]
          .filter(row => !row.closest('[hidden], [visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"]'))
          .map(readRow).filter(Boolean);
      }
      if (best.length) {
        const value = best.join('\n');
        stable = previous === value ? stable + 1 : 0;
        if (stable >= 2) return best;
        previous = value;
      } else if (!opened) {
        const button = findButton();
        if (button && !button.disabled && button.getAttribute('aria-disabled') !== 'true') {
          button.click();
          opened = true;
        } else if (!expanded) {
          const expand = document.querySelector('ytd-watch-metadata #description-inline-expander #expand, ytd-watch-metadata #description #expand');
          if (expand) {
            expand.click();
            expanded = true;
          }
        }
      }
      await delay(350);
    }
    return [];
  }
  return {read, extract, findButton};
})();
if (typeof module !== 'undefined') module.exports = TranscriptPanel;
