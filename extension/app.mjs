import {api as request} from './api.mjs'
import {cards,analyze,crunch} from './core.mjs'
import {recall} from './recall.mjs'
const store=chrome.storage.session
const school=window.location.ancestorOrigins?.[0]
if(school && /^https:\/\/[a-z0-9.-]+\.instructure\.com$/i.test(school)){
 document.querySelector('#school').value=school
 document.querySelector('#school').readOnly=true
 document.querySelector('#close').onclick=()=>parent.postMessage('sprig-close',school)
 document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelector('#close').click()})
}
import {sources,extract,readLink} from './links.mjs'
let assignmentCourse, generation=0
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
  const task=getDocument({data:new Uint8Array(await r.arrayBuffer()),isEvalSupported:false})
  try{
    const doc=await task.promise; let text=''
    for(let i=1;i<=Math.min(10,doc.numPages);i++){
      const page=await doc.getPage(i)
      text+=(await page.getTextContent()).items.map(x=>x.str+(x.hasEOL?'\n':' ')).join(' ')+'\n'
    }
    return {source:f.display_name||f.name,cards:file?recall(text):cards(text)}
  }finally{await task.destroy()}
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
 if(!$('#assignment').hidden)$('#practice').hidden=true
 else if(c.id&&c.next&&!c.cards)load()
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
 const {state:s,origin,progress}=await store.get(null)
 if(progress){ $('#status').textContent=progress;return }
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
 if(s.courses.length)render(s.courses.find(c=>c.name===chosen)||s.courses.find(c=>assignmentCourse && String(c.id)===assignmentCourse)||s.courses[0])
 else $('main').textContent='No active courses.'
}
store.onChanged.addListener(()=>refresh())
refresh()
chrome.runtime.sendMessage({})

window.addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==school||event.data?.type!=='sprig-assignment')return
 const {title,text,html,loading,course}=event.data
 assignmentCourse=course
 store.get('state').then(({state})=>{
  const current=state?.courses?.find(c=>String(c.id)===course)
  if(current&&current.name!==chosen)render(current)
 })
 const box=$('#assignment')
 box.hidden=false
 if($('#practice'))$('#practice').hidden=true
 box.innerHTML='<article><small>Assignment recall</small><h2>'+esc(title)+'</h2><div id="sources"></div><div id="deck"></div></article>'
 const deck=$('#deck')
 if(loading){deck.textContent='Reading instructions...';return}
 let links=[];let content=text||''
 if(html){
  const template=document.createElement('template')
  template.innerHTML=html
  links=sources(template.content,school)
  content=extract(template.content)
 }
 function start(cards){
  const queue=[...cards]
  function show(){
   if(!queue.length){
    deck.innerHTML='<p>All cards reviewed.</p><button>Practice again</button>'
    deck.querySelector('button').onclick=()=>start(cards)
    return
   }
   const [question,answer]=queue[0]
   deck.innerHTML='<small>'+queue.length+' remaining</small><p style="font-size:20px">'+esc(question)+'</p><textarea aria-label="Your response" placeholder="Recall it before checking..." style="width:100%;padding:12px;border-radius:12px;font:inherit"></textarea><p id="feedback"></p><button id="check">'+(answer?'Reveal answer':'Self-check')+'</button>'
   $('#check').onclick=()=>{
    $('#check').remove()
    $('#feedback').textContent=answer?'Answer: '+answer:'No answer key in this prompt. Check your response against your notes.'
    for(const label of ['Review again','Got it']){
     const b=document.createElement('button')
     b.textContent=label
     b.onclick=()=>{const card=queue.shift();if(label==='Review again')queue.push(card);show()}
     deck.append(b)
    }
   }
  }
  show()
 }
 const source=$('#sources')
 let attempt=0
 if(links.length){
  const select=document.createElement('select')
  select.setAttribute('aria-label','Study material')
  links.forEach(({label},i)=>select.add(new Option(label,i)))
  if(links.length>1)source.append(select)
  const status=document.createElement('p'),button=document.createElement('button')
  source.append(status,button)
  async function read(grant=false){
   const n=++attempt
   const {url,label}=links[Number(select.value)]
   const access={origins:[url.origin+'/*']}
   status.textContent='Reading '+label+'...'
   deck.replaceChildren()
   button.hidden=true
   try{
    const allowed=grant?await chrome.permissions.request(access):await chrome.permissions.contains(access)
    if(n!==attempt)return
    if(!allowed){
     status.textContent=label+' / '+url.hostname
     button.textContent='Allow and read '+url.hostname
     button.hidden=false
     button.onclick=()=>read(true)
     fallback()
     return
    }
    const result=await readLink(url,school)
    const items=result.file?(await practice(null,result.file)).cards:recall(result.text)
    if(n!==attempt)return
    if(!items.length)throw Error()
    status.textContent=label+' / '+url.hostname
    start(items)
   }catch{
    if(n!==attempt)return
    status.textContent='Could not read '+label+'. It may need sign-in or contain only images.'
    button.hidden=false
    button.textContent='Retry'
    button.onclick=()=>read()
    fallback()
   }
  }
  select.onchange=()=>read()
  read()
  return
 }
 fallback()
 function fallback(){
 const items=recall(content)
 if(items.length&&!links.length)start(items)
 else{
  deck.innerHTML='<p>Choose a text PDF from this assignment.</p><input type="file" accept="application/pdf" aria-label="Assignment PDF"><p id="pdfStatus"></p>'
  deck.querySelector('input').onchange=async e=>{
   const file=e.target.files[0]
   if(!file)return
   $('#pdfStatus').textContent='Reading PDF...'
   const ticket=attempt; const data=await practice(null,file).catch(()=>null);if(ticket!==attempt)return
   if(data?.cards?.length)start(data.cards)
   else $('#pdfStatus').textContent='No readable text found. Try another worksheet.'
  }
 }
 }
})
