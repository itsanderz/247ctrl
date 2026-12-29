// Local operator tool. No network, no write access to the inbox.
import fs from 'node:fs'
import path from 'node:path'
const inbox=path.join(process.env.DATA_DIR||'data','feedback.jsonl')
const id=process.argv[2]
if(!fs.existsSync(inbox))console.log('No feedback yet.')
else for(const row of fs.readFileSync(inbox,'utf8').split('\n')){
 if(!row)continue
 const item=JSON.parse(row)
 if(id&&item.id!==id)continue
 const {at,kind,message}=item
 console.log(JSON.stringify(id?item:{at,id:item.id,kind,preview:message.slice(0,100)}).replace(/\p{Cf}|\p{Cc}/gu,''))
}
