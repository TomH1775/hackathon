import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {analyze,cards,crunch} from './core.mjs'
const {CANVAS_URL, CANVAS_TOKEN}=process.env
const demo=!CANVAS_URL&&!CANVAS_TOKEN
const host='127.0.0.1:4173'
const html=readFileSync('index.html')
async function api(path){
  let url=new URL('/api/v1/'+path,CANVAS_URL),rows=[]
  while(url){
    if(url.protocol!=='https:'||url.origin!==new URL(CANVAS_URL).origin)throw Error()
    const r=await fetch(url,{headers:{Authorization:'Bearer '+CANVAS_TOKEN},redirect:'error',signal:AbortSignal.timeout(20000)})
    if(!r.ok)throw Error()
    rows.push(...await r.json())
    const next=r.headers.get('link')?.match(/<([^>]+)>; rel="next"/)?.[1]
    url=next?new URL(next):null
  }
  return rows
}
async function practice(id){
  const files=await api('courses/'+id+'/files?content_types[]=application/pdf&sort=updated_at&order=desc&per_page=20')
  const f=files.find(x=>x.size<8000000 && x.url?.startsWith('https:') && !x.locked_for_user)
  if(!f)return {}
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs')
  const r=await fetch(f.url,{signal:AbortSignal.timeout(15000)})
  if(!r.ok)throw Error()
  const doc=await getDocument({data:new Uint8Array(await r.arrayBuffer()),isEvalSupported:false}).promise
  try{
    let text=''
    for(let i=1;i<=Math.min(10,doc.numPages);i++){
      const page=await doc.getPage(i)
      text+=(await page.getTextContent()).items.map(x=>x.str).join(' ')+'\n'
    }
    return {source:f.display_name,cards:cards(text)}
  }finally{await doc.destroy()}
}
function sample(){
  const friday=new Date()
  friday.setDate(friday.getDate()+((5-friday.getDay()+7)%7||7))
  friday.setHours(12)
  const assignment=(name,score,due_at)=>({name,id:name,points_possible:100,submission:{score},due_at})
  const c=analyze({name:'Biology',apply_assignment_group_weights:true},[
    {name:'Tests',group_weight:65,assignments:[assignment('Cells quiz',76),assignment('Genetics test',null,friday)]},
    {name:'Homework',group_weight:35,assignments:[assignment('Cells',96),...Array.from({length:9},(_,i)=>assignment('Review '+i,null,friday))]}])
  return [{...c,source:'Sample genetics notes',cards:cards('A recessive trait needs two matching copies to appear in simple inheritance. A genotype is the pair of alleles an organism carries. The observable traits of an organism form its phenotype.')}]
}
let state={demo,loading:true},previous=new Map(),busy=false
async function sync(){
  if(busy)return
  busy=true
  try{
    const courses=demo?sample():[]
    if(!demo){
      if(!CANVAS_TOKEN||!CANVAS_URL)throw Error()
      for(const c of await api('courses?enrollment_type=student&enrollment_state=active&per_page=100')){
        const groups=await api('courses/'+c.id+'/assignment_groups?include[]=assignments&include[]=submission&per_page=100')
        const result=analyze(c,groups)
        if(result.next)Object.assign(result,await practice(c.id).catch(()=>({})))
        courses.push(result)
      }
    }
    courses.sort((a,b)=>(Date.parse(a.date)||Infinity)-(Date.parse(b.date)||Infinity))
    const now=new Map(),updates=[]
    for(const c of courses)for(const [id,score,name] of c.scores){
      if(state.time && previous.get(id)!==score)updates.push(c.name+' / '+name+' scored '+score+' points')
      now.set(id,score)
    }
    previous=now
    state={demo,courses,time:Date.now(),crunch:crunch(courses),news:updates.join(' · ')||state.news}
  }catch{state={...state,loading:false,error:true}}
  finally{busy=false}
}
sync()
setInterval(sync,300000)
createServer((req,res)=>{
  if(req.headers.host!==host||['cross-site','same-site'].includes(req.headers['sec-fetch-site']))return res.writeHead(403).end()
  const data=req.url==='/data'
  res.writeHead(200,{'Content-Type':data?'application/json':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'})
  res.end(data?JSON.stringify(state):html)
}).listen(4173,'127.0.0.1')
