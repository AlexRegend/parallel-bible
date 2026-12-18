'use strict';
const $ = id => document.getElementById(id);
const books = new Map(catalog.map(([id,name,chapters],i) => [id,{name,chapters,ot:i<39,index:i}]));
// Column indices belong to the data files. They are independent of presentation order.
const editions = ['de','ru','kjv','orig','sr','syn','lxx','lat','es','lu12'];
const groups = [['de','lu12','ru','syn','kjv'],['orig','lxx','lat','sr','es']];
const names = {de:'Lutherbibel 1545',lu12:'Lutherbibel 1912',ru:'Макарий',syn:'Синодальный',
  kjv:'King James',orig:'Оригинал',lxx:'Септуагинта',lat:'Латынь',sr:'Сербский',es:'Испанский'};
function label(id,book) {
  const ot=books.get(book).ot;
  return ({ru:ot?'Макарий · Викитека':'Синодальный · НЗ',syn:'Синодальный перевод',
    kjv:'King James Version',orig:ot?'Иврит · WLC':'Греческий · TCGNT',
    lxx:'Септуагинта · LXX',lat:'Vulgata Clementina',sr:ot?'Сербский · Даничић':'Сербский · Караџић',
    es:'Reina-Valera 1909'})[id] || names[id];
}
function language(id,book) {
  return ['de','ru','en',books.get(book).ot?'he':'grc','sr-Cyrl','ru','grc','la','es','de'][editions.indexOf(id)];
}
function displayText(str,id,book) {
  return language(id,book)==='he' ? str.replace(/[\u0591-\u05af\u05bd]/gu,'') : str;
}
function node(tag,cls='',text) {
  const n=document.createElement(tag);
  if(cls) n.className=cls;
  if(text!==undefined) n.textContent=text;
  return n;
}
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS(svg.namespaceURI,'use');
  svg.classList.add('icon');
  svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','#i-'+name);
  svg.append(use);
  return svg;
}
function button(text,fn,cls='',glyph='') {
  const b=node('button',cls,text);
  if(glyph) b.prepend(icon(glyph));
  b.onclick=fn;
  return b;
}
function title(n,txt) {n.title=txt;n.setAttribute('aria-label',txt);return n;}
function read(key,otherwise) {
  try {return JSON.parse(localStorage.getItem(storagePrefix+key)) ?? otherwise;}
  catch {return otherwise;}
}
function write(key,data) {
  try {localStorage.setItem(storagePrefix+key,JSON.stringify(data));}
  catch {notice('Не удалось сохранить изменения на этом устройстве.');}
}
let noticeTimer;
function notice(msg) {
  clearTimeout(noticeTimer);
  $('toast').textContent=msg;
  $('toast').hidden=false;
  noticeTimer=setTimeout(()=>$('toast').hidden=true,3000);
}
const cache=new Map(), loading=new Map();
function receiveBook(id,data) {
  cache.set(id,data);
  if(cache.size>8) cache.delete(cache.keys().next().value);
  loading.get(id)?.resolve(data);
}
function loadBook(id) {
  if(cache.has(id)) return Promise.resolve(cache.get(id));
  if(loading.has(id)) return loading.get(id).promise;
  if(!books.has(id)) return Promise.reject(new Error('Книга не найдена'));
  const script=node('script');
  const entry={};
  entry.promise=new Promise((resolve,reject)=>{
    entry.resolve=resolve;
    script.onload=script.onerror=()=>{
      loading.delete(id);
      script.remove();
      reject(new Error('Не удалось загрузить книгу «'+books.get(id).name+'»'));
    };
  });
  loading.set(id,entry);
  script.src=id+'.js';
  document.head.append(script);
  return entry.promise;
}

