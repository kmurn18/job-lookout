'use strict';
/* Private by design: the secret after #k= in the link never leaves the phone. It encrypts everything saved here
   and names the two ntfy channels. data.enc is the encrypted list the scheduled scan writes. */
{
const $=i=>document.getElementById(i),app=$('app'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const NTFY='https://ntfy.sh',BOX='https://firestore.googleapis.com/v1/projects/job-lookout-e7480/databases/(default)/documents/box/',enc=new TextEncoder(),dec=new TextDecoder();
const OPT={hours:[['full','Full time'],['part','Part time'],['seasonal','Seasonal']],shifts:[['days','Days'],['evenings','Evenings'],['nights','Nights'],['weekends','Weekends']],
towns:[['Billings','Billings'],['Lockwood','Lockwood'],['Laurel','Laurel'],['Huntley','Huntley'],['Shepherd','Shepherd'],['Worden','Worden'],['Park City','Park City'],['Columbus','Columbus'],['Hardin','Hardin'],['Remote','Work from home']]};
const TIER={3:'Apply for this now!',2:'Worth a good look',1:'Ehh, you might like this, take a look'};
const LEVEL={top:'Only “Apply for this now!”',mid:'Both “Apply for this now!” and “Worth a good look”',none:'Nothing, I’ll check the page'};
const SCANS=[[6,42],[11,42],[14,42],[17,42],[20,42]];
const blank={name:'',resume:'',file:'',rid:'',pay:18,unit:'hour',hours:['full','part'],shifts:['days'],towns:['Billings','Lockwood','Laurel','Huntley','Shepherd'],titles:'',notTitles:[],want:'',avoid:'',level:'top',done:false,updatedAt:''};
let key,sync,alerts,p={...blank},data={jobs:[]},marks={},view='jobs',step=0,edit=false,tested=false;
const ls={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
const b64=u=>{let s='';u.forEach(c=>s+=String.fromCharCode(c));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function keys(secret){
  const base=await crypto.subtle.importKey('raw',un64(secret),'HKDF',false,['deriveBits','deriveKey']),h=i=>({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(),info:enc.encode(i)});
  key=await crypto.subtle.deriveKey(h('data'),base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const name=async i=>[...new Uint8Array(await crypto.subtle.deriveBits(h(i),base,96))].map(x=>x.toString(16).padStart(2,'0')).join('');
  sync='jl-sync-'+await name('sync');alerts='jobs-'+await name('alerts');
}
const pipe=async(u,s)=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(s)).arrayBuffer());
async function seal(o){let u=enc.encode(JSON.stringify(o)),z=0;if(self.CompressionStream){u=await pipe(u,new CompressionStream('deflate'));z=1}
  const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,u)),out=new Uint8Array(13+c.length);out[0]=z;out.set(iv,1);out.set(c,13);return b64(out)}
async function open(s){const u=un64(s.trim());let d=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(1,13)},key,u.slice(13)));if(u[0])d=await pipe(d,new DecompressionStream('deflate'));return JSON.parse(dec.decode(d))}
/* The drop box: one scrambled document per personal link. The scan reads it; nobody can list the boxes. */
async function readBox(){const r=await fetch(BOX+sync,{cache:'no-store'});if(r.status===404)return null;if(!r.ok)throw new Error(r.status);const v=(await r.json()).fields?.v?.stringValue;try{return v?await open(v):null}catch{return null}}
async function send(){const o=await readBox();if(o)merge(o);keep();
  const r=await fetch(BOX+sync,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:{v:{stringValue:await seal({profile:p.done?p:null,marks})}}})});if(!r.ok)throw new Error(r.status)}
