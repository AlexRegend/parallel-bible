'use strict';

// Pages projects under the same account share an origin. Give this reader its own keys.
const storagePrefix='parallel-bible.web.v1.';
const NoteStore=(()=>{
  const supported=window.isSecureContext && typeof window.showDirectoryPicker==='function';
  const access={mode:'readwrite'};
  const local={id:'browser',dir:null};
  let target=local,withDrafts=[];

  // The directory handle lives in the browser. No filesystem paths are needed.
  async function preference(value) {
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open(storagePrefix+'folders',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('settings');
      req.onerror=req.onblocked=()=>reject(new Error('IndexedDB'));
      req.onsuccess=()=>resolve(req.result);
    });
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('settings',value?'readwrite':'readonly');
        const store=tx.objectStore('settings');
        const req=value?store.put(value,'target'):store.get('target');
        tx.oncomplete=()=>resolve(req.result);
        tx.onabort=()=>reject(tx.error);
      });
    } finally {db.close();}
  }
  const ready=(async()=>{
    if(!supported) return;
    try {
      const saved=await preference();
      if(saved?.dir?.kind==='directory') target={dir:saved.dir,id:saved.id};
      withDrafts=saved?.withDrafts || [];
    } catch { /* Directory selection still works for the current tab. */ }
  })();
  async function select(method) {
    const old=target;
    let dir;
    if(method==='choose') {
      dir=await window.showDirectoryPicker({id:'parallel-bible',mode:'readwrite'});
    } else if(method==='allow') {
      dir=old.dir;
      if(await dir.requestPermission(access)!=='granted') throw new DOMException('','NotAllowedError');
    }
    if(dir && await dir.queryPermission(access)!=='granted') throw new DOMException('','NotAllowedError');
    if(dir && old.dir && (dir===old.dir || await dir.isSameEntry(old.dir).catch(()=>false))) return true;
    // A folder name is not unique. Reattach drafts only to the same directory.
    let id;
    if(dir) for(const item of withDrafts) {
      if(await dir.isSameEntry(item.dir).catch(()=>false)) {id=item.id;break;}
    }
    const next=dir?{dir,id:id || crypto.randomUUID()}:local;
    if(old.dir) withDrafts.push(old);
    withDrafts=withDrafts.filter(item=>item.id!==next.id);
    try {
      const draftIds=new Set();
      for(let i=0;i<localStorage.length;i++) {
        const key=localStorage.key(i);
        if(key?.startsWith(storagePrefix+'chapter.')) draftIds.add(key.split('.').at(-1));
      }
      withDrafts=withDrafts.filter(item=>draftIds.has(item.id));
    } catch {}
    let persisted=true;
    try {await preference({...next,withDrafts});} catch {persisted=false;}
    target=next;
    return persisted;
  }
  async function revision(data) {
    const hash=await crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  }
  const missing={status:'ok',exists:false,text:'',revision:'missing'};
  async function readFile(dir,name) {
    try {
      const handle=await dir.getFileHandle(name);
      const data=await (await handle.getFile()).arrayBuffer();
      return {status:'ok',exists:true,text:new TextDecoder('utf-8',{fatal:true}).decode(data),
        revision:await revision(data)};
    } catch(e) {
      if(e.name==='NotFoundError') return missing;
      throw e;
    }
  }
  function readBrowser(key) {
    const data=localStorage.getItem(key);
    if(data===null) return missing;
    const note=JSON.parse(data);
    if(typeof note.text!=='string' || !note.revision) throw new Error('Invalid note');
    return {...note,status:'ok',exists:true};
  }
  async function writeFile(dir,name,fields) {
    const handle=await dir.getFileHandle(name,{create:fields.revision==='missing'});
    const stream=await handle.createWritable();
    try {
      // Check again after opening the writer. An external editor may have saved meanwhile.
      const before=await readFile(dir,name);
      if(fields.revision==='missing'?before.text!=='':before.revision!==fields.revision) {
        await stream.abort();
        return {...before,status:'conflict'};
      }
      await stream.write(fields.text);
      await stream.close();
    } catch(error) {
      try {await stream.abort();} catch {}
      throw error;
    }
    return {status:'ok',text:fields.text,exists:true,revision:await revision(new TextEncoder().encode(fields.text))};
  }
  async function request(doc,action,fields={}) {
    const {dir,id}=doc.destination;
    const key=storagePrefix+'saved.'+doc.book+'.'+doc.chapter;
    const name=doc.name+'.md';
    async function run() {
      if(dir && await dir.queryPermission(access)!=='granted')
        return {status:'error',permission:true,message:'Подтвердите доступ к папке «'+dir.name+'».'};
      const file=dir?await readFile(dir,name):readBrowser(key);
      if(action==='load') return file;
      if(file.revision!==fields.revision) return {...file,status:'conflict'};
      if(dir) return writeFile(dir,name,fields);
      const note={text:fields.text,revision:crypto.randomUUID()};
      localStorage.setItem(key,JSON.stringify(note));
      return {...note,status:'ok',exists:true};
    }
    try {
      const file=action==='save' && navigator.locks?await navigator.locks.request(key,run):await run();
      return {...file,vault:id};
    } catch(e) {
      if(dir && ['NotAllowedError','SecurityError'].includes(e.name))
        return {status:'error',permission:true,message:'Нужен доступ к папке с заметками.'};
      return {status:'error',message:dir?'Не удалось '+(action==='load'?'прочитать':'сохранить')+' файл. Проверьте папку.':
        'Хранилище браузера недоступно или заполнено. Скачайте копию в Markdown.'};
    }
  }
  return {ready,select,request,supported,get target(){return target;}};
})();
