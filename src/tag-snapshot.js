import { downloadTagExport } from './update.js';
import workerText from './tag-snapshot.workertext';

export const snapshotState = {date:'', message:'等待检查', busy:false};
let database, task;
const changed = () => window.dispatchEvent(new Event('tag-snapshot-progress'));
function request(req) {
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
function connect() {
  if (!database) {
    const req=indexedDB.open('e6-tag-snapshots',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('data');
    database=request(req).catch(error=>{database=null;throw error;});
  }
  return database;
}
const checkedKey='e621-tag-snapshot-checked-v1';
const today=()=>new Date().toLocaleDateString('en-CA');
async function synchronize(force,files) {
  const db=await connect();
  const store = db.transaction('data').objectStore('data');
  const [active, installed] = await Promise.all([request(store.get('active')),request(store.get('signature'))]);
  snapshotState.date = active || '';
  if(!files && !navigator.onLine) {snapshotState.message='离线，联网后检查';return;}
  if(!files && !force && snapshotState.date && localStorage.getItem(checkedKey)===today()) {
    snapshotState.message='今日已检查';return;
  }
  snapshotState.message=files?'正在读取本机文件':'正在检查 e621 快照';
  snapshotState.busy=true;
  changed();
  const url=URL.createObjectURL(new Blob([workerText],{type:'text/javascript'}));
  let worker;
  try {
    worker=new Worker(url);
    await new Promise((resolve,reject)=>{
      worker.onerror=()=>reject(Error('标签更新线程中断'));
      worker.onmessage=({data})=>{
        if (data.download) {
          const {table,index,...file} = data.download;
          let lastProgress = 0;
          const progress = (received, blocks) => {
            if (received && received !== file.size && !blocks && Date.now() - lastProgress < 150) return;
            lastProgress = Date.now();
            snapshotState.progress = {table,index,received,total:file.size,blocks};
            snapshotState.message = '正在下载 · '+table;
            changed();
          };
          downloadTagExport(file, progress).then(bytes=>{
            worker.postMessage({fileResult:true,bytes},[bytes]);
          },error=>{
            const detail = error instanceof TypeError ? '浏览器无法读取文件，可使用下方下载入口' : error.message;
            worker.postMessage({fileResult:true,error:table+' · '+detail});
          }).catch(reject);
          return;
        }
        if(data.error) return reject(Error(data.error));
        if(data.done) {
          snapshotState.date=data.date;
          if(!files) localStorage.setItem(checkedKey,today());
          snapshotState.message='已就绪';
          resolve();
        } else {
          snapshotState.progress=data;
          snapshotState.message=data.saving?'正在保存本机索引':(files?'正在导入':data.indexing?'正在建立索引':'正在下载')+' · '+data.table;
          changed();
        }
      };
      worker.postMessage({active:snapshotState.date,installed,files});
    });
  } finally { worker?.terminate();URL.revokeObjectURL(url); }
}
export function syncTags(force=false,files) {
  if(task) return task;
  const run=()=>synchronize(force,files);
  task=Promise.resolve().then(()=>navigator.locks?navigator.locks.request('e621-tag-sync',run):run())
    .catch(error=>{
      snapshotState.message='更新失败 · '+error.message;
    })
    .finally(()=>{task=null;snapshotState.busy=false;snapshotState.progress=null;changed();});
  return task;
}

export async function snapshotFacts(tags) {
  const db=await connect();
  const store=db.transaction('data').objectStore('data');
  if(!await request(store.get('active'))) return null;
  const buckets=new Map();
  function lookup(table,name) {
    let hash=0;
    for(let i=0;i<name.length;i++) hash=(hash*31+name.charCodeAt(i))|0;
    const bucket=hash&255, key=table*256+bucket;
    if(!buckets.has(key)) buckets.set(key,request(store.get([table,bucket])));
    return buckets.get(key).then(map=>map?.get(name));
  }
  return Promise.all(tags.map(async tag=>{
    let name=tag;
    const seen=new Set();
    while(!seen.has(name)) {
      seen.add(name);
      const next=await lookup(0,name);
      if(!next) break;
      name=next;
    }
    const [parents,wiki]=await Promise.all([lookup(1,name),lookup(2,name)]);
    return {name,parents:[...new Set(parents)].sort(),seconds:wiki?.[0]||0,definition:wiki?.[1]||''};
  }));
}
