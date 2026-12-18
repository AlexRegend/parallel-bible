'use strict';
const Study=(()=>{
  const compressed=new Map(),pending=new Map(),decoded=new Map();
  const languages={ru:'Русский',en:'Английский',he:'Иврит',de:'Немецкий',grc:'Древнегреческий'};
  const traditions={c:'Христианская традиция',j:'Иудейская традиция'};
  const authors={c:[['lop','Лопухин','syn'],['chrys','Иоанн Златоуст','syn'],['catena','Золотая цепь','lat'],['henry','Мэтью Генри','kjv']],
    j:[['rashi','Раши','orig'],['rashbam','Рашбам','orig'],['ibnezra','Ибн Эзра','orig'],['ramban','Рамбан','orig'],['sifrei','Сифрей Дварим','orig']]};
  function pack(data){
    for(const [key,value] of Object.entries(data)) compressed.set(key,value);
  }
  async function load(key){
    if(decoded.has(key)) return decoded.get(key);
    const file=studyIndex.files[key];
    if(!file)return null;
    if(!compressed.has(key)){
      if(!pending.has(file)){
        const promise=new Promise((resolve,reject)=>{
          const tag=node('script');
          tag.onload=()=>{tag.remove();resolve();};
          tag.onerror=()=>{tag.remove();reject(Error('Не удалось загрузить текст.'));};
          tag.src=file;document.head.append(tag);
        }).finally(()=>pending.delete(file));
        pending.set(file,promise);
      }
      await pending.get(file);
    }
    const bytes=Uint8Array.from(atob(compressed.get(key)),x=>x.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=await new Response(stream).json();
    decoded.set(key,data);
    if(decoded.size>12) decoded.delete(decoded.keys().next().value);
    return data;
  }
  function switcher(options,current,choose){
    const group=node('div','study-tabs');
    for(const [value,text] of Object.entries(options)){
      const b=button(text,()=>choose(value),'chip');
      b.setAttribute('aria-pressed',String(value===current));group.append(b);
    }
    return group;
  }
  function sourceInfo([name,url,lang,license,extra]){
    const details=node('details','study-credit');
    details.append(node('summary','',languages[lang]+' · Об издании'));
    const a=node('a','',name);a.href=url;a.target='_blank';a.rel='noopener noreferrer';details.append(a);
    if(license.startsWith('CC-')){
      const link=node('a','',license);
      link.href='https://creativecommons.org/licenses/'+(license==='CC-BY-SA'?'by-sa':'by')+'/';
      link.target='_blank';link.rel='noopener noreferrer';details.append(' · ',link);
    } else details.append(' · '+license);
    if(extra)details.append(node('p','',extra));
    details.append(node('p','','Текст отформатирован для чтения в Bibel.'));
    return details;
  }
  function selectBox(items,value,aria,change){
    const s=node('select');s.setAttribute('aria-label',aria);
    items.forEach(([key,text])=>s.add(new Option(text,key)));
    s.value=value;s.onchange=()=>change(s.value);return s;
  }
  function errorBox(box,again){
    box.replaceChildren(node('p','','Не удалось открыть текст.'),button('Повторить',again,'quiet'));
  }
  function library(group='c'){
    const body=modal('Библиотека','study-dialog');
    body.append(switcher(traditions,group,library));
    const list=node('div','study-list');body.append(list);
    const cats=new Map();
    for(const [id,work] of Object.entries(studyIndex.works)){
      if(work.group!==group)continue;
      if(!cats.has(work.category)){
        const section=node('section');section.append(node('h3','',work.category));
        list.append(section);cats.set(work.category,section);
      }
      const item=button('',()=>openWork(id),'study-work');
      const langs=[...new Set(work.versions.map(([,s])=>languages[s[2]]))];
      item.append(node('span','',work.title),node('small','',langs.join(' · ')),icon('next'));
      cats.get(work.category).append(item);
    }
  }
  async function openWork(id,version=0,at=0){
    const work=studyIndex.works[id],[key,source]=work.versions[version];
    const body=modal(work.title,'study-dialog');
    const controls=node('div','study-controls');
    controls.append(button('Библиотека',()=>library(work.group),'quiet','prev'));
    controls.append(selectBox(work.versions.map(([,s],i)=>[i,languages[s[2]]+' · '+s[0]]),version,'Издание',v=>openWork(id,+v,at)));
    const box=node('section','study-content','Загрузка…');body.append(controls,box);
    try{
      const sections=await load(key);
      if(!box.isConnected||!sheet.open)return;
      function show(index){
        at=Math.min(Math.max(0,index),sections.length-1);
        const [heading,paras]=sections[at],nav=node('div','study-controls');
        const prev=title(button('',()=>show(at-1),'quiet','prev'),'Предыдущий раздел');
        const next=title(button('',()=>show(at+1),'quiet','next'),'Следующий раздел');
        prev.disabled=at===0;next.disabled=at===sections.length-1;
        nav.append(prev,selectBox(sections.map(([text],i)=>[i,text]),at,'Раздел',v=>show(+v)),next);
        const article=node('article','study-prose');article.lang=source[2];article.dir='auto';
        paras.forEach(p=>article.append(node('p','',p)));
        box.replaceChildren(nav,article,sourceInfo(source));body.scrollTop=0;
      }
      show(at);
    }catch{if(box.isConnected)errorBox(box,()=>openWork(id,version,at));}
  }
  const toggle=$('commentary');
  function updateToggle(){
    const on=!!prefs.commentary;
    toggle.setAttribute('aria-pressed',String(on));
    toggle.querySelector('use').setAttribute('href',on?'#i-check':'#i-quote');
    toggle.title=on?'Выключить толкования к стихам':'Включить толкования к стихам';
    document.body.classList.toggle('has-commentary',on);
  }
  toggle.onclick=()=>{prefs.commentary=!prefs.commentary;write('prefs',prefs);updateToggle();};
  $('studyLibrary').onclick=()=>library();updateToggle();
  const state={tradition:'c',preferred:{c:'lop',j:'rashi'}};
  function refLabel(r){return r[0]+':'+r[1]+(r[0]!==r[2]?'–'+r[2]+':'+r[3]:r[1]!==r[3]?'–'+r[3]:'');}
  async function commentary(id,c,n,end,values){
    const book=page.book;
    const body=modal(books.get(book).name+' '+refLabel([c,n,c,end]),'study-dialog');
    const box=node('section','study-content','Загрузка…');body.append(box);
    const refs={};
    for(const [, ,edition] of [...authors.c,...authors.j]){
      if(refs[edition])continue;
      const col=editions.indexOf(edition);
      refs[edition]=(values[col]||[]).filter(item=>item[2]?.trim() && (id!==edition || (item[0]===c && item[1]===n)))
        .map(item=>[item[0],item[1],item[4]||item[1]]);
    }
    const chapters=[...new Set(Object.values(refs).flat().map(r=>r[0]))];
    try{
      const data=new Map(await Promise.all(chapters.map(async ch=>[ch,await load('v-'+book+'-'+ch)])));
      if(!box.isConnected||!sheet.open)return;
      function show(group){
        state.tradition=group;
        const found={};
        for(const [author,,edition] of authors[group]){
          const matching=new Map();
          for(const [ch,first,last] of refs[edition]){
            for(const r of data.get(ch)?.[author]||[]){
              if((ch>r[0]||last>=r[1])&&(ch<r[2]||first<=r[3]))matching.set(JSON.stringify(r),r);
            }
          }
          found[author]=[...matching.values()];
        }
        const preferred=state.preferred[group];
        const active=found[preferred]?.length?preferred:authors[group].find(([key])=>found[key].length)?.[0];
        const tabs=switcher({c:'Христианские',j:'Иудейские'},group,show),choices=node('div','study-tabs');
        for(const [key,text] of authors[group]){
          const b=button(text,()=>{state.preferred[group]=key;show(group);},'chip');
          b.disabled=!found[key].length;b.setAttribute('aria-pressed',String(key===active));
          if(b.disabled)b.title='Нет толкования к этому стиху';choices.append(b);
        }
        box.replaceChildren(tabs,choices);
        if(!active){box.append(node('p','study-empty','В выбранной традиции нет толкования к этому стиху.'));return;}
        const cr=studyIndex.sources[active+'-'+book]||studyIndex.sources[active];
        const article=node('article','study-prose');
        for(const r of found[active]){
          article.append(node('h3','',books.get(book).name+' '+refLabel(r)));
          const para=node('p','',r[4]);para.dir='auto';para.lang=cr[2];article.append(para);
        }
        box.append(article,sourceInfo(cr));body.scrollTop=0;
      }
      show(state.tradition);
    }catch{if(box.isConnected)errorBox(box,()=>commentary(id,c,n,end,values));}
  }
  return {pack,commentary};
})();
