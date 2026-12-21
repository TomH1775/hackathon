// Grade math for the extension. Plain ES module: no Node or Chrome APIs.
// Ported from core.mjs on the toms branch (TomH1775).

// Current grade, or the grade if `next` scored `pct` percent.
// groups: Canvas assignment groups with assignments[] and submission.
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

// Start of the first 7-day window holding 10+ due dates, else undefined.
export function crunch(courses){
  const dates=courses.flatMap(c=>c.due).map(Date.parse).sort((a,b)=>a-b)
  return dates.find((d,i)=>dates[i+9]-d<604800000)
}

// Fill-in-the-blank cards from plain text.
export function cards(text){
  return text.split(/(?<=[.!?])\s+|\n/).flatMap(line=>{
    const words=line.match(/[A-Za-z]{5,}/g)?.filter(w=>!/^which$|^these$|^their$|^there$|^about$/i.test(w))
    if(!words || line.length<25 || line.length>250)return []
    const answer=words.sort((a,b)=>b.length-a.length)[0]
    return [[line.replaceAll(answer,'_____'),answer]]
  }).slice(0,8)
}

const notATest=/review|study guide|test day/i

const groupPoints=g=>g.assignments.reduce((s,a)=>s+(a.omit_from_final_grade?0:a.points_possible||0),0)

// The category that counts most: highest group_weight when the course
// weights groups, otherwise the group with the most points.
export function heaviestGroup(groups,weighted){
  const size=weighted?g=>g.group_weight||0:groupPoints
  let best=null
  for(const g of groups) if(size(g)>0 && (!best || size(g)>size(best))) best=g
  return best
}

// Upcoming, ungraded assignments in the heaviest category, soonest first.
// Skips review sheets, study guides and "test day" placeholders.
export function upcomingTests(groups,weighted,now=Date.now()){
  const g=heaviestGroup(groups,weighted)
  if(!g) return []
  return g.assignments
    .filter(a=>Date.parse(a.due_at)>now && a.submission?.score==null && !a.submission?.excused && !notATest.test(a.name))
    .sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at))
}

// Share of the final grade one assignment carries, in percent.
export function share(groups,weighted,a){
  if(a.omit_from_final_grade || !a.points_possible) return 0
  const g=groups.find(g=>g.assignments.includes(a))
  if(!g) return 0
  if(!weighted){
    const all=groups.reduce((s,g)=>s+groupPoints(g),0)
    return all?+(100*a.points_possible/all).toFixed(1):0
  }
  const total=groups.reduce((s,g)=>s+(groupPoints(g)?g.group_weight||0:0),0)
  const pts=groupPoints(g)
  return total&&pts?+(100*(g.group_weight/total)*(a.points_possible/pts)).toFixed(1):0
}

// Summary for one course: current grade, next test and 70/85/95 forecast.
export function analyze(c,groups,now=Date.now()){
  const weighted=!!c.apply_assignment_group_weights
  const all=groups.flatMap(g=>g.assignments)
  const due=all.filter(a=>Date.parse(a.due_at)>now && a.submission?.score==null && !a.submission?.excused)
    .sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at))
  const heavy=heaviestGroup(groups,weighted)
  const tests=upcomingTests(groups,weighted,now)
  const next=tests[0]
  const calc=(a,p)=>grade(groups,weighted,a,p)
  return {name:c.name,current:calc(),category:heavy?.name,test:heavy?grade([heavy],false):null,
    due:due.map(a=>a.due_at),next:next?.name,date:next?.due_at,share:next?share(groups,weighted,next):0,
    tests:tests.map(a=>({id:a.id,name:a.name,due_at:a.due_at,share:share(groups,weighted,a)})),
    weights:weighted?groups.map(g=>g.name+' '+g.group_weight+'%').join(' / '):'Total points',
    forecast:next?.points_possible && !next.omit_from_final_grade?[70,85,95].map(p=>calc(next,p)):[],
    scores:all.filter(a=>a.submission?.score!=null).map(a=>[a.id,a.submission.score,a.name])}
}

// Entry point for a stored snapshot (chrome.storage.local "snapshot",
// see extension/schema/course-snapshot.json). Returns one analyze() result
// per course plus the start of the busiest week, if any.
export function analyzeSnapshot(store,now=Date.now()){
  const courses=(store?.courses||[]).map(c=>analyze(c,c.assignment_groups||[],now))
  return {courses,crunch:crunch(courses)}
}
