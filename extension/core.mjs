export function grade(groups,weighted,next=null,pct=0){
  let sum=0,total=0
  for(const g of groups){
    let earned=0,points=0
    for(const a of g.assignments){
      if(a.omit_from_final_grade || a.submission?.excused) continue
      const score=a===next?a.points_possible*pct/100:a.submission?.score
      if(score!=null && a.points_possible!=null){
        earned+=score
        points+=a.points_possible
      }
    }
    if(!points) continue
    const weight=weighted?g.group_weight:points
    sum+=weight*earned/points
    total+=weight
  }
  return total?+(100*sum/total).toFixed(1):null
}
export function cards(text){
  return text.split(/(?<=[.!?])\s+|\n/).flatMap(line=>{
    const words=line.match(/[A-Za-z]{5,}/g)?.filter(w=>!/^which$|^these$|^their$|^there$|^about$/i.test(w))
    if(!words || line.length<25 || line.length>250)return []
    const answer=words.sort((a,b)=>b.length-a.length)[0]
    return [[line.replaceAll(answer,'_____'),answer]]
  }).slice(0,8)
}
const exam=/test|quiz|exam|midterm|final\b/i
export function analyze(c,groups){
  const all=groups.flatMap(g=>g.assignments)
  const due=all.filter(a=>Date.parse(a.due_at)>Date.now() && a.submission?.score==null && !a.submission?.excused).sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at))
  const next=due.find(a=>exam.test(a.name))
  const category=re=>grade(groups.filter(g=>re.test(g.name)),false)
  const test=category(exam),hw=category(/homework|practice/i)
  const calc=(a,p)=>grade(groups,c.apply_assignment_group_weights,a,p)
  return {name:c.name,current:calc(),test,hw,due:due.map(a=>a.due_at),next:next?.name,date:next?.due_at,
    weights:c.apply_assignment_group_weights?groups.map(g=>g.name+' '+g.group_weight+'%').join(' / '):'Total points',
    forecast:next?.points_possible && !next.omit_from_final_grade?[70,85,95].map(p=>calc(next,p)):[],
    scores:all.filter(a=>a.submission?.score!=null).map(a=>[a.id,a.submission.score,a.name])}
}
export function crunch(courses){
  const dates=courses.flatMap(c=>c.due).map(Date.parse).sort((a,b)=>a-b)
  return dates.find((d,i)=>dates[i+9]-d<604800000)
}
