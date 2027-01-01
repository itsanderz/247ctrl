import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {buildPseoPages,buildPseoLlmsSummary,COMPARISONS} from '../src/pseo.mjs'

const root='https://example.org'
const pages=new Map(buildPseoPages().map(p=>[p.path,p.render(root)]))
const comparison=slug=>pages.get('/compare/'+slug)

test('each comparison has direct dated sources, a route and matching structured data',()=>{
 const hub=pages.get('/compare'),summary=buildPseoLlmsSummary(root)
 assert.equal(new Set(COMPARISONS.map(c=>c.slug)).size,COMPARISONS.length)
 for(const c of COMPARISONS){
  const html=comparison(c.slug)
  assert.ok(hub.includes('href="/compare/'+c.slug+'"'))
  assert.ok(summary.includes(root+'/compare/'+c.slug+')'))
  const schema=JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1])
  const article=schema['@graph'].find(item=>item['@type']==='TechArticle')
  assert.ok(html.includes('<time datetime="'+article.dateModified+'">'))
  assert.ok(article.citation.length)
  for(const source of article.citation){
   assert.equal(new URL(source).protocol,'https:')
   assert.ok(html.includes('href="'+source+'"'))
  }
  assert.doesNotMatch(html,/vendor locked|0 drops|zero-drop|saves ~|0% gpu/i)
 }
})

test('plans keep similarly named providers, destination limits and active storage distinct',()=>{
 assert.match(comparison('alwayson'),/100 GB and two destinations/)
 assert.match(comparison('psikotic-alwayson'),/Basic \$50/)
 assert.match(comparison('restream'),/40 hours/)
 assert.match(comparison('streamloop'),/publish the playlist while live/i)
 assert.doesNotMatch(comparison('streamloop'),/\$38\.75|\$0\.25 per GB/)
 assert.match(comparison('streamloop'),/confirm the extra playlist storage at checkout/)
 assert.match(comparison('nonstopvod'),/€170/)
 assert.match(comparison('gyre'),/Concurrent programs/)
})

// Exercise the client script against the controls rendered by the server.
function calculator(){
 const html=pages.get('/tools/bandwidth-calculator'),controls={}
 for(const [,id,attrs] of html.matchAll(/id="(bw\w+)"([^>]*)>/g)){
  const value=attrs.match(/value="([^"]+)"/)?.[1]??''
  controls[id]={value,setAttribute(name,text){this[name]=text},addEventListener(name,fn){this[name]=fn}}
 }
 controls.bwAudio.value=html.match(/<option value="(\d+)" selected>/)[1]
 controls.bwCurrency.value=html.match(/id="bwCurrency"><option>(\w+)</)[1]
 const document={getElementById:id=>controls[id]}
 runInNewContext(readFileSync(new URL('../public/tools-pseo.js',import.meta.url),'utf8'),{document})
 return {set(id,value){controls[id].value=String(value);controls[id].input()},get:id=>controls[id].textContent}
}

test('storage counts the library once and outbound traffic counts each destination',()=>{
 const {set,get}=calculator()
 assert.equal(get('bwStorage'),'332.6 GB')
 assert.equal(get('bwTraffic'),'3.99 TB')
 assert.equal(get('bwMbps'),'12.32 Mbps')
 assert.equal(get('bwBudget'),'4.39 TB with 10% headroom')
 set('bwDest',5)
 assert.equal(get('bwStorage'),'332.6 GB')
 assert.equal(get('bwTraffic'),'9.98 TB')
 assert.equal(get('bwBudget'),'10.98 TB with 10% headroom')
 set('bwAudio',320)
 set('bwHours',600)
 assert.equal(get('bwStorage'),'1.71 TB')
 assert.equal(get('bwMbps'),'31.60 Mbps')
})

test('the calculator waits for quotes and handles overages, ties and higher self-hosting costs',()=>{
 const {set,get}=calculator()
 set('bwManaged',25)
 assert.match(get('bwSave'),/Enter the managed plan/)
 set('bwBase',0)
 assert.match(get('bwSave'),/\$300\.00 less/)
 set('bwBase','1.005')
 assert.match(get('bwSave'),/\$1\.01.*\$287\.88 less/)
 set('bwCurrency','EUR')
 set('bwBase',15)
 set('bwDisk',3)
 set('bwOther',2)
 set('bwPower',5)
 assert.match(get('bwSave'),/same per year/)
 set('bwIncluded',4)
 set('bwOverage',10)
 assert.match(get('bwSave'),/€28\.91.*€3\.91.*€46\.92 more/)
 set('bwDest',1)
 assert.match(get('bwSave'),/same per year/)
 for(const invalid of ['-10','1,00','NaN','1e2','Infinity']){
  set('bwBase',invalid)
  assert.match(get('bwSave'),/Use amounts/)
 }
 set('bwBase','')
 assert.match(get('bwSave'),/Enter the managed plan/)
})
