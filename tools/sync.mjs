// Used by the scheduled scan. Secret comes from the JL_SECRET environment variable and is never written to this repository.
//   node tools/sync.mjs pull state.json   decrypt data.enc plus whatever the phone left in the drop box (Firestore)
//   node tools/sync.mjs push state.json   encrypt state.json into data.enc
//   node tools/sync.mjs topics            print the drop box and alert names
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {webcrypto as c,randomBytes} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
const BOX=process.env.JL_BOX||'https://firestore.googleapis.com/v1/projects/job-lookout-e7480/databases/(default)/documents/box/',[cmd,file]=process.argv.slice(2),enc=new TextEncoder();
const raw=Buffer.from(process.env.JL_SECRET||'','base64url');if(raw.length!==32)throw Error('JL_SECRET is missing or wrong');
const base=await c.subtle.importKey('raw',raw,'HKDF',false,['deriveBits','deriveKey']),h=i=>({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(),info:enc.encode(i)});
const key=await c.subtle.deriveKey(h('data'),base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const name=async i=>Buffer.from(await c.subtle.deriveBits(h(i),base,96)).toString('hex'),sync='jl-sync-'+await name('sync'),alerts='jobs-'+await name('alerts');
const open=async s=>{const u=Buffer.from(s.trim(),'base64url');let d=Buffer.from(await c.subtle.decrypt({name:'AES-GCM',iv:u.subarray(1,13)},key,u.subarray(13)));return JSON.parse(u[0]?inflateSync(d):d)};
const seal=async o=>{const iv=randomBytes(12),d=await c.subtle.encrypt({name:'AES-GCM',iv},key,deflateSync(JSON.stringify(o)));return Buffer.concat([Buffer.from([1]),iv,Buffer.from(d)]).toString('base64url')};
const data=new URL('../data.enc',import.meta.url);
if(cmd==='topics')console.log(JSON.stringify({sync,alerts}));
else if(cmd==='pull'){
  const st={profile:null,marks:{},jobs:[],about:null,scan:null,...(existsSync(data)&&readFileSync(data,'utf8').trim()?await open(readFileSync(data,'utf8')):{})};
  let news=0,swapped=false;
  const res=execFileSync('curl',['-sS','-m','30','-w','\n%{http_code}',BOX+sync],{encoding:'utf8',maxBuffer:5e7}),cut=res.lastIndexOf('\n'),code=res.slice(cut+1).trim();
  if(code!=='200'&&code!=='404')throw Error('The drop box answered HTTP '+code);
  const v=code==='200'&&JSON.parse(res.slice(0,cut)).fields?.v?.stringValue;
  if(v){const o=await open(v);
    if(o.profile&&(o.profile.updatedAt||'')>(st.profile?.updatedAt||'')){
      // A different résumé: drop matches made for the old one, except jobs that were saved, applied to or hidden.
      if(st.profile&&(o.profile.rid||'')!==(st.profile.rid||''))swapped=true;
      st.profile=o.profile;news++}
    for(const[k,m]of Object.entries(o.marks||{}))if(!st.marks[k]||m.at>st.marks[k].at){st.marks[k]=m;news++}}
  if(swapped){st.about=null;st.jobs=st.jobs.filter(j=>['saved','applied','hidden'].includes(st.marks[j.id]?.state))}
  for(const m of Object.values(st.marks))delete m.why; // hiding a job says nothing about similar jobs
  writeFileSync(file,JSON.stringify(st,null,1));console.log(JSON.stringify({alerts,hasProfile:!!(st.profile?.done&&st.profile.resume?.trim()),newFromPhone:news,jobs:st.jobs.length}));
}else if(cmd==='push'){const st=JSON.parse(readFileSync(file,'utf8'));if(!Array.isArray(st.jobs))throw Error('jobs must be a list');writeFileSync(data,await seal(st)+'\n');console.log('data.enc written')}
else throw Error('Use pull, push or topics');