const keep=()=>ls.set('jl-state',JSON.stringify({p,marks,tested}));
function merge(o){if(o.profile&&(o.profile.updatedAt||'')>(p.updatedAt||''))p={...blank,...o.profile};for(const[k,m]of Object.entries(o.marks||{}))if(!marks[k]||m.at>marks[k].at)marks[k]=m}
/* Same scoring as the scan uses to decide alerts. */
const num=v=>typeof v==='number'&&isFinite(v)?v:null,arr=v=>Array.isArray(v)?v:[];
function rank(j){let s=(num(j.fit)??0)*.6,cap=100;const min=+p.pay||0,lo=num(j.payLow),hi=num(j.payHigh)??lo;
  if(!min)s+=20;else if(hi===null)s+=10;else if((lo??hi)>=min)s+=20;else if(hi>=min)s+=14;else cap=55;
  const h=arr(j.hours),f=arr(j.shifts);if(!h.length)s+=5;else if(!p.hours.length||h.some(x=>p.hours.includes(x)))s+=10;else cap=55;
  if(!p.towns.length||p.towns.includes(j.town))s+=10;else cap=55;if(f.length&&p.shifts.length&&!f.some(x=>p.shifts.includes(x)))s-=8;
  s=Math.min(cap,Math.round(s));return{s,t:s>=80?3:s>=62?2:s>=45?1:0}}
