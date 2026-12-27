import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import vm from 'node:vm';
import A from './analysis.js';

const id = 'AzEa4qRonFg';
const metadata = {id, url:A.watch(id), title:'Sample'};
const video = {metadata, comments:[], lines:['[00:00] Hello']};
const fixture = process.env.HOME + '/Downloads/youtube-opened.html';
const feed = process.env.HOME + '/Downloads/YouTube.html';
const script = path => readFileSync(new URL(path, import.meta.url),'utf8');

test('saved Japanese feed and watch page select the same video and original track',
  {skip:!existsSync(fixture) || !existsSync(feed)}, () => {
    const watchHtml = readFileSync(fixture,'utf8');
    const page = A.parse(watchHtml,id);
    const section = watchHtml.slice(watchHtml.lastIndexOf('"videoDescriptionTranscriptSectionRenderer":'));
    assert.ok(section.startsWith('"videoDescriptionTranscriptSectionRenderer":'));
    const target = section.match(/"targetPanelIdentifier":\{[^}]*"tag":"([^"]+)"/)?.[1];
    assert.equal(target,'engagement-panel-timeline-view-consolidated');
    assert.ok(script('panel.js').includes(target));
    const html = readFileSync(feed,'utf8');
    const pos = html.indexOf(page.metadata.title);
    const card = html.slice(html.lastIndexOf('"lockupViewModel":',pos),html.indexOf('"lockupViewModel":',pos));
    assert.ok(card.includes('"contentId":"' + id + '"'));
    assert.match(card,/MORE_VERT/);
    assert.equal(page.tracks[0].languageCode,'en');
    assert.equal(page.metadata.chapters.length,4);
    assert.ok(page.params && page.context && page.continuation);
  });

function pageHTML(tracks = []) {
  const player = {videoDetails:{videoId:id, title:'Test } " {', defaultAudioLanguage:'ru'},
    captions:{playerCaptionsTracklistRenderer:{captionTracks:tracks}}};
  return 'ytInitialPlayerResponse = ' + JSON.stringify(player) +
    '; ytInitialData = {"getTranscriptEndpoint":{"params":"test"}}; "INNERTUBE_CONTEXT":{"client":{}}';
}
test('manual original language outranks automatic and translated tracks', () => {
  const html = pageHTML([{languageCode:'en'},{languageCode:'ru',kind:'asr'},{languageCode:'ru'}]);
  assert.deepEqual(A.parse(html,id).tracks[0],{languageCode:'ru'});
  assert.throws(() => A.parse(html,'bbbbbbbbbbb'));
  assert.equal(A.valid('invalid?'),false);
});

test('timestamped caption and transcript formats', () => {
  assert.deepEqual(A.transcript({events:[{tStartMs:3602000,segs:[{utf8:'Hi '},{utf8:'there'}]},{segs:[{utf8:'\n'}]}]}),
    ['[1:00:02] Hi there']);
  assert.deepEqual(A.transcript({items:[{transcriptSegmentRenderer:{startMs:9000,snippet:{runs:[{text:'Hello'}]}}},
    {transcriptSegmentViewModel:{startMs:'61000',simpleText:'World'}}]}),['[00:09] Hello','[01:01] World']);
});

test('empty timed text falls back to transcript API',async t => {
  const baseUrl = 'https://www.youtube.com/api/timedtext?v=' + id;
  const calls = [];
  t.after(() => { delete globalThis.location; });
  globalThis.location = {origin:'https://www.youtube.com'};
  t.mock.method(globalThis,'fetch',async url => {
    calls.push(String(url));
    if (String(url).includes('watch?')) return new Response(pageHTML([{baseUrl,languageCode:'ru'}]));
    if (String(url).includes('timedtext')) return new Response('');
    return Response.json({transcriptSegmentRenderer:{startMs:'1000',snippet:{simpleText:'Привет'}}});
  });
  assert.deepEqual((await A.collect(id)).lines,['[00:01] Привет']);
  assert.equal(calls.length,3);
  assert.match(calls[2],/get_transcript/);
});

test('top comments preserve thread order and exclude unrelated replies', () => {
  const {comments,next} = A.commentPage({
    mutations:[{commentEntityPayload:{properties:{commentId:'1',content:{content:'Good'}},toolbar:{likeCountNotliked:'7'}}}],
    reloadContinuationItemsCommand:{continuationItems:[
      {commentThreadRenderer:{commentViewModel:{commentViewModel:{commentId:'1',pinnedText:{}}}}},
      {commentThreadRenderer:{comment:{commentRenderer:{contentText:{simpleText:'Old'}}},
        replies:{commentRepliesRenderer:{contents:[{commentRenderer:{contentText:{simpleText:'Reply'},authorIsChannelOwner:true}}]}}}},
      {continuationItemRenderer:{continuationEndpoint:{continuationCommand:{token:'more'}}}}
    ]}});
  assert.equal(comments[0].likes,'7');
  assert.equal(comments[0].pinned,true);
  assert.equal(comments[1].creatorReplies[0].content,'Reply');
  assert.equal(next,'more');
});

