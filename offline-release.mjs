import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
// Only files in the server's exact static allowlist, never runtime data.
export function makeRelease(base,allowed,engineReady,template){
 const entries=[...allowed].filter(n=>engineReady||!n.startsWith('ocr-models/')).sort().map(name=>{if(!/^[A-Za-z0-9_.\-/]+$/.test(name)||name.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Invalid offline asset');const b=fs.readFileSync(path.join(base,name));return {path:'/'+name,sha256:sha(b),bytes:b.length};});
 const bytes=entries.reduce((n,e)=>n+e.bytes,0);
 if(bytes>370*1048576)throw Error('Offline bundle exceeds limit');
 const id=sha(JSON.stringify({entries,engineReady,worker:sha(template)}));
 const info={format:'PKO-OFFLINE-1',release:id,engineReady,bytes,count:entries.length,worker:'/pko-offline-sw.'+id+'.js',cache:'pko-offline-v1-'+id};
 return {info,script:template.replace('/*__RELEASE__*/null',JSON.stringify({...info,entries}))};
}
