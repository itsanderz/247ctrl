// Zero-dependency Closed-Caption / Transcript Sidecar Engine (.vtt & .srt).
// Converts SubRip (.srt) or WebVTT (.vtt) into sanitized WebVTT + structured cues
// for live synchronized captions on /watch, OBS overlays (/watch?overlay=1), and searchable transcripts.

const MAX_CAPTION_BYTES=2*1024*1024 // 2 MB

function parseTimestamp(raw){
 const m=/^(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(String(raw||'').trim())
 if(!m)return null
 const h=Number(m[1]||0),min=Number(m[2]),sec=Number(m[3]),ms=Number(m[4])
 return +(h*3600+min*60+sec+ms/1000).toFixed(3)
}

function formatVttTime(sec){
 const totalMs=Math.max(0,Math.round(Number(sec||0)*1000))
 const h=Math.floor(totalMs/3600000)
 const m=Math.floor((totalMs%3600000)/60000)
 const s=Math.floor((totalMs%60000)/1000)
 const ms=totalMs%1000
 return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(ms).padStart(3,'0')}`
}

function sanitizeLine(line){
 return String(line||'')
  .replace(/<[^>]*>/g,'')
  .replace(/\r/g,'')
  .trim()
}

export function parseCaptions(raw){
 const str=String(raw||'')
 if(!str.trim())throw Error('Caption file is empty.')
 if(Buffer.byteLength(str,'utf8')>MAX_CAPTION_BYTES)throw Error('Caption file must be under 2 MB.')
 const blocks=str.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').split(/\n{2,}/)
 const cues=[]
 for(const block of blocks){
  const lines=block.split('\n').map(l=>l.trim()).filter(Boolean)
  if(!lines.length)continue
  if(/^WEBVTT\b/i.test(lines[0])||/^NOTE\b/i.test(lines[0])||/^STYLE\b/i.test(lines[0]))continue
  let timeIdx=lines.findIndex(l=>l.includes('-->'))
  if(timeIdx<0)continue
  const parts=lines[timeIdx].split('-->')
  if(parts.length<2)continue
  const startSec=parseTimestamp(parts[0].trim())
  const endSec=parseTimestamp(parts[1].trim().split(/\s+/)[0])
  if(startSec===null||endSec===null||endSec<=startSec)continue
  const text=lines.slice(timeIdx+1).map(sanitizeLine).filter(Boolean).join(' ').slice(0,260)
  if(!text)continue
  cues.push({startSec,endSec,text})
  if(cues.length>=5000)break
 }
 if(!cues.length)throw Error('No valid .vtt or .srt caption cues found.')
 cues.sort((a,b)=>a.startSec-b.startSec)
 return cues
}

export function toWebVtt(cues=[]){
 const out=['WEBVTT','']
 for(const c of cues){
  out.push(`${formatVttTime(c.startSec)} --> ${formatVttTime(c.endSec)}`)
  out.push(sanitizeLine(c.text))
  out.push('')
 }
 return out.join('\n')
}

export function activeCaptionAt(cues=[],elapsedSec=0){
 const t=Number(elapsedSec||0)
 for(const c of cues){
  if(t>=c.startSec&&t<=c.endSec)return c
  if(c.startSec>t)break
 }
 return null
}
