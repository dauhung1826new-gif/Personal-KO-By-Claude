import {createInterface} from 'node:readline/promises';
import {openArchive,addFile,catalog,audit,recover} from './archive.mjs';
import fs from 'node:fs/promises';
const rl=createInterface({input:process.stdin,output:process.stdout});
const ask=async q=>(await rl.question(q)).trim().replace(/^"(.*)"$/,'$1');
try{const root=await ask('Thu muc kho rieng (o NTFS, khong dung thu muc PKO): ');if(!root)throw Error('No archive selected');const a=await openArchive(root);for(;;){const op=await ask('\n1 Them tep | 2 Kiem tra | 3 Xuat danh muc | 4 Khoi phuc | 0 Thoat: ');if(op==='0'||!op)break;try{if(op==='1'){const f=await ask('Duong dan tep goc (co the keo tha vao day): ');if(f)console.log(await addFile(a,f));}else if(op==='2')console.log(await audit(a));else if(op==='3'){const f=await ask('Duong dan JSON moi: ');if(f)await fs.writeFile(f,JSON.stringify(await catalog(a),null,2),{flag:'wx'});}else if(op==='4'){const h=await ask('SHA256: '),f=await ask('Duong dan tep dich moi: ');if(h&&f)await recover(a,h,f);}}catch(e){console.error(e.message);}}}finally{rl.close();}
