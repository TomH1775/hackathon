import test from 'node:test'
import assert from 'node:assert/strict'
import {grade,cards,crunch} from './core.mjs'
test('weighted and points forecasts',()=>{
 const next={points_possible:100}
 const groups=[80,100].map((score,i)=>({group_weight:i?25:75,assignments:[{points_possible:100,submission:{score}}]}))
 groups[0].assignments.push(next)
 assert.equal(grade(groups,true),85)
 assert.equal(grade(groups,true,next,100),92.5)
 assert.equal(grade(groups,false),90)
})
test('busy week threshold',()=>{
 assert.equal(crunch([{due:Array(9).fill('2030-01-01')}]),undefined)
 assert.equal(crunch([{due:Array(10).fill('2030-01-01')}]),Date.parse('2030-01-01'))
})
test('recall',()=>assert.equal(cards('Mitochondria provide energy for cells.')[0][1],'Mitochondria'))

import {heaviestGroup,upcomingTests,share,analyze} from './core.mjs'
const now=Date.parse('2030-01-01')
const soon=d=>`2030-01-${String(d).padStart(2,'0')}T12:00:00Z`
const course=()=>[
 {name:'Classwork',group_weight:30,assignments:[
  {id:1,name:'Worksheet 1',points_possible:10,submission:{score:9}},
  {id:2,name:'Quiz 1',points_possible:10,due_at:soon(2)}]},
 {name:'Assessments',group_weight:70,assignments:[
  {id:3,name:'Unit 0 Test',points_possible:100,submission:{score:80}},
  {id:4,name:'CW Unit 1 Test Review',points_possible:0,due_at:soon(3)},
  {id:5,name:'Unit 1 Study Guide',points_possible:5,due_at:soon(4)},
  {id:6,name:'Test Day',points_possible:0,due_at:soon(5)},
  {id:7,name:'Unit 1 Exam',points_possible:100,due_at:soon(6)}]}]
test('heaviest category wins, not one named "Tests"',()=>{
 assert.equal(heaviestGroup(course(),true).name,'Assessments')
 const g=course();g[0].name='Tests'
 assert.equal(heaviestGroup(g,true).name,'Assessments')
})
test('unweighted course uses the category with the most points',()=>{
 const g=course();g[0].assignments.push({name:'Project',points_possible:500})
 assert.equal(heaviestGroup(g,false).name,'Classwork')
})
test('skips review, study guide and test day',()=>{
 assert.deepEqual(upcomingTests(course(),true,now).map(a=>a.name),['Unit 1 Exam'])
})
test('finds a test whose name has no exam keyword',()=>{
 const g=course();g[1].assignments[4].name='Chapter 4 Assessment'
 assert.equal(upcomingTests(g,true,now)[0].name,'Chapter 4 Assessment')
})
test('share of grade',()=>{
 const g=course(),exam=g[1].assignments[4]
 assert.equal(share(g,true,exam),+(70*100/205).toFixed(1))
 assert.equal(share(g,false,exam),+(100*100/225).toFixed(1))
})
test('analyze forecasts the next real test',()=>{
 const r=analyze({name:'Chem',apply_assignment_group_weights:true},course(),now)
 assert.equal(r.next,'Unit 1 Exam')
 assert.equal(r.category,'Assessments')
 assert.equal(r.forecast.length,3)
 assert.ok(r.forecast[0]<r.forecast[1] && r.forecast[1]<r.forecast[2])
 assert.deepEqual(r.forecast,[79.5,84.8,88.3])
})
test('no weighted groups returns no tests',()=>{
 assert.deepEqual(upcomingTests([],true,now),[])
 assert.equal(analyze({name:'X'},[],now).next,undefined)
})

import {analyzeSnapshot} from './core.mjs'
test('reads a CourseSnapshot store with string ids and nulls',()=>{
 const store={schema_version:1,origin:'https://x.instructure.com',fetched_at:'2030-01-01T00:00:00Z',courses:[{
  id:'101',name:'Chem',origin:'https://x.instructure.com',fetched_at:'2030-01-01T00:00:00Z',
  apply_assignment_group_weights:true,modules:[],files:[],assignment_groups:[
   {id:'1',name:'Homework',group_weight:null,assignments:[{id:'11',name:'HW 1',due_at:null,points_possible:null,submission:null}]},
   {id:'2',name:'Assessments',group_weight:60,assignments:[
    {id:'21',name:'Unit 1 Test',due_at:soon(9),points_possible:50,submission:{score:null,excused:null}}]}]}]}
 const r=analyzeSnapshot(store,now)
 assert.equal(r.courses[0].next,'Unit 1 Test')
 assert.equal(r.courses[0].tests[0].id,'21')
 assert.equal(r.courses[0].share,100)
 assert.deepEqual(r.courses[0].forecast,[70,85,95])
 assert.equal(r.crunch,undefined)
 assert.deepEqual(analyzeSnapshot(undefined,now),{courses:[],crunch:undefined})
})
