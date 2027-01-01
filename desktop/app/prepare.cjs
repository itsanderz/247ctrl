// Copy reviewed runtime files only. All app data belongs outside this folder.
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const root=path.resolve(__dirname,'../..'),dest=path.join(__dirname,'runtime')
const media=path.join(dest,'media')
const source=new Set(require('../../docs/source.json'))
function stage(revision){
 if(!/^[a-f0-9]{40}$/.test(revision))throw Error('Missing source revision')
 const files=require('../../docs/runtime.json')
 for(const file of files){
  if(!source.has(file)||!/^([\w.-]+\/)*[\w.-]+$/.test(file)||file.split('/').includes('..')||
    !fs.lstatSync(path.join(root,file)).isFile())throw Error('Unreviewed runtime file '+file)
 }
 if(fs.existsSync(dest)&&(!fs.lstatSync(dest).isDirectory()||fs.existsSync(path.join(dest,'data'))))throw Error('Unexpected runtime folder. Check for a library before packaging.')
 fs.rmSync(dest,{recursive:true,force:true})
 for(const file of files){
  const target=path.join(dest,file)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.copyFileSync(path.join(root,file),target)
 }
 fs.writeFileSync(path.join(dest,'docs/revision.txt'),revision)
}
// Never run a supplied media helper or pass it to signing until both files match the reviewed build.
function stageUnixMedia(dir,hashes,output){
 for(const f of ['ffmpeg','ffprobe','LICENSE']){
  const file=path.join(dir,f)
  if(!fs.lstatSync(file).isFile())throw Error('Media assets must be regular files.')
  const bytes=fs.readFileSync(file)
  if(!bytes.length||createHash('sha256').update(bytes).digest('hex')!==hashes[f])throw Error('Media checksum mismatch for '+f)
  fs.writeFileSync(path.join(output,f),bytes,{mode:f==='LICENSE'?0o644:0o755,flag:'wx'})
 }
}
function bundleMedia(){
 fs.mkdirSync(media,{recursive:true})
 const name='ffmpeg-9.1-essentials_build'
 if(process.platform==='win32'){
  if(process.arch!=='x64')throw Error('Windows preview requires an x64 build host')
  const zip=process.env.DESKTOP_MEDIA_ARCHIVE||path.join(dest,'ffmpeg.zip')
  if(!process.env.DESKTOP_MEDIA_ARCHIVE)execFileSync('curl.exe',['-fsSL','--proto','=https','--retry','2','--max-time','600',
   'https://github.com/GyanD/codexffmpeg/releases/download/9.1/'+name+'.zip','-o',zip])
  if(createHash('sha256').update(fs.readFileSync(zip)).digest('hex')!=='b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd')throw Error('FFmpeg archive checksum mismatch')
  execFileSync('tar.exe',['-xf',zip,'-C',media,'--strip-components=2',name+'/bin/ffmpeg.exe',name+'/bin/ffprobe.exe'])
  execFileSync('tar.exe',['-xf',zip,'-C',media,'--strip-components=1',name+'/LICENSE',name+'/README.txt'])
  if(!process.env.DESKTOP_MEDIA_ARCHIVE)fs.unlinkSync(zip)
 }else{
  const dir=process.env.DESKTOP_MEDIA_DIR,checks=process.env.DESKTOP_MEDIA_CHECKSUMS
  if(!dir||!checks)throw Error('Provide DESKTOP_MEDIA_DIR and the trusted DESKTOP_MEDIA_CHECKSUMS file for this platform')
  stageUnixMedia(dir,JSON.parse(fs.readFileSync(checks,'utf8')),media)
 }
 for(const f of ['ffmpeg','ffprobe'])execFileSync(path.join(media,f+(process.platform==='win32'?'.exe':'')),['-version'],{timeout:15000,windowsHide:true})
 const encoders=execFileSync(path.join(media,process.platform==='win32'?'ffmpeg.exe':'ffmpeg'),['-hide_banner','-encoders'],{encoding:'utf8',timeout:15000,windowsHide:true})
 if(!/\blibx264\b/.test(encoders)||!/\baac\b/.test(encoders))throw Error('Use a media build with libx264 and AAC encoding.')
}
function prepare(){
 if(require('./package.json').version!==require('../../package.json').version)throw Error('Match the desktop and server versions before packaging')
 const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()
 stage(revision)
 bundleMedia()
}
if(require.main===module){
 if(fs.existsSync(path.join(__dirname,'signed-channel.json')))throw Error('Unexpected updater marker. Check for an interrupted signing run.')
 prepare()
}
module.exports={prepare,stage,stageUnixMedia}
