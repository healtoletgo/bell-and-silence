'use strict';
const $=(s,e=document)=>e.querySelector(s);
let IMG={};
const pic=n=>{if(!IMG[n])throw new Error(`no picture called ${n}`);return IMG[n]};
const h=(t,a={},...kids)=>{const e=document.createElement(t);for(const[k,v]of Object.entries(a)){if(k==='class')e.className=v;else if(k==='html')e.innerHTML=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,k==='src'?pic(v):v)}e.append(...kids.flat().filter(x=>x!==null&&x!==undefined));return e};
const fail=(what,err)=>{console.error(what,err);$('#main').prepend(h('p',{role:'alert',class:'sev major'},`Could not ${what}: ${err&&err.message||err}. Reload the page.`))};
window.addEventListener('error',e=>fail('draw this page',e.error||e.message));
window.addEventListener('unhandledrejection',e=>fail('finish loading',e.reason));
const get=async n=>{const r=await fetch(n);if(!r.ok)throw new Error(`${n} answered ${r.status}`);return r.json()};
const SEV=['critical','major','minor','refinement'];
const LAYERS=['alignment','spacing','geometry','type','colour','hierarchy','grouping','affordance','accessibility'];
let F,D,M;
const BY=id=>F.filter(f=>f.screen===id).sort((a,b)=>SEV.indexOf(a.severity)-SEV.indexOf(b.severity));
const P=(...t)=>t.map(x=>h('p',{html:x}));
const UL=a=>h('ul',{},a.map(x=>h('li',{html:x})));
const table=(head,rows)=>h('div',{class:'scroll'},h('table',{},h('thead',{},h('tr',{},head.map(x=>h('th',{},x)))),h('tbody',{},rows.map(r=>h('tr',{},r.map(c=>h('td',{html:c})))))));
const fig=(src,cap,wide)=>h('figure',{class:wide?'w':''},h('img',{src,alt:cap,loading:'lazy'}),h('figcaption',{},cap));
const plates=l=>h('div',{class:'plates'},l.map(p=>fig(p.src,p.cap,p.w>500)));
const pl=g=>D.plates.filter(p=>p.group===g);
const link=f=>`<a href="#f-${f.id}">${f.id}</a>`;
function finding(f,open,pick){
  const d=h('details',{class:'f',id:'d-'+f.id},h('summary',{},h('span',{class:'id'},f.id),h('span',{style:'flex:1'},f.title),h('span',{class:'sev '+f.severity},f.severity)),
   h('dl',{},[['Place',f.place],['Seen',f.observation],['Evidence',f.evidence],['Principle',f.principle],['So what',f.consequence],['Do',f.recommendation],['Specification',f.specification],['Grade',`${f.confidence} confidence, ${f.effort} effort, ${f.kind}; layers: ${f.layers.join(', ')}`],['In the proposal',f.inProposal?'yes':'no']].flatMap(([k,v])=>[h('dt',{},k),h('dd',{},v)])),
   h('p',{},h('a',{href:S(f)},'Go to the place')));
  if(open)d.open=true;
  if(pick)d.addEventListener('toggle',()=>pick(d.open?f:null));
  return d;
}
const S=f=>f.screen==='messages'?'#messages':f.screen==='components'?'#components':'#s-'+f.screen;

