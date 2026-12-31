import fs from 'node:fs'
import path from 'node:path'

// Exercise a real reparse point even without the Windows file-symlink privilege.
// Keep the target directory separate from the directory containing the link.
export function linkFixture(target,link){
 try{
  fs.symlinkSync(target,link,'file')
  return link
 }catch(error){
  if(process.platform!=='win32'||error.code!=='EPERM')throw error
  fs.symlinkSync(path.dirname(target),link,'junction')
  return path.join(link,path.basename(target))
 }
}
