// Drawn, not built: the sky any page gets, and one row for every list.
const Q=new URLSearchParams(location.search),$=(s,r=document)=>r.querySelector(s),page=$('#page');
const ui={page:Q.get('page')||'home',look:Q.get('look')||'1',theme:Q.get('theme')||'day',drift:+(Q.get('drift')??.5),none:Q.get('none')==='1',hand:Q.get('hand')==='1',open:'',ask:'',gone:[],ren:false,mine:'',imp:false};
const I=(d)=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ic={check:I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),back:I('<path d="M15 5l-7 7 7 7"/>'),plus:I('<path d="M12 5v14M5 12h14"/>'),chev:I('<path d="M7 10l5 5 5-5"/>'),pen:I('<path d="M14.5 5.5l4 4L8 20H4v-4zM12.5 7.5l4 4"/>'),bell:I('<path d="M4 11h16a8 7 0 0 1-16 0zM9 20h6M14 6l4-3"/>'),
 undo:I('<path d="M9 7L5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-2"/>'),phone:I('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),tablet:I('<rect x="4.5" y="2.5" width="15" height="19" rx="2"/><path d="M11 18.5h2"/>'),computer:I('<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/>'),
 heart:I('<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>'),out:I('<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 13v6.5h14V13"/>'),into:I('<path d="M12 3.5V15M7.5 10.5L12 15l4.5-4.5M5 13v6.5h14V13"/>'),copy:I('<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V7a2 2 0 0 1 2-2h8"/>'),
 scan:I('<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5M7.5 12h9"/>'),
 time:I('<path d="M2.5 20.5h19"/><path d="M3.5 17A8.5 10.5 0 0 1 20.5 17" stroke-width="1.4"/><circle cx="7.2" cy="8.3" r="4" fill="var(--gilded)" stroke="none"/>'),
 play:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.4-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5z"/></svg>',
 dots:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></svg>'};
const MARK='<svg class="mk" viewBox="0 0 100 72" aria-hidden="true"><path d="M8 34H92A42 38 0 0 1 8 34Z" fill="var(--mark)"/><circle cx="50" cy="13" r="12" fill="var(--gilded)"/></svg>';

/* ---- the row ---- */
/** One row, whatever it is of: a name, what there is to say, its line, the word at the line's end, and one act. */
const row=({name,say,warn,line,word,act,lead,go='',href,more})=>{
 const tag=href?'a':go?'button':'div';
 return `<li><div class="row">${lead?`<span class="lead">${lead}</span>`:''}<${tag} class="open"${href?` href="${href}" target="_blank" rel="noopener"`:go?` type="button" data-go="${go}"`:''}><span class="nm">${name}</span>${say?`<span class="say${warn?' warn':''}">${say}</span>`:''}<span class="ln${line?line.full?' full':'':' bare'}"${line?` style="--y:${line.y}px"`:''}>${line?.ink||''}${word?`<em>${word}</em>`:''}${line?.full?'':'<i></i>'}</span></${tag}>${act||''}</div>${more||''}</li>`};
const list=(rows)=>`<ul class="list">${rows.join('')}</ul>`;
/** A line comes down to the level of the silence that follows it. */
const settle=(body,w,y,over)=>{let last=0;const k=(x)=>{const u=Math.min(1,Math.max(0,(x-(w-over))/over));return u*u*(3-2*u)};
 return body.replace(/ d="([^"]+)"/,(_,d)=>` d="${d.replace(/(-?[\d.]+) (-?[\d.]+)/g,(_,a,b)=>`${a} ${(last=+b+(y-b)*k(+a)).toFixed(1)}`)}"`).replace(/cx="([\d.]+)" cy="([\d.]+)"/g,(_,a,b)=>`cx="${a}" cy="${(+b+(y-b)*k(+a)).toFixed(1)}"`)};
const ink=(w,body,past)=>`<span class="ink${past?' past':''}"${past?'':` style="width:${w}px"`} aria-hidden="true"><svg width="${w}" height="22" viewBox="0 0 ${w} 22">${body}</svg></span>`;
const lineOf=(p,bell)=>{const y=bell?11:p.name==='Turning words'?19:18,body=p.svg.replace(/ class="bell"/g,'');return {y,ink:ink(p.w,p.past||p.name==='Turning words'?body:settle(body,p.w,y,bell?p.w*.25:22),p.past)}};
/** A device's line: your sessions as they came, as far as it has them. */
const SES=[.05,.09,.11,.16,.2,.25,.29,.33,.37,.4,.46,.5,.55,.6,.64,.7,.78,.86,.91];
const wave=(x)=>5+4*Math.sin(x/31+.6)+2*Math.sin(x/13);
const lineFor=(W,has=1)=>{const w=Math.round(W),y=(x)=>18-wave(x),pt=(a,b)=>Array.from({length:Math.max(2,Math.ceil((b-a)/2))},(_,i,A)=>{const x=a+(b-a)*i/(Math.ceil((b-a)/2)-1||1);return `${x.toFixed(1)} ${y(x).toFixed(1)}`}).join('L'),e=w*has;
 return {y:18,full:1,ink:ink(w,settle(`<path d="M${pt(0,e)}"/>${SES.filter(s=>s<has).map(s=>`<circle cx="${(s*w).toFixed(1)}" cy="${y(s*w).toFixed(1)}" r="2.6"/>`).join('')}`,w,18,has<1?0.001:26)+(has<1?settle(`<path class="lack" d="M${pt(e+4,w)}"/>`,w,18,26):''))}};

/* ---- the pages ---- */
const act=(icon,label,go,cls='')=>`<button type="button" class="act ${cls}" aria-label="${label}" title="${label}" data-go="${go}">${icon}</button>`;
const chev=(key,label)=>`<button type="button" class="act chev" aria-label="${label}" aria-expanded="${ui.open===key}" data-go="fold:${key}">${ic.chev}</button>`;
const btn=(t,go,icon='',cls='')=>`<button type="button" class="btn ${cls}" data-go="${go}">${icon}${t}</button>`;
const part=(t,x,sign='')=>`<section class="part">${t?`<header><h2>${t}</h2>${sign}</header>`:''}${x}</section>`;
const wide=()=>innerWidth>=900,pc=()=>wide();
const here=()=>pc()?'Studio Mac':'Robin’s iPhone',kind=()=>pc()?'This Mac':'This iPhone';
const PAGES={
 home:()=>({title:'Bell &amp; Silence',home:1,acts:`<button class="ic" aria-label="Time" data-go="say:Time">${ic.time}</button><button class="ic" aria-label="More" data-go="say:The menu">${ic.dots}</button>`,
  body:part('Practices',list(DATA.practices.map(p=>row({name:p.name,line:lineOf(p),word:p.word,go:`say:Opens ${p.name}`,act:act(ic.play,`Play ${p.name}`,`say:Plays ${p.name}`,'first')}))),`<button class="ic" aria-label="A new practice" data-go="say:A new practice">${ic.plus}</button>`)
  +`<div class="ridge" aria-hidden="true"><b></b><svg viewBox="0 0 390 150" preserveAspectRatio="none"><path class="h2" d="M0 84C70 60 130 92 210 88S330 56 390 74V150H0Z"/><path class="h3" d="M0 112C80 128 150 102 230 108S340 128 390 110V150H0Z"/></svg></div>`
  +part('Bells',list(DATA.bells.map(p=>row({name:p.name,line:lineOf(p,1),go:`say:Opens ${p.name}`,act:act(ic.bell,`Strike ${p.name}`,`say:Strikes ${p.name}`,'first')}))),`<button class="ic" aria-label="A bell from a file" data-go="say:A bell from a file">${ic.plus}</button>`).replace('class="part"','class="part onland"')}),
 sync:()=>{
  const W=Math.min(innerWidth-40,640)-(ui.look==='2'?66:44),L=(t,has)=>lineFor(W-(t.length*7.1+12),has);
  const me=row({name:ui.ren?`<input class="ren" aria-label="This device’s name" value="${ui.mine||here()}" placeholder="${here()}">`:ui.mine||here(),lead:pc()?ic.computer:ic.phone,line:L(wide()?'':kind()),word:wide()?'':kind(),act:ui.ren?act(ic.check,'Keep this name','keep'):act(ic.pen,'Rename this device','rename','pen')});
  const devs=[{key:'a',name:pc()?'Robin’s iPhone':'Robin’s iPad',lead:pc()?ic.phone:ic.tablet,word:'Synced just now'},{key:'b',name:pc()?'Robin’s iPad':'Studio Mac',lead:pc()?ic.tablet:ic.computer,word:'Synced Friday',has:.72,warn:1,say:'5 new sessions wait here for it. Open Bell &amp; Silence on it, on this Wi-Fi.'},{key:'c',name:'Robin’s Pixel',lead:ic.phone,word:'Synced today'},{key:'h',name:'Apple Health',lead:ic.heart,word:'Sent just now',health:1}].filter(d=>!ui.gone.includes(d.key)&&!(d.health&&pc()));
  const more=(d)=>ui.open!==d.key?'':`<div class="more"><p>${d.health?'Gets your sessions. Other apps’ sessions show in Time.':'Syncs by itself when Bell &amp; Silence is open on both, on the same Wi-Fi.'}</p>${ui.ask===d.key?`<p class="ask" role="alert">${d.health?'Disconnect Apple Health? Your sessions stop going there. What is there stays.':`Disconnect ${d.name}? Both keep what they have. If you are giving it away, delete the app there.`}</p><div class="btns">${btn('Disconnect','gone:'+d.key)}${btn('Keep','fold:'+d.key)}</div>`:`<div class="btns">${btn('Disconnect','ask:'+d.key)}</div>`}</div>`;
  const none=ui.none||!devs.length;
  return {title:'Sync',back:1,quiet:none?'Nothing syncs yet':ui.gone.includes('b')?'Everything here is synced':`${pc()?'Robin’s iPad':'Studio Mac'} is behind`,acts:`<button class="ic" aria-label="Add" data-go="to:add">${ic.plus}</button>`,
   body:part(wide()?kind():'',list([me]))
   +(none?part('Your other devices',`<p class="lede">Each gets what the others have, over your own Wi-Fi. Nothing goes over the internet.</p><div class="btns">${btn('Add a device','to:add',ic.plus,'go')}</div>`)
    :part('Syncs with',list(devs.map(d=>row({...d,line:L(d.word,d.has),act:chev(d.key,`More about ${d.name}`),go:'fold:'+d.key,more:more(d)})))))
   +part('A copy in one file',`<p class="lede">Everything of yours. Anyone who has the file can read it.</p><div class="btns">${btn('Export','say:Saves one file',ic.out)}${btn('Import','imp',ic.into)}</div>${ui.imp?`<p class="lede" style="margin-top:14px">Import adds what is in a file. Where both have the same thing, the later change or deletion stays.</p><div class="btns">${btn('Choose a file','say:The file picker')}</div>`:''}`)}},
 add:()=>({title:'Add',back:1,
  body:(pc()?'':part('',list([row({name:'Apple Health',lead:ic.heart,say:'Gets your sessions. Other apps’ show in Time.',act:btn('Connect','say:Apple Health asks','','act')})])))
   +part('On this Wi-Fi',list([row({name:pc()?'Robin’s iPhone':'Robin’s iPad',lead:pc()?ic.phone:ic.tablet,act:btn('Join','say:Shows a number on both','','go act')})])
    +`<div class="seek" role="status"><svg viewBox="0 0 48 48" aria-hidden="true">${[0,1,2].map(k=>`<circle class="rg r${k}" cx="24" cy="24" r="22" style="animation-delay:-${k}s"/>`).join('')}<g transform="translate(14 16.5) scale(.2)"><circle cx="50" cy="13" r="12" fill="var(--gilded)"/><path d="M8 34H92A42 38 0 0 1 8 34Z" fill="var(--mark)"/></g></svg><span>Looking for others. Press + on them too.</span></div>`)
   +part('Not in the list?',`<div class="code"><span class="qr"><img src="img/code.svg" alt="This device’s QR code"></span><div><p>${pc()?'Scan this from your phone or tablet, in Bell &amp; Silence or with its camera.':'Scan this with the other device. Or scan the code it shows.'}</p>${pc()?'':`<div class="btns">${btn('Scan','say:The camera',ic.scan)}</div>`}</div></div>`)}),
 about:()=>{const src=(b)=>row({name:b.name,say:b.say,href:b.href});
  return {title:'About',back:1,
  body:`<section class="title">${MARK}<h2>Bell &amp; Silence</h2><p class="tag">A meditation timer</p><p class="ver">Version 1.0.0, January 1, 2027</p><div class="btns">${btn('Copy a report','copied',ic.copy)}<a class="btn" href="https://github.com/healtoletgo/bell-and-silence" target="_blank" rel="noopener">Its source</a></div><p class="for">A report is for when something fails. It holds your practices, sessions and notes.</p></section>`
   +part('The passages',`<div class="prose"><p><em>Buddhist passages</em> shows one short line a minute, from 500. Each is quoted from one of these translations, all in the public domain. Our thanks to every translator.</p></div>${list(DATA.books.map(src))}
    <details><summary>How they are quoted${ic.chev}</summary><div class="prose"><p>The words are the translators’ own, old spellings included. So that a line can stand alone, we may start it with a capital or end it with a full stop, leave out a translator’s brackets and what they explain, set verse as one line, and mark a gap with “…”. Letters misread when an old book was scanned are put right.</p><p>All were printed before 1931, by translators who died over seventy years ago. They have no part in Bell &amp; Silence, and do not endorse it.</p></div></details>`)
   +part('Other quotes',`<div class="prose"><p>These too are in the public domain.</p></div>${list(DATA.quotes.map(src))}`)
   +part('The typefaces',`<div class="prose"><p>Alegreya and Alegreya Sans, by their Project Authors, 2011 and 2013. IBM Plex Mono, by IBM Corp., 2017, with Reserved Font Name “Plex”. Used under the SIL Open Font License 1.1.</p></div><details><summary>The licence${ic.chev}</summary><pre>${DATA.licence}</pre></details>`)
   +part('The stars',`<div class="prose"><p>The night sky is drawn from the <a href="https://cdsarc.cds.unistra.fr/viz-bin/cat/V/50" target="_blank" rel="noopener">Bright Star Catalogue</a>, 5th edition, by Dorrit Hoffleit and Wayne H. Warren Jr.</p></div>`)
   +`<section class="end"><p>A mistake, or a right we have missed? Write to us.</p><div class="btns" style="justify-content:center"><a class="btn" href="mailto:bell@healtoletgo.com">bell@healtoletgo.com</a></div></section>`}}};
/* a few stars: by night at the top, where it is deepest; by day at the very foot, where dusk comes */
const STARS=(c,f)=>{let n=7;const r=()=>(n=n*16807%2147483647)/2147483647;return `<svg class="${c}" aria-hidden="true">${Array.from({length:wide()?70:34},()=>{const y=r();return `<circle cx="${(r()*100).toFixed(1)}%" cy="${(y*100).toFixed(1)}%" r="${(.5+r()*.8).toFixed(2)}" opacity="${((.12+r()*.16)*f(y)).toFixed(2)}"/>`}).join('')}</svg>`};
function draw(keep){
 const at=document.activeElement?.dataset?.go,old=$('.words')?.scrollTop||0,p=PAGES[ui.page]();
 document.documentElement.dataset.theme=ui.theme;page.dataset.look=ui.look;
 page.className=`page ${p.home?'home':'wide'}`;page.style.setProperty('--homesky',`url(img/sky-${wide()?1280:393}-${ui.theme}.webp)`);
 page.innerHTML=`<div class="sky" aria-hidden="true" style="--drift:${ui.drift||1}">${STARS('lit',y=>1-y)}${STARS('first',y=>y*3.2)}</div><header class="head">${p.back?`<button class="ic" aria-label="Back" data-go="to:home">${ic.back}</button>`:''}<div><h1>${p.home?MARK:''}${p.title}</h1>${p.quiet?`<p role="status">${p.quiet}</p>`:''}</div>${p.acts||''}</header><div class="words" tabindex="-1"><div class="col">${p.body}</div></div>`;
 const w=$('.words'),sky=$('.sky');
 // the few lines for a browser without scroll timelines
 const hand=ui.hand||!CSS.supports('animation-timeline:scroll()');
 if(hand||!ui.drift){sky.classList.add('byhand');if(ui.drift&&!p.home&&!matchMedia('(prefers-reduced-motion:reduce)').matches)w.addEventListener('scroll',()=>{sky.style.transform=`translateY(${-Math.min(1800,w.scrollTop*ui.drift)}px)`},{passive:true})}
 if(keep){w.scrollTop=old;if(at)[...page.querySelectorAll('[data-go]')].find(b=>b.dataset.go===at)?.focus({preventScroll:true})}
 const f=$('.ren');if(f){f.focus({preventScroll:true});f.select();const done=()=>{if(!ui.ren)return;ui.ren=false;ui.mine=f.value.trim().replace(/[<>&"]/g,'');draw(1)};f.onblur=done;f.onkeydown=(e)=>{if(e.key==='Enter')done()}}
}
let t;const say=(s)=>{const e=$('#toast');e.textContent=s;e.classList.add('on');clearTimeout(t);t=setTimeout(()=>e.classList.remove('on'),1800)};
page.addEventListener('click',(e)=>{const b=e.target.closest('[data-go]');if(!b)return;const [k,v]=b.dataset.go.split(/:(.*)/);
 if(k==='say')say(v);else if(k==='keep'){if(ui.ren)$('.ren').blur()}else if(k==='to'){ui.page=v;draw();parent!==window&&parent.postMessage({page:v},'*')}
 else if(k==='fold'){ui.open=ui.open===v?'':v;ui.ask='';draw(1)}else if(k==='ask'){ui.ask=v;draw(1)}else if(k==='gone'){ui.gone.push(v);ui.open='';draw(1);say('Disconnected')}
 else if(k==='rename'){ui.ren=true;draw(1)}else if(k==='imp'){ui.imp=!ui.imp;draw(1)}else if(k==='copied')say('Copied. Paste it where you ask for help.');else throw new Error(`no act is named ${k}`)});
addEventListener('message',(e)=>{if(e.data?.ui){const was=ui.page;Object.assign(ui,e.data.ui);draw(was===ui.page)}});
let W=innerWidth;addEventListener('resize',()=>{if(innerWidth!==W){W=innerWidth;draw(1)}});
draw();
