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