const prefs=read('prefs',{theme:'night',size:20,spacing:1.59,font:'classic'});
const marks=read('marks',{});
let last=read('last',null);
let draft=[],page,rows=[],renderId=0,scrollTimer,highlight=null;
const sheet=$('sheet'),scrollBox=$('reading');
const columnsOf = ids => [...new Set(ids.filter(id=>editions.includes(id)))];
const reference = (book,c,v) => References.short(book)+' '+c+(v?':'+v:'');
const keyOf = ({book,c,v}) => [book,c,v].join(':');
function state() {
  if(!location.hash && last && books.get(last.book)?.chapters.includes(last.c)) {
    return {book:last.book,c:last.c,v:0,selected:[]};
  }
  const p=new URLSearchParams(location.hash.slice(1));
  const book=books.has(p.get('book'))?p.get('book'):'GEN';
  const chapters=books.get(book).chapters;
  const selected=columnsOf([...p.keys()].filter(k=>p.get(k)==='1'));
  const active=selected.includes(p.get('view'))?p.get('view'):undefined;
  return {book,c:chapters.includes(+p.get('c'))?+p.get('c'):chapters[0],
    v:Number(p.get('v'))||0,selected,active};
}
function address(s) {
  const p=new URLSearchParams({book:s.book,c:s.c});
  if(s.v) p.set('v',s.v);
  for(const id of s.selected) p.set(id,'1');
  if(s.active && s.selected.indexOf(s.active)>0) p.set('view',s.active);
  return '#'+p;
}
function go(fields,{replace=false,keep=false,match=null}={}) {
  if(sheet.open) sheet.close();
  if(!fields.selected && !page.selected.length && fields.v) fields.selected=preferred();
  const s={...page,...fields};
  if(ChapterEditor.phone) s.active=match?.id || fields.id || s.active;
  if(address(s)!==location.hash) history[replace?'replaceState':'pushState'](null,'',address(s));
  highlight=match;
  render(keep);
}
function preferred() {return [...(page.selected.length?page.selected:draft.length?draft:last?.selected?.length?last.selected:['de','ru'])];}
function neighbor(delta) {
  const b=books.get(page.book), c=b.chapters[b.chapters.indexOf(page.c)+delta];
  if(c) return {book:page.book,c,v:0};
  const next=catalog[b.index+delta];
  if(next) return {book:next[0],c:next[2].at(delta>0?0:-1),v:0};
}
function move(delta) {const next=neighbor(delta);if(next) go(next);}
function chips(container,active,onChange) {
  container.replaceChildren();
  for(const group of groups) {
    const row=node('div','chip-row');
    for(const id of group) {
      const chip=button(names[id],()=>{
        const i=active.indexOf(id);
        if(i<0) active.push(id);else active.splice(i,1);
        update();
        onChange();
      },'chip');
      function update() {
        const on=active.includes(id);
        chip.setAttribute('aria-pressed',String(on));
        chip.replaceChildren(icon(on?'check':'add'),names[id]);
      }
      chip.dataset.id=id;
      chip.title=id==='lxx'&&!books.get(page.book).ot?'Только Ветхий Завет':label(id,page.book);
      update();
      row.append(chip);
    }
    container.append(row);
  }
}
function cover() {
  $('testament').textContent=books.get(page.book).ot?'Ветхий Завет':'Новый Завет';
  const update=()=>{
    $('start').disabled=!draft.length;
    $('start').hidden=!!last&&!draft.length;
    $('resume').hidden=!$('start').hidden;
  };
  chips($('choices'),draft,update);
  update();
  if(last) {
    $('resume').replaceChildren(icon('history'),'Продолжить · '+(last.ref||reference(last.book,last.c,last.v)));
    $('resume').title=last.selected.map(id=>names[id]).join(' · ');
  }
}
$('resume').onclick=()=>go(last);
$('start').onclick=()=>{if(draft.length) go({selected:draft});};
$('home').onclick=()=>{
  if(!page.selected.length) return;
  remember();
  draft=[];
  go({selected:[],v:0});
};
document.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>move(+b.dataset.move));
function render(keep=false) {
  const token=++renderId;
  clearTimeout(scrollTimer);
  const anchor=keep?getAnchor():null,left=keep?scrollBox.scrollLeft:0;
  page=state();
  const {book,c,selected}=page, title=books.get(book).name, home=!selected.length;
  document.body.classList.toggle('home',home);
  if(home) document.body.classList.remove('focus');
  $('cover').hidden=!home;
  $('reader').hidden=home;
  ChapterEditor.sync();
  for(const id of ['book','readBook']) $(id).firstElementChild.textContent=title;
  for(const id of ['chapter','readChapter']) $(id).firstElementChild.textContent='Глава '+c;
  document.title=title+' · '+c+' — Параллельная Библия';
  document.querySelectorAll('[data-move]').forEach(b=>{b.disabled=!neighbor(+b.dataset.move);});
  rows=[];
  if(home) { $('text').replaceChildren();cover();return; }
  $('versions').querySelector('b').textContent=selected.length;
  if(!cache.has(book)) $('text').replaceChildren(node('p','message','Загрузка главы…'));
  loadBook(book).then(data=>{
    if(token!==renderId) return;
    rows=data[c];
    renderChapter();
    scrollBox.scrollLeft=ChapterEditor.paged?0:left;
    if(anchor) restoreAnchor(anchor);
    else {
      scrollBox.scrollTop=0;
      if(page.v) reveal(page.v);
    }
    updateProgress();
    remember(true);
  }).catch(err=>{
    if(token!==renderId) return;
    console.error(err);
    const msg=node('div','message','Не удалось открыть главу.');
    msg.append(button('Попробовать ещё раз',()=>render()));
    $('text').replaceChildren(msg);
  });
}
function getAnchor() {
  const limit=scrollBox.getBoundingClientRect().top+($('labels')?.offsetHeight||0);
  for(const row of $('text').querySelectorAll('.verse')) {
    const rect=row.getBoundingClientRect();
    if(rect.bottom>limit+1) return {v:+row.dataset.v,offset:rect.top-limit};
  }
}
function restoreAnchor(anchor) {
  const row=$('v'+anchor.v);
  if(row) scrollBox.scrollTop+=row.getBoundingClientRect().top-scrollBox.getBoundingClientRect().top-$('labels').offsetHeight-anchor.offset;
}
function reveal(v) {
  const row=$('v'+v);
  if(!row) return;
  const before=row.previousElementSibling;
  const pad=before?.classList.contains('verse') && before.offsetHeight<=scrollBox.clientHeight*.31
    && row.offsetHeight+before.offsetHeight<=scrollBox.clientHeight-60 ? before.offsetHeight : 0;
  scrollBox.scrollTop+=row.getBoundingClientRect().top-scrollBox.getBoundingClientRect().top-$('labels').offsetHeight-pad;
  const cell=row.querySelector('.found');
  if(cell) {
    const rect=cell.getBoundingClientRect();
    if(rect.left<0||rect.right>innerWidth) scrollBox.scrollLeft+=rect.left-(innerWidth-rect.width)/2;
    const hit=cell.querySelector('mark');
    if(hit && hit.getBoundingClientRect().bottom>innerHeight-20) scrollBox.scrollTop+=hit.getBoundingClientRect().top-innerHeight/2;
  }
}
function firstText(values,ids=page.selected) {
  for(const id of ids) {
    const item=values[editions.indexOf(id)].find(a=>a[2].trim());
    if(item) return {id,chapter:item[0],verse:item[1],text:displayText(item[2],id,page.book)};
  }
}
function remember(initial=false) {
  if(!rows.length||!page.selected.length) return;
  const anchor=getAnchor();
  const selected=$('v'+page.v)?.getBoundingClientRect();
  const visible=selected && selected.top>=scrollBox.getBoundingClientRect().top+$('labels').offsetHeight-2 && selected.top<innerHeight-24;
  const v=((initial||visible) && page.v)||anchor?.v||page.v||rows[0][0];
  const row=rows.find(a=>a[0]===v);
  const preferredId=ChapterEditor.phone?ChapterEditor.columns()[0]:v===page.v && highlight?.id;
  const entry=row&&firstText(row[1],preferredId?[preferredId,...page.selected]:page.selected);
  if(!entry) return;
  last={...page,v,ref:reference(page.book,entry.chapter,entry.verse)};
  write('last',last);
}
function updateProgress() {
  const length=scrollBox.scrollHeight-scrollBox.clientHeight;
  $('progress').style.setProperty('--progress',(length>0?100*scrollBox.scrollTop/length:0)+'%');
}
scrollBox.addEventListener('scroll',()=>{
  updateProgress();
  clearTimeout(scrollTimer);
  scrollTimer=setTimeout(()=>remember(),200);
});
function heading(id,empty) {
  const name=label(id,page.book);
  const head=node('div','column'+(empty?' empty-column':''));
  head.draggable=true;
  head.title=empty?'В этой главе нет текста издания':name+' · Перетащите, чтобы переместить колонку';
  head.append(icon('drag'),node('span','',name));
  head.append(title(button('',()=>changeColumns(page.selected.filter(key=>key!==id)),'','close'),'Скрыть '+names[id]));
  const type='application/x-bible-column';
  head.ondragstart=e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData(type,id);};
  head.ondragover=e=>{if(e.dataTransfer.types.includes(type)){e.preventDefault();head.classList.add('drop');}};
  head.ondragleave=()=>head.classList.remove('drop');
  head.ondrop=e=>{
    e.preventDefault();head.classList.remove('drop');
    const next=page.selected.slice(),from=next.indexOf(e.dataTransfer.getData(type)),to=next.indexOf(id);
    if(from>=0 && from!==to) {next.splice(to,0,next.splice(from,1)[0]);changeColumns(next);}
  };
  return head;
}
function changeColumns(selected) {
  if(!selected.length) draft=[];
  go({selected,v:selected.length?page.v:0},{keep:true});
}
function markHits(p,str,query) {
  let cursor=0;
  for(const [start,end] of BibleSearch.ranges(str,query)) {
    p.append(str.slice(cursor,start),node('mark','',str.slice(start,end)));
    cursor=end;
  }
  p.append(str.slice(cursor));
}
function makeCell(id,v,values) {
  const cell=node('div','cell');
  cell.dataset.edition=id;
  cell.lang=language(id,page.book);
  if(cell.lang==='he') cell.dir='rtl';
  for(const [c,n,raw,review,end=n] of values[editions.indexOf(id)]) {
    if(!raw.trim()) continue;
    const p=node('p'),a=node('a','ref',c+':'+n);
    a.dir='ltr';a.href=address({...page,v});
    a.title='Закладка, заметка и копирование';
    a.onclick=e=>{
      if(e.metaKey||e.ctrlKey) return;
      e.preventDefault();e.stopPropagation();
      if(prefs.commentary) Study.commentary(id,c,n,end,values);else openVerse(v,id,c,n,end);
    };
    p.append(a);
    const str=displayText(raw,id,page.book);
    if(highlight?.id===id && v===page.v && c===highlight.chapter && n===highlight.verse) {
      cell.classList.add('found');
      if(highlight.query) markHits(p,str,highlight.query);else p.append(str);
    } else p.append(str);
    if(review) {
      const tag=node('sup','review',' ◇');
      tag.title='Граница стиха требует сверки';
      p.append(tag);
    }
    p.onclick=e=>{
      if(!prefs.commentary||e.target.closest('a')||!getSelection().isCollapsed)return;
      e.stopPropagation();Study.commentary(id,c,n,end,values);
    };
    cell.append(p);
  }
  return cell;
}
function renderChapter() {
  const columns=ChapterEditor.columns();
  const text=$('text'),count=columns.length,content=document.createDocumentFragment();
  text.style.setProperty('--count',count);
  text.dataset.count=count;
  const labels=node('div','labels grid');
  labels.id='labels';
  const present=editions.filter((id,i)=>rows.some(([,a])=>a[i].some(item=>item[2].trim())));
  if(ChapterEditor.paged) ChapterEditor.pager(labels);
  else for(const id of columns) labels.append(heading(id,!present.includes(id)));
  content.append(labels);
  if(!columns.some(id=>present.includes(id))) {
    const msg=node('div','message',columns.length===1 && columns[0]==='lxx' && !books.get(page.book).ot
      ?'Септуагинта содержит только Ветхий Завет.':'В выбранных изданиях нет текста этой главы.');
    const choices=node('div','chips');
    for(const id of present) {
      const show=()=>ChapterEditor.paged?ChapterEditor.choose(id):changeColumns([...page.selected,id]);
      choices.append(button(names[id],show,'chip',page.selected.includes(id)?'next':'add'));
    }
    msg.append(choices);content.append(msg);
  } else for(const [v,values] of rows) {
    if(!firstText(values,columns)) continue;
    const row=node('div','verse grid'+(v===page.v?' selected':''));
    row.id='v'+v;row.dataset.v=v;
    for(const id of columns) row.append(makeCell(id,v,values));
    const flag=button('',e=>{
      e.stopPropagation();
      const item=firstText(values,columns);
      openVerse(v,item.id,item.chapter,item.verse);
    },'flag','bookmark');
    refreshFlag(flag,v);
    row.append(flag);
    row.onclick=()=>{if(getSelection().isCollapsed) selectRow(v===page.v?0:v);};
    content.append(row);
  }
  const end=node('div','end');
  for(const delta of [-1,1]) {
    const next=neighbor(delta);
    if(next) end.append(button((delta<0?'←  ':'')+reference(next.book,next.c)+(delta>0?'  →':''),()=>move(delta)));
    if(delta<0) end.append(node('span','star'));
  }
  content.append(end);
  text.replaceChildren(content);
}
function selectRow(v) {
  $('v'+page.v)?.classList.remove('selected');
  page.v=v;
  $('v'+v)?.classList.add('selected');
  history.replaceState(null,'',address(page));
  remember(true);
}
function refreshFlag(flag,v) {
  const mark=marks[keyOf({...page,v})];
  flag.classList.toggle('kept',!!mark);
  title(flag,mark?.note?'Заметка и закладка':mark?'Изменить закладку':'Закладка, заметка и копирование');
  flag.replaceChildren(icon(mark?.note?'note':'bookmark'));
}
window.addEventListener('popstate',()=>{if(sheet.open) sheet.close();highlight=null;render();});
ChapterEditor.init();
render();

