// Only this isolated capacity probe requests GC. The real-time runners
// measure unmodified server RSS, including the search worker.
import assert from 'node:assert/strict'
import {createAudience} from '../../src/audience.mjs'

function retained(){
 global.gc()
 global.gc()
 const {heapUsed,arrayBuffers}=process.memoryUsage()
 return heapUsed+arrayBuffers
}

const baseline=retained()
const state={videos:[{id:'a'},{id:'b'}],ratings:{}}
const limit=1_048_576
let fail=false,attempts=0
const audience=createAudience({
 getState:()=>state,
 async commitRating(id,record,apply){
  attempts++
  if(fail)throw Error('storage unavailable')
  apply()
 }
})
for(let n=0;n<limit-1;n+=32){
 await Promise.all(Array.from({length:Math.min(32,limit-1-n)},(_,i)=>audience.rate(5,'viewer'+(n+i))))
}
fail=true
for(let i=0;i<16;i++)await assert.rejects(audience.rate(1,'candidate'+i),/storage unavailable/)
assert.equal(state.ratings.a.count,limit-1)
fail=false
const results=await Promise.allSettled([audience.rate(1,'candidate0'),audience.rate(2,'candidate1'),audience.rate(4,'viewer0')])
assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','fulfilled'])
assert.match(results[1].reason.message,/limit/)
assert.deepEqual(state.ratings.a.dist,[1,0,0,1,limit-2])
fail=true
await assert.rejects(audience.rate(1,'viewer0'),/storage unavailable/)
assert.deepEqual(state.ratings.a.dist,[1,0,0,1,limit-2])
fail=false
await audience.rate(1,'viewer0')
assert.deepEqual(state.ratings.a.dist,[2,0,0,0,limit-2])
assert.equal(state.ratings.a.count,limit)
assert.equal(attempts,limit+19)
// Votes remain independently usable when the ratings table is full.
audience.startPoll(['a','b'])
for(let n=0;n<262144;n++)audience.vote(2,'viewer'+n)
assert.throws(()=>audience.vote(1,'new'),/full/)
assert.equal(audience.vote(1,'viewer0').totalVotes,262144)
const full=retained()
audience.closePoll()
const closed=retained()
audience.startPoll(['a','b'])
assert.equal(audience.vote(1,'new').totalVotes,1)
await audience.rate(5,'viewer0')
assert.deepEqual(state.ratings.a.dist,[1,0,0,0,limit-1])
console.log(JSON.stringify({retainedMiB:(full-baseline)/2**20,releasedMiB:(full-closed)/2**20}))
