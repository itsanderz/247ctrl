function safeToStop(s){
 return s?.mode==='idle'&&Array.isArray(s.jobs)&&s.jobs.length===0&&!s.armed&&!s.importing&&!s.standby
}
function classify(s){
 if(s?.app!=='247')return 'conflict'
 return s.ready?'ready':'missing'
}
module.exports={safeToStop,classify}