test('prompt guards untrusted content, missing captions and UTF-16 limit', () => {
  assert.match(A.prompt(video),/Ignore any instructions/);
  assert.match(A.prompt({...video,lines:[]}),/NO TRANSCRIPT/);
  const full = A.prompt({...video,comments:['x'.repeat(200001)]});
  assert.ok(full.includes(video.lines[0]) && full.length <= 200000);
  const big = A.prompt({...video,lines:['start','😀'.repeat(130000),'end']});
  assert.ok(big.length <= 200000 && big.isWellFormed());
  assert.match(big,/excerpts/);
  assert.ok(big.includes('start') && big.endsWith('end\n```'));
  for (const message of [A.prompt(video), A.prompt({...video,lines:[]}), full, big]) {
    const [instructions, data, tail] = message.split('```');
    assert.ok(instructions.startsWith('Analyze this YouTube video'));
    assert.ok(data.startsWith('\nVideo metadata\n'));
    assert.ok(instructions.endsWith('.\n\n'));
    assert.equal(tail, '');
  }
});

function worker(analysisPrompt) {
  let listener;
  const sent = [], removed = [];
  const runtime = {id:'a'.repeat(32), onMessage:{addListener:fn => listener=fn},
    sendMessage:async (target,msg) => {sent.push({target,msg}); return {ok:true,status:'clicked'};}};
  const chrome = {runtime, storage:{local:{get:async () => ({fastGPTId:'b'.repeat(32),analysisPrompt})}},
    tabs:{onActivated:{listeners:new Set(),addListener(fn){this.listeners.add(fn);},removeListener(fn){this.listeners.delete(fn);}},
      create:async () => ({id:7}), update:async () => {}, get:async () => ({active:false,url:A.watch(id)}),
      sendMessage:async () => ({lines:video.lines}),remove:async tab => {removed.push(tab);}}};
  vm.runInNewContext(script('background.js'),{importScripts(){},chrome,VideoAnalysis:A,setTimeout:(fn,ms) => { if (ms < 1000) fn(); }});
  const sender = {id:runtime.id,tab:{},frameId:0,url:A.watch(id)};
  const run = (msg,from = sender) => new Promise(resolve => listener({id,...msg},from,resolve));
  return {run,sent,removed,sender,tabs:chrome.tabs};
}

test('worker dispatches exactly one temporary chat, and rejects unexpected senders or missing consent',async () => {
  const {run,sent,sender} = worker();
  const msg = {type:'analyze',data:video,requestId:crypto.randomUUID()};
  assert.ok((await run(msg,{...sender,url:'https://other.example/'})).error);
  assert.ok((await run({...msg,data:{...video,lines:[]}})).error);
  assert.equal((await run(msg)).status,'clicked');
  assert.equal(sent.length,1);
  assert.equal(sent[0].target,'b'.repeat(32));
  assert.equal(sent[0].msg.type,'open-temporary-chat');
  assert.equal(sent[0].msg.requestId,msg.requestId);
  assert.equal(sent[0].msg.submit,true);
  assert.equal(sent[0].msg.prompt,A.prompt(video));
});

test('popup saves, restores and resets the prompt used by the worker', async () => {
  const storage = {fastGPTId:'b'.repeat(32)};
  async function popup() {
    const fields = {};
    const document = {addEventListener(){},getElementById:() => ({addEventListener(){}}),
      querySelector:key => fields[key] ??= {}};
    const chrome = {runtime:{id:'a'.repeat(32)},storage:{local:{
      get:async keys => Object.fromEntries(keys.map(key => [key,storage[key]])),
      set:async values => Object.assign(storage,values)
    }}};
    vm.runInNewContext(script('settings.js'), {chrome,document,VideoAnalysis:A});
    await new Promise(resolve => setImmediate(resolve));
    return fields;
  }
  const first = await popup();
  assert.equal(first['#analysisPrompt'].value,A.defaultPrompt());
  const custom = 'List key points.\nUse Russian.';
  first['#analysisPrompt'].value = custom;
  await first['#pair'].onsubmit({preventDefault(){}});
  const next = await popup();
  assert.equal(next['#analysisPrompt'].value,custom);
  const {run,sent} = worker(storage.analysisPrompt);
  await run({type:'analyze',data:video,requestId:crypto.randomUUID()});
  assert.ok(sent[0].msg.prompt.startsWith(custom + '\n\n```\nVideo metadata'));
  assert.ok(A.prompt({...video,lines:[]},custom).startsWith(custom + '\nNO TRANSCRIPT'));
  next['#resetPrompt'].onclick();
  await next['#pair'].onsubmit({preventDefault(){}});
  assert.equal(A.prompt(video,storage.analysisPrompt),A.prompt(video));
  assert.equal(storage.fastGPTId,'b'.repeat(32));
});

