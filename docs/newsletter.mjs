// Local, read-only summary. No email addresses, links, raw records or cross-tabs.
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {questions} from '../src/newsletter.mjs'
const db=new DatabaseSync(join(process.env.DATA_DIR||'data','newsletter.sqlite'),{readOnly:true})
const since=Date.now()-365*86400000
const {total}=db.prepare('SELECT count(*) total FROM subscribers WHERE confirmed>?').get(since)
console.log('Confirmed subscribers',total)
for(const [field,choices] of Object.entries(questions)){
 const rows=db.prepare('SELECT '+field+' choice,count(*) n FROM subscribers WHERE confirmed>? AND '+field+' IS NOT NULL GROUP BY '+field).all(since)
 const answered=rows.reduce((sum,r)=>sum+r.n,0)
 console.log(field,answered>=5?answered+' answers':'fewer than 5 answers')
 for(const {choice,n} of rows)if(n>=5&&choices.includes(choice))console.log('  ',choice,n)
}
db.close()