function next(){const f=new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',hour:'numeric',minute:'numeric',hourCycle:'h23'}).formatToParts(new Date()),g=t=>+f.find(x=>x.type===t).value,now=g('hour')*60+g('minute'),n=SCANS.find(([h,m])=>h*60+m>now),[h,m]=n||SCANS[0];return`${n?'today':'tomorrow'} at ${h%12||12}:${m} ${h<12?'am':'pm'}`}
const ago=t=>{const m=Math.round((Date.now()-new Date(t))/6e4);return!isFinite(m)?'':m<2?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' hr ago':Math.round(m/1440)+' days ago'};
const names=(k,v)=>arr(v).map(x=>(OPT[k].find(o=>o[0]===x)||[,x])[1]).join(', ');
const chips=k=>`<div class="chips">${OPT[k].map(([v,n])=>`<button data-chip="${k}" data-v="${v}" aria-pressed="${p[k].includes(v)}">${n}</button>`).join('')}</div>`;
const pay=()=>+p.pay?`$${p.pay} an hour`:'Any pay';
const place=j=>`${esc(j.employer||'Employer not named')}, ${j.town==='Remote'?'work from home':esc(j.town)}`;
function body(j){const m=marks[j.id]?.state,facts=[names('hours',j.hours),names('shifts',j.shifts),j.posted&&'Posted '+j.posted].filter(Boolean).join(' · ');
  return`${facts?`<p class="soft">${esc(facts)}</p>`:''}${arr(j.reasons).length?`<ul>${j.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:''}${arr(j.concerns).length?`<ul class="but">${j.concerns.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:''}
  <div class="row" data-id="${esc(j.id)}">${/^https:\/\//.test(j.url||'')?`<a class="btn go" target="_blank" rel="noopener noreferrer" href="${esc(j.url)}">${j.direct?'See the posting':'Find it on '+esc(j.source||'the job site')}</a>`:''}${m==='applied'?'<button data-mark="">Undo applied</button>':`<button data-mark="${m==='saved'?'':'saved'}">${m==='saved'?'Unsave':'Save'}</button><button data-mark="applied">I applied</button>${m==='saved'?'':'<button data-mark="hidden">Not for me</button>'}`}</div>`}
const line=j=>`<details data-job="${esc(j.id)}"><summary><b>${esc(j.title)}</b><em>${esc(j.payText||'Pay not listed')}</em><span>${place(j)}</span></summary><div>${body(j)}</div></details>`;
const state=j=>marks[j.id]?.state||'';
function home(){
  const none=!p.resume.trim(),same=(data.profile?.rid||'')===(p.rid||'');
  const live=(none||!same?[]:data.jobs).filter(j=>!j.closed&&!state(j)).map(j=>({...j,r:rank(j)})).filter(j=>j.r.t).sort((a,b)=>b.r.s-a.r.s),best=live[0]?.r.t>1?live[0]:null,rest=live.filter(j=>j!==best),h=new Date().getHours();
  const got=data.scan?.at&&data.scan.at>p.updatedAt;
  return`<h1>${h<12?'Morning':h<17?'Afternoon':'Evening'}${p.name?', '+esc(p.name):''}</h1><p class="soft">${got?`Checked ${ago(data.scan.at)}. `:''}Next check is ${next()}.</p>
  ${none?'<div class="note"><b>No résumé right now.</b><p>Add one and the next check looks for jobs that suit it.</p><button class="go" data-edit="0">Add a résumé</button></div>':!got?`<div class="note"><b>${data.scan?.at?'Your changes are in.':'You’re all set.'}</b><p>The next check reads what you sent and looks for jobs. ${p.level==='none'?'Come back after that.':'Your phone buzzes if a strong match turns up.'}</p>${!data.scan?.at&&!navigator.standalone&&(iphone||android)?`<p><b>Keep this page handy:</b> ${iphone?'tap Share, then Add to Home Screen.':'open the browser menu, then tap Add to Home screen.'}</p>`:''}</div>`:''}
  ${best?`<div class="top"><b>${TIER[best.r.t]}</b><h3>${esc(best.title)}</h3><p>${place(best)}</p><p class="pick">${esc(best.payText||'Pay not listed')}</p>${body(best)}</div>`:''}
  ${[3,2,1].map(t=>{const l=rest.filter(j=>j.r.t===t);return l.length?`<h2>${TIER[t]}</h2><div>${l.map(line).join('')}</div>`:''}).join('')}
  ${got&&!none&&!live.length?`<div class="note"><b>Nothing new right now.</b><p>Lower pay, more towns or more hours will bring in more.</p><button data-edit="1">Change what I want</button></div>`:''}
  ${hiddenJobs().length?`<button class="plain wide" data-view="hidden">Hidden jobs (${hiddenJobs().length})</button>`:''}`}
const hiddenJobs=()=>data.jobs.filter(j=>!j.closed&&state(j)==='hidden');
function hidden(){const l=hiddenJobs();return`<h1>Hidden jobs</h1><p class="soft">Hiding a job only hides that one. Bring any of them back here.</p>${l.map(j=>`<div class="hid"><div><b>${esc(j.title)}</b><span>${place(j)}</span></div><button data-back="${esc(j.id)}">Bring back</button></div>`).join('')}${l.length>1?'<button class="wide" data-back="all">Bring them all back</button>':''}${l.length?'':'<p>Nothing is hidden right now.</p>'}`}
function saved(){const g=s=>data.jobs.filter(j=>state(j)===s),a=g('saved'),b=g('applied');return`<h1>Saved</h1>${a.length?a.map(line).join(''):'<p class="soft">Jobs you save show up here.</p>'}${b.length?`<h2>Applied</h2>${b.map(line).join('')}`:''}`}
function settings(){const ab=data.about||{},t=arr(ab.titles).filter(x=>!p.notTitles.includes(x));
  return`<h1>Settings</h1><div class="set"><button data-edit="0">Résumé <span>${esc(p.file||(p.resume?'Added':'Not added'))}</span></button><button data-edit="1">What I want <span>${pay()}, ${p.towns.length} towns</span></button><button data-edit="2">Phone alerts <span>${p.level==='none'?'Off':p.level==='mid'?'Good and great matches':'Great matches only'}</span></button><button data-view="hidden">Hidden jobs <span>${hiddenJobs().length||'None'}</span></button></div>
  ${t.length?`<h2>Jobs it’s looking for</h2><p class="soft">Worked out from your résumé. Tap any you don’t want.</p><div class="chips">${t.map(x=>`<button data-not="${esc(x)}">${esc(x)} ✕</button>`).join('')}</div>`:''}
  ${p.notTitles.length?`<h2>Turned off</h2><p class="soft">It isn’t looking for these. Tap one to turn it back on.</p><div class="chips">${p.notTitles.map(x=>`<button data-want="${esc(x)}">${esc(x)} +</button>`).join('')}</div>`:''}
  <h2>Your privacy</h2><p class="soft">Your résumé is locked with the code in your personal link. Email addresses and phone numbers are taken out first. Anyone with your link can open this page, so don’t post it. The person who set this up can see what you save.</p>`}
const bar=()=>edit?'':`<div class="steps" role="img" aria-label="Step ${step+1} of 3">${[0,1,2].map(i=>`<i class="${i<=step?'on':''}"></i>`).join('')}</div>`;
/* A résumé is needed to finish setup; later it can be left empty. */
const tooShort=()=>{const n=p.resume.trim().length;return n<40&&!(edit&&!n)};
const foot=(l,off)=>`<button class="go wide" id="next" ${off?'disabled':''}>${edit?'Save':l}</button>${edit?'<button class="plain wide" id="cancel">Cancel</button>':step?'<button class="plain wide" id="back">Back</button>':''}`;
const iphone=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),android=/Android/.test(navigator.userAgent);
const STEP=[()=>`<h1>${edit?'Your résumé':'Let’s find you a job'}</h1><p class="soft">${edit?'Swap it any time.':'Add your résumé and it works out which jobs around Billings suit you.'}</p>
  <label for="name">Your first name</label><input type="text" id="name" data-t="name" autocomplete="given-name" value="${esc(p.name)}">
  <span class="lab">Your résumé</span><input type="file" id="file" accept=".pdf,.docx,.txt" hidden><button class="drop ${p.resume?'ok':''}" id="pick">${p.resume?`${esc(p.file||'Résumé added')}<small>Tap to replace it</small>`:'Upload your résumé<small>PDF or Word</small>'}</button>${p.resume?'<button class="plain" id="unpick">Remove this résumé</button>':''}<p id="fmsg" role="status"></p>
  <details><summary><b>${p.resume?'Read or edit the text':'Paste it instead'}</b></summary><div><textarea id="resume" data-t="resume" rows="9" aria-label="Résumé text">${esc(p.resume)}</textarea></div></details>${foot('Next',tooShort())}`,
()=>`<h1>What works for you?</h1><span class="lab">Lowest pay you’d take</span><div class="pay"><button data-pay="-1" aria-label="Lower">−</button><output id="payout">${pay()}</output><button data-pay="1" aria-label="Higher">+</button></div>
  <span class="lab">Hours</span>${chips('hours')}<span class="lab">Shifts</span>${chips('shifts')}<span class="lab">Where</span>${chips('towns')}
  <details><summary><b>Anything else?</b></summary><div><label for="titles">Jobs you’d love</label><input type="text" id="titles" data-t="titles" placeholder="Front desk, vet assistant…" value="${esc(p.titles)}"><label for="want">What makes a job great?</label><textarea id="want" data-t="want" rows="2">${esc(p.want)}</textarea><label for="avoid">What do you never want to see?</label><textarea id="avoid" data-t="avoid" rows="2">${esc(p.avoid)}</textarea></div></details>${foot('Next')}`,
()=>`<h1>Get a buzz for good ones</h1><p class="soft">A free app called ntfy makes your phone buzz. No account needed.</p><ol>
  <li><h2>Get the app</h2><div class="row">${android?'':'<a class="btn" target="_blank" rel="noopener" href="https://apps.apple.com/us/app/ntfy/id1625396347">App Store</a>'}${iphone?'':'<a class="btn" target="_blank" rel="noopener" href="https://play.google.com/store/apps/details?id=io.heckel.ntfy">Google Play</a>'}</div><p class="soft">Open it once and allow notifications.</p></li>
  <li><h2>Connect it</h2>${android?`<a class="btn go" href="ntfy://ntfy.sh/${alerts}?display=Job%20lookout">Connect ntfy</a><p class="soft">Didn’t open? Copy this name, tap + in ntfy and paste it.</p>`:'<p>Copy this name. In ntfy, tap <b>+</b>, paste it and tap Subscribe.</p>'}<code id="topic">${alerts}</code><button id="copy">Copy the name</button></li>
  <li><h2>Try it</h2><p>In ntfy, open the name you just added. Tap the <b>⋮</b> or <b>…</b> menu, then <b>Send test notification</b>. Your phone should buzz.</p><button id="test">Check it’s connected</button><p id="tmsg" role="status"></p></li></ol>
  <label for="level">Buzz me for</label><select id="level" data-t="level">${Object.entries(LEVEL).map(([k,v])=>`<option value="${k}" ${p.level===k?'selected':''}>${v}</option>`).join('')}</select>${foot('Finish')}`];
function render(top){const setup=!p.done||edit;document.body.classList.toggle('setup',setup);app.innerHTML=setup?bar()+STEP[step]():{jobs:home,saved,settings,hidden}[view]();
  $('nav').hidden=setup;$('nav').innerHTML=[['jobs','Jobs'],['saved','Saved'],['settings','Settings']].map(([v,n])=>`<button data-view="${v}" ${v===view?'aria-current="page"':''}>${n}</button>`).join('');if(top){scrollTo(0,0);app.focus({preventScroll:true})}}
let tt;function toast(h,ms=5000){clearTimeout(tt);$('toast').innerHTML=h;$('toast').hidden=false;tt=setTimeout(()=>$('toast').hidden=true,ms)}
const scrub=t=>t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,'[email removed]').replace(/(\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b/g,'[phone removed]').slice(0,12000);
async function save(){p.resume=scrub(p.resume);p.updatedAt=new Date().toISOString();keep();await send()}
let mt;function mark(id,s){marks[id]={state:s,at:new Date().toISOString()};keep();render();clearTimeout(mt);mt=setTimeout(()=>send().then(()=>ls.set('jl-unsent',''),()=>ls.set('jl-unsent','1')),2500);ls.set('jl-unsent','1')}
let before;
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.view){view=d.view;return render(1)}
  if(d.edit){before=JSON.stringify(p);step=+d.edit;edit=true;return render(1)}
  if(d.chip){const l=p[d.chip],on=!l.includes(d.v);p[d.chip]=on?[...l,d.v]:l.filter(x=>x!==d.v);b.setAttribute('aria-pressed',on);return keep()}
  if(d.pay){p.pay=Math.max(0,Math.min(150,Math.round(+p.pay||0)+ +d.pay));$('payout').textContent=pay();return keep()}
  if(d.back){for(const id of d.back==='all'?hiddenJobs().map(j=>j.id):[d.back])mark(id,'');return toast(`<span>${d.back==='all'?'They’re all back.':'It’s back on your list.'}</span>`,2500)}
  if(d.want){p.notTitles=p.notTitles.filter(x=>x!==d.want);render();try{await save()}catch{toast('<span>That didn’t send. Check your signal and try again.</span>')}return}
  if(d.undo){mark(d.undo,'');$('toast').hidden=true;return}
  if('mark' in d){const id=b.parentNode.dataset.id;mark(id,d.mark);if(d.mark==='hidden')toast(`<span>Hidden. You’ll still see similar jobs.</span><button data-undo="${esc(id)}">Undo</button>`,7000);else toast(`<span>${d.mark==='saved'?'Saved.':d.mark==='applied'?'Nice. Good luck!':'Undone.'}</span>`,2500);return}
  if(d.not){p.notTitles=[...p.notTitles,d.not];render();try{await save()}catch{toast('<span>That didn’t send. Check your signal and try again.</span>')}return}
  if(b.id==='pick')return $('file').click();
  if(b.id==='unpick'){p.resume='';p.file='';p.rid=new Date().toISOString();keep();render();$('fmsg').textContent=edit?'Removed. Tap Save to keep it that way.':'Removed.';return $('pick').focus()}
  if(b.id==='copy')return navigator.clipboard.writeText(alerts).then(()=>b.textContent='Copied',()=>{getSelection().selectAllChildren($('topic'));b.textContent='Press Copy'});
  if(b.id==='test'){b.disabled=true;$('tmsg').textContent='Looking…';let hit=false,bad=false;
    for(let i=0;i<5&&!hit&&$('tmsg');i++){if(i)await new Promise(f=>setTimeout(f,2000));try{const r=await fetch(`${NTFY}/${alerts}/json?poll=1&since=10m`,{cache:'no-store'});if(!r.ok)throw 0;hit=(await r.text()).split('\n').some(l=>{const m=l?JSON.parse(l):{};return m.event==='message'&&!m.click});bad=false}catch{bad=true}}
    if(!$('tmsg'))return;if(hit){tested=true;keep()}$('tmsg').textContent=hit?'Connected! The test came through under the right name.':bad?'Couldn’t check just now. Check your signal and try again.':'Nothing has come through under this name yet. Make sure the name in ntfy matches the one above exactly, then send the test again.';b.disabled=false;return}
  if(b.id==='back'){step--;return render(1)}
  if(b.id==='cancel'){p=JSON.parse(before);keep();edit=false;return render(1)}
  if(b.id==='next'){if(!edit&&step<2){step++;keep();return render(1)}
    const first=!p.done;b.disabled=true;b.textContent='Saving…';p.done=true;try{await save();ls.set('jl-unsent','');edit=false;view=first?'jobs':'settings';render(1);if(!first)toast('<span>Saved.</span>',2500)}
    catch{if(first)p.done=false;b.disabled=false;b.textContent='Try again';toast('<span>That didn’t send. Check your signal and try again.</span>')}}
});
app.addEventListener('input',e=>{const k=e.target.dataset.t;if(!k)return;p[k]=e.target.value;if(k==='resume'){p.file='';$('next').disabled=tooShort()}keep()});
const lib=(u,g)=>window[g]?Promise.resolve(window[g]):new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=()=>ok(window[g]);s.onerror=no;document.head.append(s)});
app.addEventListener('change',async e=>{if(e.target.id!=='file')return;const f=e.target.files[0];if(!f)return;$('fmsg').textContent='Reading it…';
  try{let t='';if(/\.pdf$/i.test(f.name)){const L=await lib('vendor/pdf.min.js','pdfjsLib');L.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';const d=await L.getDocument({data:await f.arrayBuffer(),isEvalSupported:false}).promise;for(let i=1;i<=d.numPages;i++)t+=(await(await d.getPage(i)).getTextContent()).items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('')+'\n'}
    else if(/\.docx$/i.test(f.name))t=(await(await lib('vendor/mammoth.browser.min.js','mammoth')).extractRawText({arrayBuffer:await f.arrayBuffer()})).value;else t=await f.text();
    t=t.replace(/[ \t]+/g,' ').replace(/\n\s*\n+/g,'\n').trim();if(t.length<40)throw 0;p.resume=scrub(t);p.file=f.name.slice(0,60);p.rid=new Date().toISOString();keep();render()}
  catch{$('fmsg').textContent='Couldn’t read that one. If it’s a scan or photo, paste the text instead.'}});
async function load(){try{const r=await fetch('data.enc?'+Date.now(),{cache:'no-store'});if(r.ok){const s=(await r.text()).trim();if(s){data={jobs:[],...await open(s)};merge(data)}}}catch{}
  try{const o=await readBox();if(o)merge(o);
    if(p.done&&(!o||p.updatedAt>(o.profile?.updatedAt||'')||ls.get('jl-unsent'))){await send();ls.set('jl-unsent','')}}catch{}
  keep();if(!edit)render()}
async function start(){const m=/[#&]k=([\w-]{43})/.exec(location.hash),s=m?.[1]||ls.get('jl-key');
  if(!s){app.innerHTML='<h1>Open your personal link</h1><p>This page needs the full link you were sent. Open it from that message, or from the icon on your home screen.</p>';return}
  if(ls.get('jl-key')!==s){ls.set('jl-key',s);ls.set('jl-state','');ls.set('jl-unsent','')}if(!m)history.replaceState(null,'','#k='+s);
  await keys(s);try{const o=JSON.parse(ls.get('jl-state')||'{}');p={...blank,...o.p};marks=o.marks||{};tested=!!o.tested}catch{}
  if(p.done)render();await load();addEventListener('visibilitychange',()=>{if(!document.hidden&&!edit&&p.done)load()})}
start().catch(()=>app.innerHTML='<h1>That didn’t open</h1><p>Update your phone’s browser, then open your link again.</p>');
}
