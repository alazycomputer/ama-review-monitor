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
function freshness(){
 if(!data)return
 const age=Date.now()/1000-data.at
 const old=age>360||age< -90
 el('age').textContent=(old?'Last known update':'Updated')+' · '+date(data.at*1000)
 el('warning').textContent=[failed,old?'Updates are stale. The PC or its connection may be offline. These readings are historical.':''].filter(Boolean).join(' ')
 el('warning').hidden=!el('warning').textContent
}
function render(){
 const live=isLive()
 document.title='AMA · '+(live?'Live review':'Overview')
 el('title').textContent=live?'Live review':'Review overview'
 for(const id of ['home','live'])el(id).setAttribute('aria-current',live===(id==='live')?'page':'false')
 el('unlock').hidden=!!data;app.hidden=el('lock').hidden=!data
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
function lock(){
 generation++;secret=null;data=null;selected='';failed='';el('key').value=''
 el('age').textContent=el('error').textContent=el('warning').textContent=''
 render()
}
async function refresh(){
 if(!secret||pending)return
 pending=true;lastTry=Date.now()
 const g=generation
 el('refresh').disabled=el('choose').disabled=true
 let reason='Could not reach GitHub. Check your connection and try again.'
 try{
  const res=await fetch(endpoint,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)})
  if(res.status===403||res.status===429)reason='GitHub temporarily limited updates. Try again later.'
  if(!res.ok)throw Error()
  const packet=(await res.json()).body
  if(g!==generation)return
  if(typeof packet!=='string'||!packet.startsWith('AMA1.'))throw Error()
  reason='Unable to unlock this update. Check the key and try again.'
  const bytes=decode(packet.slice(5))
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode('ama-review-monitor/status-v1')},secret,bytes.slice(12))
  if(g!==generation)return
  const snapshot=JSON.parse(new TextDecoder().decode(raw))
  if(!Number.isSafeInteger(snapshot.at)||snapshot.at<(data?.at||0))throw Error()
  data=snapshot;failed='';render()
 }catch{
  if(g!==generation)return
  if(!data){lock();el('error').textContent=reason}
  else{failed=reason;freshness()}
 }finally{pending=false;el('refresh').disabled=el('choose').disabled=false}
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
  secret=k;el('error').textContent='Retrieving encrypted update…';await refresh()
 }catch{lock();el('error').textContent='Choose a valid AMA monitor key file.'}
}
el('choose').onclick=()=>el('key').click()
el('refresh').onclick=refresh;el('lock').onclick=lock
window.addEventListener('pagehide',lock)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){hiddenSince=Date.now();return}
 if(hiddenSince&&Date.now()-hiddenSince>=900000)lock()
 tick()
})
function tick(){
 if(!secret||document.hidden)return
 freshness()
 if(Date.now()-lastTry>=75000)refresh()
}
setInterval(tick,5000)
render()
})()