// Let the browser decode each painting before it can be used as a CSS background.
async function openReader() {
  const launch=$('launch'),root=document.documentElement;
  const still=document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const controls=[$('bar'),$('cover'),$('reader')];
  const blockKeys=e=>e.stopPropagation();
  window.addEventListener('keydown',blockKeys,true);
  for(const el of controls) el.inert=true;
  let timeout;
  try {
    const paintings=Array.from($('artwork').children,async img=>{
      await img.decode();
      if(img.dataset.scene) root.style.setProperty('--'+img.dataset.scene,'url("'+img.src+'")');
    });
    // Reuse the reader's book cache, including any request from a direct verse link.
    const book=loadBook(page.book).then(()=>document.fonts.ready);
    const intro=!still && launch.querySelector('.compass').getAnimations()[0];
    const ready=Promise.allSettled([...paintings,book,intro?.finished]);
    // A stalled image should never lock the reader. Late images still appear fully decoded.
    await Promise.race([ready,new Promise(resolve=>{timeout=setTimeout(resolve,15000);})]);
    if(still || document.hidden) return;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));

    // Let the ornament settle into its place on the cover, if there is one.
    const mark=launch.querySelector('svg');
    const start=mark.getBoundingClientRect();
    const end=$('cover').querySelector('.star').getBoundingClientRect();
    const duration=end.width?440:280;
    if(end.width) {
      const dx=end.left+end.width/2-start.left-start.width/2;
      const dy=end.top+end.height/2-start.top-start.height/2;
      mark.animate([{transform:'none'},{transform:`translate(${dx}px,${dy}px) scale(${end.width/start.width})`}],
        {duration,easing:'cubic-bezier(.22,.7,.25,1)',fill:'both'});
    }
    launch.classList.add('arriving');
    await launch.animate([{opacity:1},{opacity:0}],{duration,easing:'ease-in'}).finished;
  } finally {
    clearTimeout(timeout);
    launch.remove();
    for(const el of controls) el.inert=false;
    window.removeEventListener('keydown',blockKeys,true);
  }
}
window.addEventListener('DOMContentLoaded',openReader,{once:true});