/* ---- a screen's board ---- */
let view='Redlines',off=new Set();
function board(id,want){
  const b=D.boards[id],list=BY(id),wide=b.w>500;
  const root=h('div',{},h('h1',{},b.name),h('p',{},b.note));
  const views=['Original','Redlines',...(b.after?['Proposed','Comparison']:[]),'Specifications'];
  if(!views.includes(view))view='Redlines';
  const stage=h('div',{class:'stage'}),side=h('div',{class:'side'});
  let picked=want||null,flash=null;
  const bar=h('div',{class:'bar',role:'group','aria-label':'View'},views.map(v=>h('button',{'aria-pressed':v===view,onclick:()=>{view=v;draw()}},v)));
  root.append(bar,h('div',{class:'board'},stage,side));
  const frame=(src,alt)=>h('img',{src,alt,width:b.w,height:b.h});
  function marks(){
    const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox',`0 0 ${b.w} ${b.h}`);
    const el=(t,a)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);svg.append(e)};
    const tags=[],placed=[];
    for(const f of list){
      if(!f.layers.some(l=>!off.has(l))||!f.marks.length)continue;
      const sel=picked&&picked.id===f.id;
      for(const m of f.marks){
        for(const cls of ['mk under','mk']){
          if(m.t==='box'||m.t==='hatch'){const[x,y,w,hh]=m.r;el('rect',{x:x-2,y:y-2,width:w+4,height:hh+4,rx:4,class:cls,style:sel&&cls==='mk'?'stroke:#1f6788;stroke-width:3px':''});}
          else{const[x1,y1,x2,y2]=m.p;el('line',{x1,y1,x2,y2,class:cls,'stroke-dasharray':m.t==='line'?'5 4':'none'});}
        }
        if(m.t==='hatch'){const[x,y,w,hh]=m.r;for(let d=16;d<w+hh;d+=16)el('line',{x1:x+Math.max(0,d-hh),y1:y+Math.min(d,hh),x2:x+Math.min(d,w),y2:y+Math.max(0,d-w),class:'hz'});}
        if(m.t==='dist'){const[x1,y1,x2,y2]=m.p;tags.push(h('span',{class:'dl',style:`left:${(x1+x2)/2/b.w*100}%;top:${((y1+y2)/2-12)/b.h*100}%`},m.l+'px'));}
      }
      const m=f.marks[0];let x=m.r?m.r[0]:m.p[0],y=m.r?m.r[1]:m.p[1];
      x=Math.max(14,Math.min(b.w-14,x));y=Math.max(14,Math.min(b.h-14,y));
      while(placed.some(([a,c])=>Math.abs(a-x)<28&&Math.abs(c-y)<24))x+=28;
      placed.push([x,y]);
      tags.push(h('button',{class:'num','aria-pressed':!!sel,'aria-label':`${f.id}: ${f.title}`,style:`left:${x/b.w*100}%;top:${y/b.h*100}%`,onclick:()=>{picked=f;draw(true)}},f.id));
    }
    return [svg,...tags];
  }
  function draw(scroll){
    [...bar.children].forEach(c=>c.setAttribute('aria-pressed',c.textContent===view));
    stage.replaceChildren();side.replaceChildren();
    const cls='frame'+(wide?' wide':'');
    if(view==='Original')stage.append(h('div',{class:cls},frame(b.before,b.name+', as it is')));
    else if(view==='Proposed'){stage.append(h('div',{class:cls},frame(b.after,b.name+', proposed')));}
    else if(view==='Redlines'){
      const zoom=h('div',{class:'zoom'},frame(b.before,b.name+', with marks'),marks());
      const used=LAYERS.filter(l=>list.some(f=>f.marks.length&&f.layers.includes(l)));
      const layers=h('div',{class:'bar layers',role:'group','aria-label':'Layers',style:`max-width:${wide?844:390}px`},used.map(l=>h('button',{'aria-pressed':!off.has(l),onclick:()=>{off.has(l)?off.delete(l):off.add(l);draw()}},l)),used.length?h('button',{onclick:()=>{used.every(l=>!off.has(l))?used.forEach(l=>off.add(l)):off.clear();draw()}},used.every(l=>!off.has(l))?'Hide all':'All findings'):null);
      stage.append(layers,h('div',{class:cls},zoom));
      if(picked&&picked.marks.length){
        const m=picked.marks[0],cx=m.r?m.r[0]+m.r[2]/2:(m.p[0]+m.p[2])/2,cy=m.r?m.r[1]+m.r[3]/2:(m.p[1]+m.p[3])/2,k=1.8;
        const tx=Math.min(0,Math.max(1-k,.5-k*cx/b.w)),ty=Math.min(0,Math.max(1-k,.5-k*cy/b.h));
        zoom.style.transform=`translate(${tx*100}%,${ty*100}%) scale(${k})`;
        stage.append(h('div',{class:'bar'},h('button',{onclick:()=>{picked=null;draw()}},'Whole screen')));
      }
      if(!list.some(f=>f.marks.length))stage.append(h('p',{},'Nothing on this picture can carry a mark; the findings are beside it.'));
    }
    else if(view==='Comparison'){
      const box=h('div',{class:'cmp'+(wide?' wide':'')},h('img',{src:b.before,alt:'As it is'}),h('img',{src:b.after,alt:'Proposed',class:'top'}),h('i'),h('input',{type:'range',min:0,max:100,value:50,'aria-label':'Divider: left is the original, right is the proposal',oninput:e=>box.style.setProperty('--x',e.target.value+'%')}));
      const both=h('div',{class:'pair',style:'margin-top:24px'},fig(b.before,'As it is'),fig(b.after,'Proposed'));
      for(const i of both.querySelectorAll('img'))i.style.cssText=`width:${wide?560:300}px;max-width:100%;border:1px solid var(--line);border-radius:12px`;
      stage.append(h('p',{},'Drag, or use the arrow keys. Left: as it is. Right: proposed.'),box,both);
    }
    else{stage.append(h('div',{class:'side'},h('h3',{},'Specification'),table(['What','Value'],b.spec),h('h3',{},'Findings, as values'),table(['ID','Value'],list.map(f=>[link(f),f.specification.replace(/</g,'&lt;')]))));}
    if(view==='Proposed'||view==='Comparison')side.append(h('h3',{},'What the proposal does'),h('p',{},b.proposal),h('p',{class:'sev'},'A real render of a changed copy of the app'));
    side.append(h('h3',{},`${list.length} finding${list.length===1?'':'s'}`));
    for(const f of list)side.append(finding(f,picked&&picked.id===f.id,x=>{if(x&&(!picked||picked.id!==x.id)){picked=x;if(view==='Redlines')draw(true)}}));
    if(scroll)stage.scrollIntoView({block:'nearest'});
  }
  draw();return root;
}

