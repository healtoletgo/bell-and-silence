const S={page:'sync',look:'1',theme:matchMedia('(prefers-color-scheme:dark)').matches?'night':'day',drift:.5,none:false},root=document.documentElement,$=(s)=>document.querySelector(s);root.dataset.ba='after';
const C=[['page','Page',[['home','Home'],['sync','Sync'],['add','+'],['about','About']]],['theme','Day or night',[['day','Day'],['night','Night']]],['look','List design',[['1','List 1'],['2','List 2']]],['drift','How much the sky moves',[[0,'Still'],[.25,'¼'],[.5,'½ sky'],[.75,'¾']]],['none','Devices on Sync',[[false,'Devices'],[true,'None yet']]]];
$('#bar').innerHTML=C.map(([k,t,o])=>`<div class="grp" role="group" aria-label="${t}" data-k="${k}">${o.map(([v,n])=>`<button class="chip" data-v="${v}">${n}</button>`).join('')}</div>`).join('');
const live=['#f393','#f1280'].map($);
const six=[['home','1','Home, 1'],['home','2','Home, 2'],['sync','1','Sync, 1'],['sync','2','Sync, 2'],['add','1','+, 1'],['add','2','+, 2'],['about','1','About, 1'],['about','2','About, 2']];
$('#six').innerHTML=six.map(([p,l,n])=>`<figure><figcaption>${n}</figcaption><div class="frame p"><iframe loading="lazy" title="${n}" data-p="${p}" data-l="${l}"></iframe></div></figure>`).join('');
const src=(p,l)=>`app.html?page=${p}&look=${l}&theme=${S.theme}&drift=${S.drift}`;
function fit(){for(const f of document.querySelectorAll('iframe')){const w=f.parentElement.clientWidth;if(w)f.style.transform=`scale(${w/(f.parentElement.classList.contains('d')?1280:393)})`}}
function show(tell=true){root.dataset.theme=S.theme;
 for(const g of document.querySelectorAll('.grp'))for(const b of g.children)b.setAttribute('aria-pressed',String(String(S[g.dataset.k])===b.dataset.v));
 for(const b of document.querySelectorAll('[data-ba].chip'))b.setAttribute('aria-pressed',String(root.dataset.ba===b.dataset.ba));
 $('[data-k=none]').hidden=S.page!=='sync';
 const was=S.page==='sync'&&S.none?'none':S.page;for(const w of [393,1280])$('#was'+w).src=`img/was-${was}-${w}-${S.theme}.webp`;
 $('#wasnote').textContent={home:'the app',none:'the app',sync:'as last drawn',add:'as last drawn',about:'the app, scrolls'}[was];
 if(tell)for(const f of live)f.contentWindow.postMessage({ui:{page:S.page,look:S.look,theme:S.theme,drift:S.drift,none:S.none}},'*');
 for(const f of document.querySelectorAll('#six iframe'))f.contentWindow?.postMessage({ui:{theme:S.theme,drift:S.drift}},'*');
 fit()}
$('#bar').onclick=(e)=>{const b=e.target.closest('.chip');if(!b)return;const k=b.parentElement.dataset.k;S[k]=C.find(c=>c[0]===k)[2].find(o=>String(o[0])===b.dataset.v)[0];show()};
document.querySelector('.ba').onclick=(e)=>{const v=e.target.dataset.ba;if(v){root.dataset.ba=v;show(false)}};
addEventListener('message',(e)=>{if(e.source===live[0].contentWindow||e.source===live[1].contentWindow)if(e.data?.page){S.page=e.data.page;show()}});
/* where each page begins and ends on the sky */
const css=[...document.styleSheets].find(s=>s.href?.endsWith('app.css'));
$('#tapes').innerHTML=['day','night'].map((t)=>`<div class="tape" data-t="${t}"></div>`).join('');
fetch('app.css').then(r=>{if(!r.ok)throw new Error(`app.css: ${r.status}`);return r.text()}).then(c=>{const g=[...c.matchAll(/--tape:(linear-gradient\(.*?\));/g)].map(m=>m[1]);document.querySelectorAll('.tape').forEach((e,i)=>{
 e.style.background=g[i].replace('(','(90deg,').replace(/(\d+)px/g,(_,n)=>`${(n/2652*100).toFixed(1)}%`);const P=(x)=>(x/2652*100)+'%';
 e.innerHTML=`<i style="left:0;width:${P(852)};border-color:${i?'#fff':'#14252f'}"></i><i style="left:${P(1406)};width:${P(852)};border-color:${i?'#fff':'#14252f'}"></i><span style="left:0">${i?'Night: where':'Day: where'} a page opens</span><span style="left:${P(1406)}">Where About ends</span>`})}).catch(err=>{$('#tapes').textContent=`Could not draw the two skies: ${err.message}. Open this page from a web server.`});
live[0].src=live[1].src=src(S.page,S.look);for(const f of document.querySelectorAll('#six iframe'))f.src=src(f.dataset.p,f.dataset.l);
if(!CSS.supports('animation-timeline:scroll()')&&!matchMedia('(prefers-reduced-motion:reduce)').matches){const s=$('.report>.sky');s.classList.add('byhand');addEventListener('scroll',()=>{s.style.transform=`translateY(${-1800*Math.min(1,scrollY/Math.max(1,root.scrollHeight-innerHeight))}px)`},{passive:true})}
addEventListener('resize',fit);show(false);