function modal(name,kind) {
  $('dialogTitle').textContent=name;
  $('body').replaceChildren();
  sheet.className='panel '+kind;
  if(!sheet.open) sheet.showModal();
  $('body').scrollTop=0;
  return $('body');
}
$('dismiss').onclick=()=>sheet.close();
sheet.addEventListener('click',e=>{
  if(e.target!==sheet) return;
  const box=sheet.getBoundingClientRect();
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom) sheet.close();
});
function field(placeholder,value='') {
  const input=node('input','field');
  input.placeholder=placeholder;input.value=value;
  input.setAttribute('aria-label',placeholder);
  input.spellcheck=false;input.autocomplete='off';
  return input;
}
function openBooks() {
  const body=modal('Книги Библии','library');
  const filter=field('Название или сокращение');
  const grid=node('div','book-grid');
  body.append(filter,grid);
  function fill() {
    const ids=References.matchBooks(filter.value);
    grid.replaceChildren();
    for(const ot of [true,false]) {
      const group=ids.filter(id=>books.get(id).ot===ot);
      if(!group.length) continue;
      grid.append(node('h3','eyebrow',ot?'Ветхий Завет':'Новый Завет'));
      for(const id of group) {
        const b=button(books.get(id).name,()=>openChapters(id,true),id===page.book?'chosen':'');
        grid.append(b);
      }
    }
    if(!ids.length) grid.append(node('p','muted','Такой книги нет'));
    body.scrollTop=0;
  }
  filter.oninput=fill;
  filter.onkeydown=e=>{if(e.key==='Enter')grid.querySelector('button')?.click();};
  fill();filter.focus();
}
function openChapters(id,fromBooks=false) {
  const book=books.get(id);
  const body=modal(book.name,'chapters');
  const line=node('div','between');
  line.append(button('Все книги',openBooks,'quiet','prev'),node('span','muted','Главы 1–'+book.chapters.at(-1)));
  const list=node('div','numbers');
  for(const c of book.chapters) {
    const chosen=id===page.book&&c===page.c;
    list.append(button(String(c),()=>go({book:id,c,v:0}),chosen?'chosen':''));
  }
  body.append(line,list);
  if(!fromBooks) list.querySelector('.chosen')?.scrollIntoView({block:'nearest'});
}
$('book').onclick=$('readBook').onclick=openBooks;
$('chapter').onclick=$('readChapter').onclick=()=>openChapters(page.book);