/* ---- pages ---- */
const PAGES={
assessment(){const n=s=>F.filter(f=>f.severity===s).length;return h('div',{},h('h1',{},'Bell & Silence: visual craftsmanship'),
 P('Vesper. 31 December 2026. Build 1.0.0+577, commit b4ec61f (the brief said 576). The web app in headless Chrome, at 390×844 first.'),
 h('h2',{},'Verdict'),P('This is a calm product with a real voice: the practice page, About, the score’s spine and the skies are work to be proud of, and almost nothing shouts.','It is let down in the small drawing and at the edges: a slider that strikes through its own words, a passage that lies across Pause when the phone is turned, and messages that often speak the program’s language instead of the person’s.'),
 h('h2',{},'First look, written before any source'),UL(['Home is quiet and ordered; Sit is plainly first. The bell rows’ dark icons pull harder than Play.','The practice page is the best screen: one title, a few sentences, one button.','The editor’s head is crowded and two dark circles ask to be pressed.','The line through the slider words looks like a mistake.','Time is mostly a list of practices; the time itself is squeezed.','The player is lovely and nearly silent.']),
 h('h2',{},'What is best, with evidence'),UL(['<b>The practice page.</b> Title, words and controls share one 24px margin; Play sits on the centre axis; Edit’s text ends exactly on the stepper’s right edge (366px).','<b>About.</b> The finest composition in the app.','<b>The score’s spine.</b> START and END over their times; the sit is read top to bottom and tells the truth.','<b>The skies.</b> Words over a scene with no card and no scrim, and a player with almost no chrome.','<b>Failure cards.</b> What failed, the reason, Copy and Report, and they stay.','<b>Undo</b> in the passing message, and <b>Discard?</b> asked once, in place.','<b>Night.</b> Muted text 7.1:1 on the night ground; 44px targets throughout.']),plates(pl('about')),
 h('h2',{},'The five that matter most'),h('ol',{},['A1','W1','S2','T1','PL4'].map(i=>{const f=F.find(x=>x.id===i);return h('li',{},h('a',{href:'#f-'+i},`${f.id} ${f.title}`),`. ${f.consequence}`)})),
 P(`${F.length} findings: ${n('critical')} critical, ${n('major')} major, ${n('minor')} minor, ${n('refinement')} refinement. ${M.messages.length} messages judged, ${M.messages.filter(m=>m.verdict!=='clear').length} of them not clear.`),
 h('h2',{},'Three kinds of proposal'),table(['Kind','What it is','Cost'],[['<b>Refinement (recommended, rendered)</b>','Edges, weights, the slider, the sideways player, plain messages, two missing kinds. The same product, finished.','A day or so of small changes. Nothing moves that a person has learned.'],['Reorganisation','Time leads with time: the catalog becomes a short strip or a button; volumes leave the sky until paused.','Changes where things are. Worth a separate decision.'],['Reimagination','The score as the practice page itself, with no separate editor.','Large, and risks the best screen in the app. Not advised.']]),
 h('h2',{},'Fresh eyes on the proposals'),P('I looked again at each render and changed these:'),UL(['Message actions were first drawn in forest. They stopped looking pressable: withdrawn, lake blue stays.','The sideways passage first went to 20px on one long line, weak and hard to read; now 22px, 38 characters, balanced.','The Time height limit also shrank a session’s sheet; now only the catalog is held.','The 18px sheet title was added when the first fix still cut “Earth · ret…”.','Gold “Continue” was not caught on the first pass; found while checking its alignment.','The first halo change was measured, not judged by eye: 3.8:1 to 5.6:1 median.']))},
philosophy(){const belief=(t,say,where,kept,broken,pics)=>h('section',{},h('h2',{},t),h('p',{},say),h('p',{class:'sev',style:'text-transform:none;letter-spacing:0'},'Written: '+where),h('p',{html:'<b>Kept.</b> '+kept}),h('p',{html:'<b>Broken.</b> '+broken}),h('div',{class:'plates'},pics.map(([s,c])=>fig(s,c))));
 const b=n=>`img/before-${n}.jpg`,s=n=>`img/s-${n}.jpg`,id=i=>link(F.find(f=>f.id===i));
 return h('div',{},h('h1',{},'The design philosophy'),P('Bell & Silence is not an immersive world. It is a quiet, plain thing for people who come to sit, including people with no patience for software. Words and familiar forms carry the meaning; the sky keeps time. These are its beliefs, in its own words, and how each fares.'),
 belief('Quiet first','“The content is the page. Chrome stays out of the way: few filled buttons, everything else secondary.”','style guide, Principles (src/guide/guide.html)','The practice page; the player.',`The editor has two filled discs (${id('E2')}); Time is mostly catalog (${id('T1')}).`,[[b('practice'),'Kept'],[b('editor'),'Broken']]),
 belief('A screen’s one filled disc is its main act','“Minimalist, Zen: simple, elegant, obvious.” No explanatory text.','DESIGN.md, A quieter Home and bell page (line 2050)','Home has no filled disc and needs none; the practice page has exactly one.',`Editor (${id('E2')}). The disc is 76px, 44px and 44px, while the same file says 56 (${id('P2')}).`,[[b('home'),'Kept'],[b('player'),'Kept']]),
 belief('Words over a scene keep the scene’s light','“No scrims and no cards: the scene keeps its light.” With your standing rule: whatever covers a scene must be readable.','DESIGN.md, decision 5 (line 817)','Words over Earth and the dark skies are perfectly readable.',`Noon sky (${id('PL4')}); sideways, the words cover the controls (${id('A1')}).`,[[s('words-kind'),'Kept'],[b('across'),'Broken']]),
 belief('One word, one meaning','“Every word, control and gesture has one job, everywhere. Two words for one thing is a defect.”','style guide, Principles','Report means one thing everywhere. Strike, Play, Continue, Resume are steady.',`Earth is a bell and a scene (${id('V1')}); “definition”, “Score”, “patch”, “built” name things no screen shows (see Messages).`,[[b('catalog'),'Two Earths live here']]),
 belief('Show the real result','“Durations and times are the laid-out ones. Nothing pretends.”','style guide, Principles','START and END are true times; a sheet shows the bell as it will ring.',`A one-second sit looks playable and says nothing (${id('E5')}). DESIGN line 1238 asks for red and a disabled Play.`,[[b('editor'),'Kept'],[b('short'),'Broken']]),
 belief('Never a silent failure, said in a sentence','Passing: past tense. Failure: “Could not ‹verb› ‹object›: ‹reason›.”, and it stays with Copy and Report.','DESIGN.md, When something goes wrong (line 611) and Messages (line 637)','Every failure raised was shown, stayed, and could be copied. This is rare and good.',`The reason is often the machine’s (${id('W1')}, ${id('W2')}).`,[['img/s-discard-confirm.jpg','Asked plainly'],[b('failure'),'The machine speaking']]),
 belief('Each colour has one job','Gold: bells and changes. Sage: controls. Lake blue: selection.','DESIGN.md, Scales and colour jobs (line 672)','Gold bells and gold change dots read at once.',`“Continue” is gold (${id('C2')}); Strike is ink (${id('H2')}); a chosen chip has a green edge (${id('S3')}); Undo and Report are selection blue. The style guide still gives sage the chosen option.`,[[b('bell'),'Three colours in one sheet']]),
 belief('One scale','Type 12 to 40 in eight steps; spacing on a 4px grid; three radii.','DESIGN.md, Scales and colour jobs','Rows, captions and spacing keep it well.',`34, 24, 16.8 and 26.1px type; a 12px radius on the QR frame (${id('P1')}).`,[]),
 belief('Familiar forms, honestly priced','“When it sets, you are done.” “No account, no ads, no tracking.”','store/apple/description.txt, promotional.txt','The sun is the clock; no sign-in anywhere; About says who makes it.','The volume capsule can hide the sun (sideways). The end says nothing in words, by choice.',[[s('player-end'),'The end']]),
 h('h2',{},'Where the written design is out of date'),UL(['Brand: “Home opens on the stacked logo” and hills behind Home. Home now opens on a one-line mark and no hills.','Play’s size: 56px in DESIGN, 44px in the style guide, 76px on the practice page.','Page slide: 300ms in the style guide; --calm-page is 0.8s in the CSS.']))},
coverage(){return h('div',{},h('h1',{},'Coverage'),P('Sizes: 390×844 (all screens), 360×740, 844×390, 820×1180, 1280×800. Day throughout; night for Home, practice page and editor. Sample sessions were made for this audit; the clock was shifted by script to make them.'),
 table(['Area','Looked at','How'],[['Home, Continue, ⋯ menu, search','yes','photographed, measured'],['Devices','yes, in a browser','the shell’s QR view not seen'],['Practice page, duration forms','yes',''],['Editor, catalog, drag, too short','yes','drag by touch emulation'],['Sheets: bell, silence, breath, heart, text, image, group','yes','sound and video parts: no'],['Time, session, rating, notes','yes',''],['Player, scenes, words, volumes, pause, discard, end','yes','muted; motion judged from stills'],['About','yes',''],['Messages','75 listed','14 raised, 61 read from source']]),
 h('h2',{},'Sizes'),plates(pl('sizes')),h('h2',{},'Night'),plates(pl('night')))},
messages(){const root=h('div',{},h('h1',{},'Messages'),P('Every line the app says to someone: passing messages, failure cards, refusals, empty states, hints, the report, and the apps’ own. Found by searching the source for toast(, fail(, throw new Error, title= and placeholders, and the native code for reject and problem; then raised in the running app where that was cheap. Each is judged for two readers: the person, and a helper (human or model) who has only the message or the copied report.','Short version: the passing messages are mostly good. The failures have good headings and weak reasons, because the reason is whatever the machine said. Put a plain sentence on the card and keep the machine’s words in the report, which must also say what the person was doing.'),h('h2',{},'Missing: nothing is said'),UL(M.missing));
 let show='all';const out=h('div');
 const bar=h('div',{class:'bar'},['all','wrong','unclear','clear','raised'].map(v=>h('button',{'aria-pressed':v===show,onclick:e=>{show=v;[...bar.children].forEach(c=>c.setAttribute('aria-pressed',c===e.target));draw()}},v)));
 function draw(){out.replaceChildren();let g='';for(const m of M.messages){if(show!=='all'&&m.verdict!==show&&m.how!==show)continue;if(m.group!==g){g=m.group;out.append(h('h2',{},g))}
   out.append(h('div',{class:'msg'},h('div',{},h('q',{},m.text),h('div',{class:'meta'},`${m.when} · ${m.where} · ${m.how==='raised'?'raised in the app':'read from source'}`),h('div',{},h('span',{class:'sev v '+m.verdict},m.verdict),m.why?' '+m.why:''),m.rewrite?h('div',{class:'new'},m.rewrite):null),m.shot?h('button',{class:'thumb','aria-label':'Enlarge the picture of this message','aria-pressed':'false',onclick:e=>{const b=e.currentTarget;b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true')}},h('img',{src:`img/m-${m.shot}.jpg`,alt:m.text,loading:'lazy'})):h('div')))}}
 draw();root.append(h('h2',{},'The register'),bar,out,h('h2',{},'The cards, before and after'),plates(pl('msg')));return root},
components(){const g=[...new Set(D.components.map(c=>c.group))];return h('div',{},h('h1',{},'Components'),P('Cut from the real pictures and shown at their real sizes beside each other, so differences show.'),g.map(n=>h('section',{},h('h2',{},n),h('div',{class:'comps'},D.components.filter(c=>c.group===n).map(c=>h('figure',{},h('img',{src:c.src,width:c.w,alt:c.label}),h('figcaption',{},c.label)))))),
 h('h2',{},'What differs that should not'),UL(['Filled discs in three sizes.','Titles at 34, 24 and 22px, and two kinds of capitals.','Glyph discs at 40 and 46px; practices all wear one glyph.','Text buttons in muted ink (Edit), ink (Done) and lake blue (Undo): three looks for “press this word”.']),BY('components').map(f=>finding(f)),h('h2',{},'Other screens and states'),plates(pl('menus')),plates(pl('player')),plates(pl('states')))},
system(){const sw=c=>`<span class="swatch" style="background:${c}"></span>`;return h('div',{},h('h1',{},'Design system'),P('The system is small and mostly kept. These are the rules to write down or mend.'),
 h('h2',{},'Colour, measured'),table(['Pair','Contrast','Judgement'],[[sw('#646a5b')+'muted on cloud','5.3:1','good'],[sw('#7a8f63')+'sage on cloud','3.4:1','enough for icons, not small text'],[sw('#7a8f63')+'sage on sand','3.1:1','at the floor'],[sw('#b88a35')+'gold on sand, day','2.7:1','fails for a glyph; use #9a7026 (3.9:1)'],[sw('#d6a64b')+'gold “Continue”','1.9:1','fails'],[sw('#1f6788')+'lake on cloud','5.5:1','good']]),
 h('h2',{},'Rules'),table(['Rule','Today','Proposed'],[['Reading margin','16, 18 and 24px','24px for reading, 16px for rows'],['Filled disc','76 / 44 / 44, “56” and “44” written','76 on the practice page, 44 elsewhere; write it'],['Screen title','34 / 24 / 22px','one step of the scale per level'],['Slider edge','full-height line','two 9px ticks'],['Filled discs per screen','editor has two','one'],['Unit symbols','capitalised in the player','never'],['Words over a scene','one shadow','the closer halo; a band on short screens']]),
 h('h2',{},'Motion'),P('Read from the CSS only: page slides 0.8s, reduced motion has seven rules. Motion was not judged by eye.'))},
next(){return h('div',{},h('h1',{},'What to do first'),table(['Order','Do','Findings','Size'],[['1','Give a passage its own band on a short screen','A1','minutes'],['2','Plain words on every failure; the report says screen and last action','W1 W2 E3','a few hours'],['3','Slider ticks; the halo; Continue’s columns and colour','S2 B2 PL4 C1 C2','an hour'],['4','Add breath and heart to “Based on”','B1','minutes'],['5','Decide what “too short” means and show it','E5','a decision, then small'],['6','Let Time lead with time','T1 T2','small'],['7','Keyboard on the score','E6','medium'],['8','The rest of the edges and weights','H1 H2 H4 E1 E2 S1 D1 PL1','an hour']]),
 P('The proposals are uncommitted in the bellandsilence-vesper worktree (branch vesper). They build; they were not type-checked or tested, and are sketches to port, not code to merge.'))},
findings(){let sev='all',lay='all',q='',sort='severity';const out=h('div');
 const sel=(label,opts,set)=>h('label',{},label+' ',h('select',{onchange:e=>{set(e.target.value);draw()}},opts.map(o=>h('option',{value:o},o))));
 function draw(){let l=F.filter(f=>(sev==='all'||f.severity===sev)&&(lay==='all'||f.layers.includes(lay))&&JSON.stringify([f.id,f.title,f.observation,f.screen]).toLowerCase().includes(q));
  l=[...l].sort((a,b)=>sort==='severity'?SEV.indexOf(a.severity)-SEV.indexOf(b.severity):sort==='screen'?a.screen.localeCompare(b.screen):a.id.localeCompare(b.id,undefined,{numeric:true}));
  out.replaceChildren(h('p',{},`${l.length} of ${F.length}`),...l.map(f=>finding(f)))}
 draw();return h('div',{},h('h1',{},'All findings'),P('Also as <a href="findings.json" target="_blank">findings.json</a>.'),h('div',{class:'bar'},sel('Severity',['all',...SEV],v=>sev=v),sel('Layer',['all',...LAYERS],v=>lay=v),sel('Sort by',['severity','screen','ID'],v=>sort=v),h('input',{type:'search',placeholder:'Find','aria-label':'Find a finding',oninput:e=>{q=e.target.value.toLowerCase();draw()}})),out)},
missed(){return h('div',{},h('h1',{},'Not examined, and in doubt'),h('h2',{},'Not examined'),UL(['Real devices; touch feel; the notch and home bar.','Sound, entirely.','Motion smoothness and timing by eye; reduced motion.','Hover and pressed states, mostly.','The Watch, iPhone, Android and desktop apps: their messages were read from source only.','Apple Health; sync and join between devices; recording a bell; video, custom image and sound parts.','Speed.']),h('h2',{},'In doubt'),UL(['E4: that a new part lands off screen was seen only with the catalog closed by script.','D2: which device scans which; check before changing the sentence.','The sideways passage was put into the player by script (it is one of the app’s own); the draw that shows it in real use is by chance.','Contrast over a sky was sampled from pixels beside the letters of one passage at one hour.','The last halo and Continue changes were judged on one picture each.']))}
};
const SCREENS=['home','continue','devices','practice','editor','added','short','bell','breath','time','session','player','passage','across'];
function nav(){
  const a=(hash,label,n)=>h('a',{href:'#'+hash},h('span',{},label),n?h('small',{},String(n)):null);
  $('#nav').replaceChildren(h('h4',{},'Report'),a('assessment','Assessment'),a('philosophy','Design philosophy'),a('coverage','Coverage'),h('h4',{},'Screens'),...SCREENS.map(s=>a('s-'+s,D.boards[s].name,BY(s).length)),h('h4',{},'Across the app'),a('messages','Messages',M.messages.filter(m=>m.verdict!=='clear').length),a('components','Components'),a('system','Design system'),a('next','What to do first'),a('findings','All findings',F.length),a('missed','Not examined'));
}
function route(){
  let k=location.hash.slice(1)||'assessment',node;
  if(k==='main')return;
  if(k.startsWith('f-')){const f=F.find(x=>x.id===k.slice(2));if(!f){k='findings';node=PAGES.findings()}else if(D.boards[f.screen]){view='Redlines';off.clear();node=board(f.screen,f);k='s-'+f.screen}else{k=f.screen==='messages'?'messages':'components';node=PAGES[k]();node.prepend(finding(f,true))}}
  else if(k.startsWith('s-')&&D.boards[k.slice(2)])node=board(k.slice(2));
  else{if(!PAGES[k])k='assessment';node=PAGES[k]()}
  $('#main').replaceChildren(node);
  for(const a of $('#nav').querySelectorAll('a'))a.getAttribute('href')==='#'+k?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');
  $('#nav').classList.remove('open');$('#menuBtn').setAttribute('aria-expanded','false');window.scrollTo(0,0);
}
$('#menuBtn').addEventListener('click',()=>{const o=$('#nav').classList.toggle('open');$('#menuBtn').setAttribute('aria-expanded',o)});
Promise.all([get('findings.json'),get('data.json'),get('messages.json'),get('images.json')]).then(([f,d,m,i])=>{F=f;D=d;M=m;IMG=i;nav();window.addEventListener('hashchange',route);route()}).catch(e=>fail('load the report',e));
