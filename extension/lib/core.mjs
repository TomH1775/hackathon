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