$('versions').onclick=()=>{
  const body=modal('Переводы','translations');
  const next=page.selected.slice();
  const list=node('div','chips');
  const foot=node('div','between');
  const apply=button('Применить',()=>changeColumns(next),'primary');
  const note=node('p','muted');
  function update() {
    apply.disabled=!next.length;
    const comments=[];
    if(!books.get(page.book).ot && next.includes('lxx')) comments.push('Септуагинта содержит только Ветхий Завет.');
    if(!books.get(page.book).ot && next.includes('ru')) comments.push('В колонке Макария для Нового Завета используется Синодальный перевод.');
    if(!next.length) comments.push('Выберите хотя бы один перевод.');
    if(ChapterEditor.phone && next.length>1) comments.push('Листайте переводы по одному. Смахните по тексту влево или вправо.');
    note.textContent=comments.join(' ') || (ChapterEditor.phone?'Выберите несколько переводов, чтобы листать их по очереди.':'Чтобы поменять колонки местами, перетащите заголовок одной на другую.');
  }
  chips(list,next,update);
  update();
  foot.append(button('Об изданиях',sources,'quiet','info'),apply);
  body.append(list,note,foot);
};
function sources() {
  const body=modal('Об изданиях','sources');
  const frame=node('iframe');
  frame.title='Сведения об изданиях';
  const url='sources.html?v=2&theme='+encodeURIComponent(prefs.theme);
  frame.src=url;
  const wrap=node('div','between');
  wrap.append(button('К описанию изданий',()=>{frame.src=url;},'quiet','prev'));
  body.append(frame,wrap);
  wrap.hidden=true;
  let loaded=false;
  frame.onload=()=>{wrap.hidden=!loaded;loaded=true;};
  wrap.onclick=()=>{loaded=false;};
}
$('info').onclick=sources;
function applyPrefs(save=false) {
  const style=document.documentElement.style;
  if(document.documentElement.dataset.theme!==prefs.theme) {
    document.documentElement.dataset.theme=prefs.theme;
    const day=prefs.theme==='paper';
    title($('themeToggle'),day?'Включить тёмную тему':'Включить светлую тему')
      .replaceChildren(icon(day?'moon':'sun'));
  }
  document.documentElement.classList.toggle('copy-numbers',!!prefs.copyNumbers);
  style.setProperty('--size',prefs.size+'px');
  style.setProperty('--lead',prefs.spacing);
  style.setProperty('--body',prefs.font==='sans'?'var(--ui)':prefs.font==='old'?'var(--serif)':'Georgia,"Times New Roman",serif');
  if(save) write('prefs',prefs);
  updateProgress();
}
applyPrefs();
$('themeToggle').onclick=()=>{
  prefs.theme=prefs.theme==='paper'?'night':'paper';
  applyPrefs(true);
};
function adjustSize(delta) {
  const anchor=getAnchor();
  prefs.size=delta?Math.max(15,Math.min(32,prefs.size+delta)):20;
  applyPrefs(true);
  if(anchor) restoreAnchor(anchor);
}
function settings() {
  const body=modal('Вид страницы','settings');
  function group(name,key,options) {
    const line=node('div','segments');
    for(const [value,label] of options) {
      const b=button(label,()=>{
        const anchor=getAnchor();
        prefs[key]=value;
        for(const item of line.children) item.setAttribute('aria-pressed',String(b===item));
        applyPrefs(true);
        if(anchor) restoreAnchor(anchor);
      });
      b.setAttribute('aria-pressed',String(prefs[key]===value));
      b.dataset.value=value;
      line.append(b);
    }
    body.append(node('h3','eyebrow',name),line);
  }
  group('Освещение','theme',[['night','Ночь'],['fire','Сумерки'],['paper','День']]);
  group('Шрифт','font',[['classic','Georgia'],['old','Книжный'],['sans','Системный']]);
  const range=node('div','between range');
  const size=node('output','',prefs.size);
  function step(n){adjustSize(n);size.textContent=prefs.size;stepState();}
  const minus=title(button('А−',()=>step(-1)),'Уменьшить шрифт');
  const plus=title(button('А+',()=>step(1)),'Увеличить шрифт');
  range.append(minus,size,plus);
  stepState();
  function stepState(){minus.disabled=prefs.size<=15;plus.disabled=prefs.size>=32;}
  body.append(node('h3','eyebrow','Размер текста'),range);
  group('Интервал','spacing',[[1.38,'Плотный'],[1.59,'Обычный'],[1.92,'Широкий']]);
  const option=node('label','copy-option'),toggle=node('input');
  toggle.type='checkbox';toggle.checked=!!prefs.copyNumbers;
  toggle.onchange=()=>{prefs.copyNumbers=toggle.checked;applyPrefs(true);};
  option.append(toggle,'Включать номера стихов в выделение');
  body.append(option);
  const sample=node('p','sample','И сказал Бог: да будет свет. И стал свет.');
  const footer=node('div','between');
  footer.append(button('Сбросить',()=>{
    Object.assign(prefs,{copyNumbers:false,theme:'night',size:20,spacing:1.59,font:'classic'});
    applyPrefs(true);
    settings();
  },'quiet'),button('Готово',()=>sheet.close(),'primary'));
  body.append(sample,button('Хранение заметок',ChapterEditor.storage,'quiet storage-link','folder'),footer);
}
$('appearance').onclick=settings;
function toggleFocus() {
  const anchor=getAnchor();
  document.body.classList.toggle('focus');
  if(anchor) restoreAnchor(anchor);
  updateProgress();
}
$('focus').onclick=$('exitFocus').onclick=toggleFocus;

