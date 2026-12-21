import {api as request} from './api.mjs'
import {cards,analyze,crunch} from './core.mjs'
const store=chrome.storage.session
function sample(){
  const friday=new Date()
  friday.setDate(friday.getDate()+((5-friday.getDay()+7)%7||7))
  friday.setHours(12)
  const assignment=(name,score,due_at)=>({name,id:name,points_possible:100,submission:{score},due_at})
  const c=analyze({name:'Biology',apply_assignment_group_weights:true},[
    {name:'Tests',group_weight:65,assignments:[assignment('Cells quiz',76),assignment('Genetics test',null,friday.toISOString())]},
    {name:'Homework',group_weight:35,assignments:[assignment('Cells',96),...Array.from({length:9},(_,i)=>assignment('Review '+i,null,friday.toISOString()))]}])
  return [{...c,source:'Sample genetics notes',cards:cards('A recessive trait needs two matching copies to appear in simple inheritance. A genotype is the pair of alleles an organism carries. The observable traits of an organism form its phenotype.')}]
}

async function sync(){
 const {origin,state={},scores=[]}=await store.get(null)
 const api=p=>request(p,origin),demo=!origin,previous=new Map(scores)
 let latest
 try{
    const courses=demo?sample():[]
    if(!demo){

      const list=await api('courses?enrollment_type=student&enrollment_state=active&per_page=100')
      for(const c of list){
        await store.set({progress:'Checking course '+(courses.length+1)+' of '+list.length})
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

 await store.set({progress:null,state:latest,scores:[...now]})
 if(!demo&&(updates.length||latest.crunch&&!state.crunch))await chrome.action.setBadgeText({text:'!'})
 }catch{await store.set({progress:null,state:{error:true}})}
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
chrome.action.onClicked.addListener(async tab=>{
 const target={tabId:tab.id}
 if(!/^https:\/\/[a-z0-9.-]+\.instructure\.com\//i.test(tab.url||'')){
   await chrome.action.setTitle({tabId:tab.id,title:'Open Sprig on your Canvas page'})
   return
 }
 await chrome.action.setBadgeText({text:''})
 await chrome.scripting.executeScript({target,files:['panel.js']})
})
chrome.alarms.onAlarm.addListener(()=>run())
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.url!==chrome.runtime.getURL('index.html'))return
 run(m).then(()=>reply(true),()=>reply(false))
 return true
})
chrome.alarms.get('grades').then(a=>{if(!a)chrome.alarms.create('grades',{periodInMinutes:5})})
