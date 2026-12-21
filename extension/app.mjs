import {api as request} from './api.mjs'
import {cards,analyze,crunch} from './core.mjs'
const store=chrome.storage.session
let generation=0
async function api(path){return request(path,(await store.get('origin')).origin)}
async function practice(id,file){
  let f=file
  if(!f){
  const files=await api('courses/'+id+'/files?content_types[]=application/pdf&sort=updated_at&order=desc&per_page=20')
  f=files.find(x=>x.size<8000000 && x.url?.startsWith('https:') && !x.locked_for_user)
  if(!f)return {}
  }
  const {getDocument,GlobalWorkerOptions}=await import('./pdf.min.mjs')
  GlobalWorkerOptions.workerSrc="./pdf.worker.min.mjs"
  const r=file||await fetch(f.url,{credentials:"include",signal:AbortSignal.timeout(15000)})
  if(!file&&!r.ok)throw Error()
  const doc=await getDocument({data:new Uint8Array(await r.arrayBuffer()),isEvalSupported:false}).promise
  try{
    let text=''
    for(let i=1;i<=Math.min(10,doc.numPages);i++){
      const page=await doc.getPage(i)
      text+=(await page.getTextContent()).items.map(x=>x.str).join(' ')+'\n'
    }
    return {source:f.display_name||f.name,cards:cards(text)}
  }finally{await doc.destroy()}
}

const $=s=>document.querySelector(s)
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const date=x=>new Date(x).toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})
const pct=x=>x==null?'No grade':x+'%'
let last='',chosen='',message=''
function render(c){
 const serial=++generation
 chosen=c.name
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.textContent===chosen))
 $('main').innerHTML=`<article><small>${c.next?'Up next / '+date(c.date):'Course overview'}</small>
 <h1>${esc(c.next||c.name)}</h1>
 ${c.hw!=null&&c.test!=null&&c.hw>c.test?`<p>Tests trail homework by <b>${+(c.hw-c.test).toFixed(1)} points</b> (${c.test}% vs ${c.hw}%).</p>`:''}
 ${c.cards?.length?'<a href="#practice">Start practice ↓</a>':''}</article>
 <section><small>Grade forecast</small><h2>Current grade · ${pct(c.current)}</h2>
 <div class="row">${c.forecast.map((n,i)=>`<div>Score ${[70,85,95][i]}%<b>${pct(n)}</b></div>`).join('')||'No upcoming scored test found.'}</div>
 <p>${esc(c.weights)} · Estimated, assuming other grades stay fixed.</p></section>
 <section id="practice"><small>Recall practice</small><p>${esc(c.source||'No readable course PDF available.')}</p><div id="card"></div></section>`
 let i=0
 function show(){
  const [q,a]=c.cards[i]
  $('#card').innerHTML=`<small>${i+1} of ${c.cards.length}</small><h2>${esc(q)}</h2><p><span id="answer" hidden>${esc(a)}</span></p><button id="reveal">Reveal answer</button> <button id="next">Next →</button>`
  $('#reveal').onclick=()=>$('#answer').hidden=false
  $('#next').onclick=()=>{i=(i+1)%c.cards.length;show()}
 }
 if(c.cards?.length)show()
 const label=document.createElement('label')
 label.textContent='Practice from a local PDF '
 const input=document.createElement('input')
 input.type='file';input.accept='application/pdf'
 label.append(input);$('#practice').append(label)
 let seq=0
 async function load(file){
   const n=++seq
   $('#practice p').textContent='Reading notes...'
   const result=await practice(c.id,file).catch(()=>({}))
   if(serial!==generation||n!==seq)return
   $('#card').replaceChildren()
   $('#practice p').textContent=result.cards?.length?result.source:'No readable notes. Choose a text PDF below.'
   if(result.cards?.length){c.cards=result.cards;i=0;show()}
 }
 input.onchange=()=>{if(input.files[0])load(input.files[0])}
 if(c.id&&c.next&&!c.cards)load()
}

async function connect(origin){
 generation++;last='';chosen=''
 $('main').replaceChildren();$('nav').replaceChildren()
 $('#notice').textContent=''
 $('#status').textContent='Checking courses...'
 await chrome.runtime.sendMessage({origin})
 await refresh()
}
$('#demo').onclick=()=>connect('')
$('#connect').onclick=async()=>{
 try{
 const url=new URL($('#school').value)
 if(url.protocol!=='https:')throw Error()
 if(await chrome.permissions.request({origins:[url.origin+'/*']}))await connect(url.origin)
 else $('#status').textContent='Site permission declined'
 }catch{$('#status').textContent='Enter your HTTPS Canvas site'}
}
async function refresh(){
 const {state:s,origin}=await store.get(null)
 if(!s)return
 if(s.error){$('main').replaceChildren();$('nav').replaceChildren();$('#notice').textContent='Sign in to Canvas in this Chrome profile, then reconnect.';last=''}
 if(origin&&!$('#school').value)$('#school').value=origin
 $('#status').textContent=s.error?'Sync failed · check Canvas settings':(s.demo?'Sample data':'Canvas')+' · '+new Date(s.time).toLocaleTimeString()
 if(!s.courses)return
 const msg=[s.news,s.crunch?'Busy week from '+date(s.crunch)+' · 10+ assignments due in seven days':''].filter(Boolean).join(' / ')
 $('#notice').innerHTML=msg?'<aside>'+esc(msg)+'</aside>':''
 
 message=msg
 if(last===JSON.stringify(s.courses))return
 last=JSON.stringify(s.courses)
 $('nav').replaceChildren()
 for(const c of s.courses){
  const b=document.createElement('button');b.textContent=c.name;b.onclick=()=>render(c);$('nav').append(b)
 }
 if(s.courses.length)render(s.courses.find(c=>c.name===chosen)||s.courses[0])
 else $('main').textContent='No active courses.'
}
store.onChanged.addListener(()=>refresh())
refresh()
chrome.runtime.sendMessage({})