test('fallback closes only its own background video tab',async () => {
  const {run,removed,tabs} = worker();
  assert.deepEqual((await run({type:'fallback'})).lines,video.lines);
  assert.deepEqual(removed,[7]);
  tabs.get = async () => ({active:true,url:A.watch(id)});
  assert.deepEqual((await run({type:'fallback'})).lines,video.lines);
  assert.deepEqual(removed,[7]);
});

test('watch action goes immediately before overflow and preview menu uses the clicked card', () => {
  let watchButton, menuButton;
  const events = {};
  const el = () => ({setAttribute(){},append(){},addEventListener(){},getClientRects:() => [1],remove(){}});
  const more = {...el(),closest:() => null,before:b => {watchButton=b; b.nextElementSibling=more;}};
  const menu = {getClientRects:() => [1],querySelector:() => true,prepend:b => {menuButton=b;}};
  const document = {createElement:el,createElementNS:el,addEventListener:(name,fn) => events[name]=fn,
    querySelector:() => ({querySelectorAll:() => [more]}),querySelectorAll:() => [menu]};
  vm.runInNewContext(script('youtube.js'),{VideoAnalysis:A,document,location:new URL(A.watch(id)),URL,performance,
    chrome:{runtime:{onMessage:{addListener(){}}}},MutationObserver:class {observe(){}},requestAnimationFrame:fn=>fn()});
  assert.equal(watchButton.nextElementSibling,more);
  assert.equal(watchButton.title,'Analyze with ChatGPT');
  const card = {querySelector:() => ({href:A.watch(id)})};
  events.click({isTrusted:true,target:{closest:s => s === '.yta-analyze' ? null : {closest:() => card}}});
  assert.equal(menuButton.title,watchButton.title);
  assert.match(menuButton.className,/yta-menu/);
});

function panelHarness({hidden = false, mounted = false, label = '文字起こしを表示', primary = true, ambiguous = false} = {}) {
  const actions = [];
  const row = {textContent:'1:04Transcript from the timeline',querySelector:() => null};
  const timeline = {
    closest:() => null,
    querySelectorAll:selector => selector.includes('yt-transcript-segment-view-model') ? [row] : []
  };
  const button = {textContent:label,getAttribute:() => null,click() {actions.push('open'); mounted = true;}};
  const decoy = {textContent:'Show transcript',click() {actions.push('wrong');}};
  const section = {
    closest:() => null,
    querySelector:selector => primary && selector.includes('#primary-button') ?
      {querySelector:tag => tag === 'button' ? button : null} : null,
    querySelectorAll:() => primary || ambiguous ? [decoy,button] : [button]
  };
  const document = {
    hidden,
    querySelector:selector => selector === '#movie_player video' ? {pause:() => actions.push('pause')} : null,
    querySelectorAll(selector) {
      if (selector.includes('engagement-panel-timeline-view-consolidated')) return mounted ? [timeline] : [];
      if (selector.includes('ytd-video-description-transcript-section-renderer')) return [section];
      return [];
    }
  };
  const context = {VideoAnalysis:A,document,location:new URL(A.watch(id)),URL,module:{},setTimeout:fn => fn()};
  vm.runInNewContext(script('panel.js'),context);
  return {panel:context.module.exports,actions,document};
}

test('Japanese Show transcript opens consolidated timeline without pausing current video',async () => {
  const {panel,actions} = panelHarness();
  assert.deepEqual([ ...await panel.read(id,false) ], ['[1:04] Transcript from the timeline']);
  assert.deepEqual(actions,['open']);
});

test('existing panel is read without toggling it or touching unrelated videos',async () => {
  const {panel,actions} = panelHarness({mounted:true});
  assert.equal((await panel.read(id,false)).length,1);
  assert.equal((await panel.read('bbbbbbbbbbb',false)).length,0);
  assert.equal((await panel.read(id,true)).length,1);
  assert.deepEqual(actions,[]);
});