async function copyText(text) {
  if(navigator.clipboard?.writeText) {
    try {await navigator.clipboard.writeText(text);return true;} catch {}
  }
  const t=node('textarea','copy-input');
  t.value=text;
  $('body').append(t);t.focus();t.select();
  const ok=document.execCommand('copy');t.remove();
  return ok;
}
function openVerse(v,id,c,n) {
  const point={...page,v},key=keyOf(point),existing=marks[key];
  const values=rows.find(a=>a[0]===v)[1];
  const first=firstText(values,id?[id]:page.selected);
  id=id||first.id;
  c=c||first.chapter;n=n||first.verse;
  const raw=values[editions.indexOf(id)].find(([a,b])=>a===c && b===n);
  const ref=reference(page.book,c,n);
  selectRow(v);
  const body=modal(ref,'annotation');
  const quote=node('blockquote','',displayText(raw[2],id,page.book));
  quote.lang=language(id,page.book);quote.dir=quote.lang==='he'?'rtl':'ltr';
  const actions=node('div','actions');
  function copy(all,b) {
    const items=[];
    for(const col of (all?page.selected:[id])) {
      for(const [ch,num,str] of values[editions.indexOf(col)]) {
        if(!str.trim()||(!all&&(ch!==c||num!==n))) continue;
        items.push(reference(page.book,ch,num)+' · '+label(col,page.book)+'\n'+displayText(str,col,page.book));
      }
    }
    copyText(items.join('\n\n')).then(ok=>{
      b.replaceChildren(icon(ok?'check':'copy'),ok?'Скопировано':'Не удалось скопировать');
    });
  }
  actions.append(button('Скопировать стих',e=>copy(false,e.currentTarget),'quiet','copy'));
  if(page.selected.length>1) actions.append(button('Все переводы',e=>copy(true,e.currentTarget),'quiet','columns'));
  const note=node('textarea','field');
  note.value=existing?.note||'';
  note.setAttribute('aria-label','Заметка к стиху');
  note.placeholder='Добавить заметку…';note.rows=3;note.maxLength=6000;
  const footer=node('div','between');
  function finish(msg) {
    write('marks',marks);
    refreshFlag($('v'+v).querySelector('.flag'),v);
    sheet.close();
    notice(msg);
  }
  const save=button(existing?'Сохранить':'В закладки',()=>{
    marks[key]={...point,ref,id,text:quote.textContent.slice(0,280),note:note.value.trim(),time:Date.now()};
    finish(existing?'Закладка обновлена':'Сохранено в закладках');
  },'primary','bookmark');
  if(existing) {
    const remove=button('Удалить',()=>{
      remove.replaceChildren('Точно удалить?');
      remove.onclick=()=>{delete marks[key];finish('Закладка удалена');};
    },'quiet');
    footer.append(remove);
  } else footer.append(node('span'));
  footer.append(save);
  note.onkeydown=e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)) save.click();};
  body.append(node('div','eyebrow',label(id,page.book)),quote,actions,note,footer);
}
function bookmarks() {
  const body=modal('Закладки и заметки','saved');
  const items=Object.values(marks).sort((a,b)=>b.time-a.time);
  if(!items.length) {
    const blank=node('div','message');
    blank.append(icon('bookmark'),node('h3','','Пока нет закладок'),node('p','','Нажмите на номер стиха, чтобы сохранить его или оставить заметку.'));
    body.append(blank);return;
  }
  const filter=field('Найти в закладках');
  const list=node('div','results');
  function fill(){
    list.replaceChildren();
    for(const item of items) {
      if(!BibleSearch.fold([item.ref,books.get(item.book).name,item.text,item.note].join(' ')).includes(BibleSearch.fold(filter.value))) continue;
      const b=button('',()=>go(item),'result');
      b.append(node('strong','',item.ref+' · '+label(item.id,item.book)));
      const snippet=node('span','excerpt',item.text);
      snippet.dir='auto';b.append(snippet);
      if(item.note) b.append(node('span','note',item.note));
      list.append(b);
    }
    if(!list.childElementCount) list.append(node('p','message','Ничего не найдено'));
  }
  body.append(filter,list);filter.oninput=fill;fill();filter.focus();
}
$('saved').onclick=bookmarks;
document.addEventListener('keydown',e=>{
  const mod=e.ctrlKey||e.metaKey;
  if(sheet.open||e.isComposing) return;
  if(mod&&['KeyF','KeyK'].includes(e.code)) {
    e.preventDefault();
    if(document.body.classList.contains('focus')) toggleFocus();
    $('query').focus();$('query').select();return;
  }
  if(e.target.closest('input, textarea, select, #finder')) return;
  if(e.key==='Escape') {
    if(document.body.classList.contains('focus')) toggleFocus();
    else if(page.v) selectRow(0);
  }
  if(mod) {
    if(['-','=','+','0'].includes(e.key)) {e.preventDefault();adjustSize(e.key==='0'?0:e.key==='-'?-1:1);}
    return;
  }
  if(e.altKey||e.shiftKey) return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight') {e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}
  if(e.code==='KeyF' && page.selected.length) toggleFocus();
  if(e.key==='/' && !document.body.classList.contains('focus')) {e.preventDefault();$('query').focus();}
  if(e.key==='Enter' && !page.selected.length && e.target===document.body) $($('start').hidden?'resume':'start').click();
});

