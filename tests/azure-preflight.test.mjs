import test from 'node:test'
import assert from 'node:assert/strict'
import {settingsIssues,planIssue} from '../desktop/app/tools/azure-preflight.cjs'

const fixture={AZURE_SIGN_ENDPOINT:'https://eus.codesigning.azure.net/',
 AZURE_SIGN_ACCOUNT:'example',AZURE_SIGN_PROFILE:'example-profile',WINDOWS_PUBLISHER:'Example Publisher'}

test('Azure preflight reports all missing names and keeps provider values private',()=>{
 assert.deepEqual(settingsIssues(fixture),[])
 const empty=settingsIssues({})
 assert.equal(empty.length,4)
 for(const key of Object.keys(fixture)){
  assert.ok(empty.some(line=>line.includes(key)))
  assert.equal(settingsIssues({...fixture,[key]:'   '})[0],empty.find(line=>line.includes(key)))
 }
 const errors=settingsIssues({...fixture,WINDOWS_PUBLISHER:' private-name',CSC_LINK:'private-file'})
 assert.equal(errors.length,2)
 assert.match(errors.join(' '),/WINDOWS_PUBLISHER.*CSC_LINK/)
 assert.doesNotMatch(errors.join(' '),/private-/)
})

test('Azure preflight rejects nonregional URLs, credentials and extra URL components',()=>{
 for(const endpoint of ['http://eus.codesigning.azure.net','https://eus.codesigning.azure.net.example.org',
  'https://private-token@eus.codesigning.azure.net','https://eus.codesigning.azure.net/?token=private-token']){
  const errors=settingsIssues({...fixture,AZURE_SIGN_ENDPOINT:endpoint})
  assert.equal(errors.length,1)
  assert.match(errors[0],/AZURE_SIGN_ENDPOINT/)
  assert.doesNotMatch(errors[0],/private-token/)
 }
})

test('Builder inspection isolates credentials and never launches the signing command',()=>{
 const result=planIssue((exe,args,options)=>{
  assert.equal(exe,process.execPath)
  assert.match(args[0],/^--(experimental-)?permission$/)
  assert.deepEqual(args.slice(1),['--allow-fs-read='+options.cwd,'tools/azure-plan.cjs'])
  assert.deepEqual(Object.keys(options.env),['SystemRoot'])
  assert.equal(options.stdio,'ignore')
  return {status:0}
 })
 assert.equal(result,undefined)
 for(const status of [1,null]){
  const issue=planIssue(()=>({status,stderr:'private-configuration'}))
  assert.match(issue,/Could not verify/)
  assert.doesNotMatch(issue,/private-configuration/)
 }
})