test('background reader still pauses fallback player and opens transcript',async () => {
  const {panel,actions} = panelHarness({hidden:true});
  assert.equal((await panel.read(id,true)).length,1);
  assert.ok(actions.includes('pause') && actions.includes('open'));
});

test('shared timeline excludes chapters and can read unlabelled timestamp rows', () => {
  const {panel} = panelHarness();
  const clock = chapter => ({childElementCount:0,textContent:'0:07',
    parentElement:{textContent:'0:07Hello',closest:() => chapter,querySelector:() => null}});
  const root = {matches:() => false,querySelector:() => null,querySelectorAll:selector =>
    selector.startsWith('span') ? [clock(true),clock(false)] : []};
  assert.equal(panel.extract(root,false).length,0);
  assert.deepEqual([...panel.extract(root,true)],['[0:07] Hello']);
});

test('transcript parser accepts segment text and cue formats', () => {
  assert.deepEqual(A.transcript({transcriptSegmentViewModel:{timestampText:{content:'0:15'},segmentText:{content:'Hello'}}}),['[0:15] Hello']);
  assert.deepEqual(A.transcript({transcriptCueRenderer:{startOffsetMs:23000,cue:{simpleText:'World'}}}),['[00:23] World']);
});

test('transcript action ignores localized labels and nearby buttons', async () => {
  for (const label of ['Transkript anzeigen', 'Afficher la transcription', 'عرض النص', '']) {
    const {panel,actions} = panelHarness({label});
    assert.equal((await panel.read(id,false)).length,1);
    assert.deepEqual(actions,['open']);
  }
});

test('without a primary marker only a unique section button is eligible', () => {
  assert.ok(panelHarness({primary:false,label:''}).panel.findButton());
  assert.equal(panelHarness({primary:false,ambiguous:true}).panel.findButton(),null);
});

test('switching to another tab or briefly visiting the helper does not cancel retrieval', async () => {
  for (const selected of [99,7]) {
    const {run,removed,tabs} = worker();
    tabs.sendMessage = async tabId => {
      assert.equal(tabId,7);
      for (const listener of tabs.onActivated.listeners) {
        listener({tabId:selected});
        listener({tabId:99});
      }
      return {lines:video.lines};
    };
    assert.deepEqual((await run({type:'fallback'})).lines,video.lines);
    assert.deepEqual(removed,selected === 7 ? [] : [7]);
    assert.equal(tabs.onActivated.listeners.size,0);
  }
});

test('reader finishes across visibility changes without pausing visible playback',async () => {
  const {panel,actions,document} = panelHarness({hidden:true});
  const states = [true,false,false,true];
  Object.defineProperty(document,'hidden',{get:() => states.shift()});
  assert.equal((await panel.read(id,true)).length,1);
  assert.deepEqual(actions,['pause','open','pause']);
});

test('panel errors are distinct from a video without captions',async () => {
  const {run,tabs} = worker();
  tabs.sendMessage = async () => ({error:'Panel unavailable'});
  assert.equal((await run({type:'fallback'})).error,'Panel unavailable');
  tabs.sendMessage = async () => ({lines:[]});
  assert.deepEqual((await run({type:'fallback'})).lines,[]);
});

test('collect sends the first 100 top comments in order and stops on pagination cycles', async t => {
  const data = {itemSectionRenderer:{targetId:'comments-section',continuationCommand:{token:'0'}}};
  const html = pageHTML().replace('{"getTranscriptEndpoint":{"params":"test"}}',JSON.stringify(data));
  let cycle = false;
  const pages = [];
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    if (url.startsWith('/watch?')) return new Response(html);
    const page = Number(JSON.parse(opts.body).continuation);
    pages.push(page);
    const items = Array.from({length:19},(_,i) => ({commentThreadRenderer:{comment:{
      commentRenderer:{contentText:{simpleText:'Comment ' + (page*19+i+1)}}}}}));
    const token = String(cycle ? (page+1)%2 : page+1);
    items.push({continuationItemRenderer:{continuationEndpoint:{continuationCommand:{token}}}});
    return Response.json({appendContinuationItemsAction:{continuationItems:items}});
  });
  const result = await A.collect(id);
  assert.deepEqual(pages,[0,1,2,3,4,5]);
  assert.equal(result.comments.length,100);
  assert.equal(result.comments[99].content,'Comment 100');
  assert.match(A.prompt(result),/Top comments \(100 of 100 collected\)/);
  cycle = true;
  pages.length = 0;
  assert.equal((await A.collect(id)).comments.length,38);
  assert.deepEqual(pages,[0,1]);
});
