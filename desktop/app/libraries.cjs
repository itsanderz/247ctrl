// The chosen data folder stays in place. Never copy a library, merge it or run its launcher.
const fs=require('node:fs')
const path=require('node:path')
const {randomUUID}=require('node:crypto')

function stat(file){
 try{return fs.lstatSync(file)}
 catch(e){if(e.code==='ENOENT')return null;throw e}
}
function inspect(dir){
 const folder=stat(dir)
 if(!folder)return null
 if(!folder.isDirectory()||folder.isSymbolicLink())throw Error('Choose the original library folder.')
 const state=path.join(dir,'state.json'),key=path.join(dir,'.vault.key')
 const meta=stat(state),vault=stat(key)
 if(!meta&&!vault)return null
 if(!vault?.isFile()||!vault.size)throw Error('Restore the full library, including its hidden key.')
 if(!meta){
  // The app creates the vault on first open, before the first playlist save.
  if(fs.readdirSync(dir).some(name=>/\.(mp4|mov|mkv)$/i.test(name)))throw Error('Restore the saved playlist before opening this library.')
  return {dir:fs.realpathSync(dir),count:0}
 }
 if(!meta.isFile()||!meta.size)throw Error('The saved playlist is unavailable.')
 let data
 try{data=JSON.parse(fs.readFileSync(state,'utf8'))}catch{throw Error('The saved playlist could not be read.')}
 if(!Array.isArray(data?.videos)||!Array.isArray(data.outputs))throw Error('Choose an existing 247ctrl library.')
 return {dir:fs.realpathSync(dir),count:data.videos.length+(Array.isArray(data.shelf)?data.shelf.length:0)}
}
function remember(file,dir){
 fs.mkdirSync(path.dirname(file),{recursive:true})
 const tmp=file+'.'+randomUUID()+'.tmp'
 try{
  fs.writeFileSync(tmp,JSON.stringify({dir}),{flag:'wx',mode:0o600,flush:true})
  fs.renameSync(tmp,file)
 }finally{fs.rmSync(tmp,{force:true})}
}

async function selectLibrary({library,userData,home,legacyRoots=[],dialog,parent,isSmoke=false,forcePick=false}){
 if(isSmoke)return library
 const choice=path.join(userData,'library-location.json')
 const ask=(method,options)=>parent?dialog[method](parent,options):dialog[method](options)
 async function pick(){
  const {canceled,filePaths}=await ask('showOpenDialog',{
   title:'Choose the previous 247ctrl folder or its data folder',
   buttonLabel:'Use this library',properties:['openDirectory']
  })
  if(canceled||!filePaths.length)return null
  let found
  try{
   const dir=filePaths[0]
   found=inspect(dir)||inspect(path.join(dir,'data'))
  }catch{}
  if(!found){
   await ask('showMessageBox',{type:'warning',message:'This library could not be opened.',
    detail:'Choose the original 247ctrl folder with its saved playlist and hidden library key. Nothing was changed.'})
   return null
  }
  remember(choice,found.dir)
  return found.dir
 }
 if(forcePick)return pick()
 if(stat(choice)){
  try{
   const {dir}=JSON.parse(fs.readFileSync(choice,'utf8'))
   if(path.isAbsolute(dir)&&inspect(dir))return dir
  }catch{}
  const {response}=await ask('showMessageBox',{type:'warning',message:'Your library is unavailable.',
   detail:'Reconnect its drive and reopen 247ctrl, or choose the original folder. Your videos and settings have not been moved.',
   buttons:['Find library','Cancel'],cancelId:1})
  return response===0?pick():null
 }
 const candidates=new Map()
 const roots=[...legacyRoots]
 if(home)for(const name of ['.247ctrl','247ctrl','247'])roots.push(path.join(home,name))
 const dirs=[library,...roots.map(root=>path.join(root,'data'))]
 for(const [i,dir] of dirs.entries()){
  let item
  try{
   if(i&&stat(path.dirname(dir))?.isSymbolicLink())continue
   item=inspect(dir)
  }catch{
   // A broken library must never be silently replaced by a new, empty station.
   const {response}=await ask('showMessageBox',{type:'warning',message:'We couldn’t read your previous library.',
    detail:'Check that the original drive is connected and the full data folder is available. Nothing was changed.',
    buttons:['Find library','Cancel'],cancelId:1})
   return response===0?pick():null
  }
  if(!item||candidates.has(item.dir))continue
  const label=i?'Previous setup ('+path.basename(path.dirname(dir))+')':'This computer'
  candidates.set(item.dir,{...item,label})
 }
 const items=[...candidates.values()]
 if(!items.length)return library
 let index=0
 if(items.length>1){
  const buttons=items.map(x=>x.label+' · '+x.count+(x.count===1?' recording':' recordings'))
  buttons.push('Cancel')
  const {response}=await ask('showMessageBox',{type:'question',message:'Which library should open?',
   detail:'We’ll remember this choice. Your other libraries stay where they are.',buttons,cancelId:items.length})
  if(!items[response])return null
  index=response
 }
 remember(choice,items[index].dir)
 return items[index].dir
}
module.exports={selectLibrary}
