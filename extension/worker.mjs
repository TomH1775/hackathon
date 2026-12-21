import {api as request} from './api.mjs'
import {cards,analyze,crunch} from './core.mjs'
const store=chrome.storage.session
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

async function sync(){
 const {origin,state={},scores=[]}=await store.get(null)
 const api=p=>request(p,origin),demo=!origin,previous=new Map(scores)
 let latest
 try{
    const courses=demo?sample():[]
    if(!demo){

      for(const c of await api('courses?enrollment_type=student&enrollment_state=active&per_page=100')){
        const groups=await api('courses/'+c.id+'/assignment_groups?include[]=assignments&include[]=submission&per_page=100')
        const result=analyze(c,groups)
        result.id=c.id
        courses.push(result)
      }
    }
    courses.sort((a,b)=>(Date.parse(a.date)||Infinity)-(Date.parse(b.date)||Infinity))
    const now=new Map(),updates=[]
    for(const c of courses)for(const [id,score,name] of c.scores){
      if(state.time && previous.get(id)!==score)updates.push(c.name+' / '+name+' scored '+score+' points')
      now.set(id,score)
    }

    latest={demo,courses,time:Date.now(),crunch:crunch(courses),news:updates.join(' · ')||state.news}

 await store.set({state:latest,scores:[...now]})
 if(!demo&&(updates.length||latest.crunch&&!state.crunch))await chrome.action.setBadgeText({text:'!'})
 }catch{await store.set({state:{error:true}})}
}
let job=Promise.resolve()
function run(m={}){
 job=job.catch(()=>{}).then(async()=>{
 if('origin' in m){
 const {origin}=await store.get('origin')
 if(origin&&origin!==m.origin)await chrome.permissions.remove({origins:[origin+'/*']})
 await store.clear()
 await store.set({origin:m.origin})
 }
 await sync()
 })
 return job
}
chrome.action.onClicked.addListener(()=>{
 chrome.action.setBadgeText({text:''})
 chrome.tabs.create({url:chrome.runtime.getURL('index.html')})
})
chrome.alarms.onAlarm.addListener(()=>run())
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.url!==chrome.runtime.getURL('index.html'))return
 run(m).then(()=>reply(true),()=>reply(false))
 return true
})
chrome.alarms.get('grades').then(a=>{if(!a)chrome.alarms.create('grades',{periodInMinutes:5})})