// Rows share heights for alignment. Keep a drag and its clipboard text in the starting column.
(() => {
  const text=$('text');
  let active=null;
  function activate(cell) {
    const id=cell?.dataset.edition;
    if(!id) return;
    active=id;
    for(const other of text.querySelectorAll('.cell')) other.classList.toggle('outside-selection',other.dataset.edition!==id);
  }
  text.addEventListener('pointerdown',event=>activate(event.target.closest('.cell')),true);
  text.addEventListener('selectstart',event=>activate(event.target.parentElement?.closest('.cell')||event.target.closest?.('.cell')));
  document.addEventListener('copy',event=>{
    const selection=getSelection();
    if(!active || !selection.rangeCount || selection.isCollapsed) return;
    const range=selection.getRangeAt(0);
    if(!text.contains(selection.anchorNode)) return;
    const lines=[];
    for(const p of text.querySelectorAll('.cell[data-edition="'+active+'"] p')) {
      if(!range.intersectsNode(p)) continue;
      const part=document.createRange();
      part.selectNodeContents(p);
      if(part.compareBoundaryPoints(Range.START_TO_START,range)<0) part.setStart(range.startContainer,range.startOffset);
      if(part.compareBoundaryPoints(Range.END_TO_END,range)>0) part.setEnd(range.endContainer,range.endOffset);
      const fragment=part.cloneContents();
      fragment.querySelectorAll('.review').forEach(n=>n.remove());
      const ref=fragment.querySelector('.ref');
      if(ref) ref.replaceWith(prefs.copyNumbers ? ref.textContent+' ' : '');
      const str=fragment.textContent.trim();
      if(str) lines.push(str);
    }
    if(event.clipboardData) {
      event.preventDefault();
      event.clipboardData.setData('text/plain',lines.join('\n'));
    }
  });
})();
