// AI-drafted, needs my review. These fixed checks supplement the model's original phrase list.
// A matching keyword alone does not establish that a point is correctly classified.
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {mask,found,checked} from '../src/logic/brief.ts'

const checklist = [
 ['modern','quickly','menu','order cakes'],
 ['one page','contact form','25,000'],
 ['gallery','photos'],
 ['booking','20/01/2027'],
 ['reviews','directions','map'],
 ['host','prices','monthly'],
 ['blog','12,000'],
 ['three pages','newsletter'],
 ['checkout','mobile','cart'],
 ['hosting','team','FAQ'],
 ['15 March','donation'],
 ['green','writer'],
 ['portfolio','video','contact'],
 ['one page','separate gallery'],
 ['chatbot','search','filters'],
 ['timings','registration','9,000'],
 ['shop','tracking','upkeep'],
 ['logo','map'],
 ['download','invoices','pay online'],
 ['pricing','live chat','1 May']
]
let matched=0,total=0,invalid=0,confirmed=0
for(const [index,items] of checklist.entries()){
 const sample=JSON.parse(await readFile('evaluation/results/v2/'+(index+1)+'.json','utf8'))
 const source=mask(sample.message)
 for(const point of sample.points.filter(p=>p.label==='confirmed')){
  confirmed++
  if(!found(source,point.quote)||checked(point,source).label!=='confirmed')invalid++
 }
 for(const item of items){
  total++
  assert(found(source,item),'Expected test fragment is missing in the original: '+(index+1))
  const hit=sample.points.some(p=>p.label!=='missing'&&found(source,p.quote)&&found(p.quote,item)&&found(p.text,item))
  if(hit)matched++
  else console.log('Case',index+1,'missed',item)
 }
}
console.log({messages:checklist.length,matched,total,confirmed,invalid,percent:(matched/total*100).toFixed(1)})
assert.equal(invalid,0)
assert(matched/total>=0.85)
