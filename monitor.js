'use strict';
(()=>{
const el=id=>document.getElementById(id)
const app=document.querySelector('main')
const base=new URL('.',document.currentScript.src)
const endpoint='https://api.github.com/repos/alazycomputer/ama-review-monitor/releases/tags/status-v1'
const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const date=d=>new Date(d).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'})
const badge=(v,t='')=>'<span class="badge '+esc(t)+'">'+esc(v)+'</span>'
const row=(k,v)=>'<div class="row"><div>'+k+'</div><div class="right">'+v+'</div></div>'
const card=(title,body)=>'<article><h2>'+esc(title)+'</h2>'+body+'</article>'
const metrics=entries=>'<div class="metrics">'+entries.map(([k,v])=>'<article><small>'+esc(k)+'</small><div class="metric">'+esc(v)+'</div></article>').join('')+'</div>'
const isLive=()=>location.pathname.endsWith('/live/')
let secret,data,selected='',pending=false,generation=0,lastTry=0,failed='',hiddenSince=0
let remembered='',saveAfterUnlock=false,storageWarning=''
const intro=el('intro').textContent
let peers
try{
 peers=new BroadcastChannel('ama-review-monitor')
 peers.onmessage=e=>{if(e.data==='forget')clearMemory()}
}catch{}
// Structured cloning keeps the Web Crypto key non-extractable. Never persist file
// bytes, decrypted data, URLs or tokens. Both views use this same origin.
function keyStore(mode,record){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('ama-review-monitor',1)
  let blocked=false
  request.onupgradeneeded=()=>request.result.createObjectStore('keys')
  request.onblocked=()=>{blocked=true;reject(Error())}
  request.onerror=()=>reject(request.error)
  request.onsuccess=()=>{
   const db=request.result
   if(blocked){db.close();return}
   try{
    const tx=db.transaction('keys',mode==='read'?'readonly':'readwrite')
    const store=tx.objectStore('keys')
    let current
    tx.onabort=()=>reject(tx.error)
    tx.oncomplete=()=>resolve(current)
    if(mode==='save')store.put(record,'viewer')
    else if(mode==='forget')store.delete('viewer')
    else{
     const read=store.get('viewer')
     read.onsuccess=()=>{
      current=read.result
      // A stale tab must never remove a newer key installed by another tab.
      if(mode==='revoke'&&current?.id===record)store.delete('viewer')
     }
    }
   }catch(err){reject(err)}
   finally{db.close()}
  }
 })
}
function freshness(){
 if(!data)return
 const age=Date.now()/1000-data.at
 const old=age>360||age< -90
 el('age').textContent=(old?'Last known update':'Updated')+' · '+date(data.at*1000)
 el('warning').textContent=[storageWarning,failed,old?'Updates are stale. The PC or its connection may be offline. These readings are historical.':''].filter(Boolean).join(' ')
 el('warning').hidden=!el('warning').textContent
}
function render(){
 const live=isLive()
 document.title='AMA · '+(live?'Live review':'Overview')
 el('title').textContent=live?'Live review':'Review overview'
 for(const id of ['home','live'])el(id).setAttribute('aria-current',live===(id==='live')?'page':'false')
 el('unlock').hidden=!!data;app.hidden=!data;el('lock').hidden=!secret
 el('lock').textContent=remembered?'Forget browser':'Lock viewer'
 el('intro').textContent=secret?(remembered?'Checking the latest update with your saved key.':'Checking the latest encrypted update.'):intro
 el('choose').hidden=el('trust').hidden=!!secret
 el('retry').hidden=!secret||pending
 if(!data){el('view').replaceChildren();return}
 freshness()
 let html='<div class="between"><h1>'+el('title').textContent+'</h1>'+badge(data.paused?'Analysis paused':'Read only',data.paused?'warn':'')+'</div>'
 const jobs=data.reviews
 if(live){
  const r=jobs.find(x=>x.id===selected)||jobs[0]
  if(!r)html+='<p>No live project reviews recorded.</p>'
  else{
   html+='<select aria-label="Choose review" id="job"><option value="">Follow current review</option>'+jobs.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?'selected':'')+'>'+esc(x.project+' / '+x.space+' · '+x.id)+'</option>').join('')+'</select>'
   const pct=r.total?Math.round(100*r.reviewed/r.total):0
   html+='<article><div class="between"><span class="sub">'+esc(r.project)+'</span>'+badge(r.step,r.active?'ok':r.step==='QA hold'?'warn':'')+'</div><h2 class="headline">'+esc(r.space)+'</h2><small>'+esc([r.id,r.stage,r.revision].join(' · '))+'</small>'
   html+='<progress aria-label="Plotted sheets inspected" max="100" value="'+pct+'"></progress><div class="between"><b>'+r.reviewed+' / '+r.total+' sheets reviewed</b><span class="sub">'+(r.pages?'Pages '+r.pages.join(', '):'Last change · '+date(r.updated))+'</span></div>'
   html+='<div class="track">'+['Prepare','Inspect sheets','Compare','Report & QA','Finish'].map((s,i)=>'<div class="'+(i<r.stageNo||r.step==='Reviewed'?'past':i===r.stageNo?'here':'')+'">'+s+'</div>').join('')+'</div></article>'
   html+=metrics([['Sheets',r.total||'—'],[r.active?'Draft findings':'Findings',r.findings],['QA batches',r.qaTotal?r.qaDone+' / '+r.qaTotal:r.step==='Reviewed'?'Passed':r.step==='QA hold'?'Hold':'—'],['Progress',r.total?pct+'%':'—']])
   html+=card('Report delivery',row('Recipient status',badge(r.dispatch||'No send recorded',r.dispatch==='Delivered'?'ok':''))+'<p class="sub">Delivery requires evidence. It does not confirm that the recipient opened the message.</p>')
  }
 }else{
  const queue=data.queue,checks=Object.entries(data.checks),alerts=checks.filter(([,s])=>s!=='ok').length
  const mail=data.mail
  html+=metrics([['Projects',data.stats.projects],['Reviews',data.stats.reviews],['Sheets',data.stats.sheets],['Intake needs attention',queue['Needs attention']||0]])
  html+='<div class="grid"><div class="stack">'+card('Review activity',jobs.map(r=>row('<b>'+esc(r.space)+'</b><small>'+esc(r.project)+'</small><small>'+esc([r.stage,r.revision,r.id].join(' · '))+'</small>',badge(r.step,r.active?'ok':r.step==='QA hold'?'warn':'')+'<small>'+r.reviewed+'/'+r.total+' sheets</small><button data-job="'+esc(r.id)+'">Track ↗</button>')).join('')||'<p>No reviews yet.</p>')
  html+=card('Mail intake',Object.entries(queue).map(([s,n])=>row(esc(s),n)).join('')||'<p>No submissions</p>')+'</div><div class="stack">'
  html+=card('Email delivery · 30 days',row('Delivered',mail.Delivered||0)+row('Sent · unconfirmed',mail.Sent||0)+row('Awaiting evidence',(mail.Submitted||0)+(mail.Pending||0))+row('Failed or delayed',(mail.Failed||0)+(mail.Delayed||0)))
  html+=card('Server health',row('Drive free',data.free+' GiB')+row('Checks requiring attention',checks.length?alerts:'Unavailable')+checks.sort((a,b)=>(a[1]==='ok')-(b[1]==='ok')).map(([s,v])=>row(esc(s),badge(({ok:'Healthy',error:'Error',warn:'Warning',unknown:'Unknown'})[v]||'Unknown',v))).join(''))+'</div></div>'
 }
 el('view').innerHTML=html
 if(el('job'))el('job').onchange=e=>{selected=e.target.value;render()}
}
function go(live){history.pushState(null,'',new URL(live?'live/':'./',base));render();scrollTo(0,0)}
for(const id of ['home','live']){
 el(id).href=new URL(id==='home'?'./':'live/',base)
 el(id).onclick=e=>{e.preventDefault();selected='';go(id==='live')}
}
window.onpopstate=render
el('view').onclick=e=>{const id=e.target.dataset.job;if(id){selected=id;go(true)}}
function clearMemory(message=''){
 generation++;secret=null;data=null;selected='';failed='';el('key').value=''
 pending=false;remembered='';saveAfterUnlock=false;storageWarning=''
 el('refresh').disabled=el('choose').disabled=false
 el('age').textContent=el('error').textContent=el('warning').textContent=''
 el('error').textContent=message
 render()
}
async function lock(){
 const forget=!!remembered||saveAfterUnlock
 clearMemory()
 if(!forget)return
 const g=generation
 el('choose').disabled=true
 try{
  await keyStore('forget')
  peers?.postMessage('forget')
 }catch{
  if(g===generation)el('error').textContent='Could not remove the saved key. Clear this site’s data in browser settings.'
 }finally{if(g===generation)el('choose').disabled=false}
}
async function restore(){
 const g=++generation
 el('choose').disabled=true
 let entry
 try{entry=await keyStore('read')}catch{}
 if(g!==generation)return
 el('choose').disabled=false
 const k=entry?.key
 if(!entry?.id||k?.type!=='secret'||k.extractable!==false||k.algorithm?.name!=='AES-GCM'||k.algorithm.length!==256||!k.usages?.includes('decrypt'))return
 remembered=entry.id;secret=k
 await refresh()
}
async function refresh(){
 if(!secret||pending)return
 pending=true;lastTry=Date.now()
 const g=generation
 el('refresh').disabled=el('choose').disabled=true
 if(!data){el('error').textContent='';render()}
 let reason='Could not reach GitHub. Check your connection and try again.'
 try{
  const res=await fetch(endpoint,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)})
  if(res.status===403||res.status===429)reason='GitHub temporarily limited updates. Try again later.'
  if(!res.ok)throw Error()
  const packet=(await res.json()).body
  if(g!==generation)return
  if(typeof packet!=='string'||!packet.startsWith('AMA1.'))throw Error()
  const bytes=decode(packet.slice(5))
  // Only a complete v1 frame can indicate that a key has been replaced.
  if(bytes.length!==12+16384+16)throw Error()
  let raw
  try{
   raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode('ama-review-monitor/status-v1')},secret,bytes.slice(12))
  }catch(err){
   if(g!==generation)return
   if(err.name!=='OperationError')throw err
   const oldId=remembered
   clearMemory(oldId?'The saved key cannot unlock this update. Choose the latest key from Remote access.':'Unable to unlock this update. Check the key and try again.')
   if(oldId){
    const next=generation
    try{await keyStore('revoke',oldId)}
    catch{if(next===generation)el('error').textContent+=' Clear this site’s data to remove the old key.'}
   }
   return
  }
  if(g!==generation)return
  const snapshot=JSON.parse(new TextDecoder().decode(raw))
  reason='GitHub returned an older or unreadable update. Try again shortly.'
  if(!Number.isSafeInteger(snapshot.at)||snapshot.at<(data?.at||0)||!Array.isArray(snapshot.reviews))throw Error()
  if(saveAfterUnlock){
   const id=crypto.randomUUID()
   try{
    await keyStore('save',{key:secret,id})
    if(g!==generation)return
    remembered=id
   }catch{
    if(g!==generation)return
    storageWarning='This browser could not save your key. Access will last for this page only.'
   }
   saveAfterUnlock=false
  }
  data=snapshot;failed='';render()
 }catch{
  if(g!==generation)return
  if(!data)el('error').textContent=reason
  else{failed=reason;freshness()}
 }finally{
  if(g===generation){
   pending=false;el('refresh').disabled=el('choose').disabled=false
   if(!data)render()
  }
 }
}
el('key').onchange=async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 const g=++generation
 try{
  if(file.size>120)throw Error()
  const text=(await file.text()).trim()
  if(!text.startsWith('AMA-view-1.'))throw Error()
  const bytes=decode(text.slice(11))
  if(bytes.length!==32)throw Error()
  const k=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
  if(g!==generation)return
  secret=k;saveAfterUnlock=el('remember').checked;await refresh()
 }catch{if(g===generation)clearMemory('Choose a valid AMA monitor key file.')}
}
el('choose').onclick=()=>el('key').click()
el('refresh').onclick=el('retry').onclick=refresh;el('lock').onclick=lock
window.addEventListener('pagehide',()=>clearMemory())
window.addEventListener('pageshow',event=>{if(event.persisted)restore()})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){hiddenSince=Date.now();return}
 if(!remembered&&hiddenSince&&Date.now()-hiddenSince>=900000)clearMemory()
 tick()
})
function tick(){
 if(!secret||document.hidden)return
 freshness()
 if(Date.now()-lastTry>=75000)refresh()
}
setInterval(tick,5000)
render()
restore()
})()
