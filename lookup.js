'use strict';
(() => {
  const field=$('query'),panel=$('suggest'),list=$('matches'),edition=$('edition'),scope=$('scope');
  let job,timer,goal,submitted=false,index=-1,lastQuery='';
  let previous=null;
  const show=()=>{panel.hidden=false;};
  function cancel() {
    job?.abort();
    clearTimeout(timer);
  }
  function close() {
    cancel();panel.hidden=true;
    if($('finder').contains(document.activeElement)) document.activeElement.blur();
  }
  function clear() {
    field.value='';$('clear').hidden=true;
    $('searchForm').querySelector('kbd').hidden=false;
  }
  function setup() {
    const active=preferred();
    scope.replaceChildren(new Option('Вся Библия','all'),new Option(books.get(page.book).name,page.book));
    const ids=columnsOf([...active,...groups.flat()]);
    edition.replaceChildren(...ids.map(id=>new Option(names[id],id)));
    edition.value=ChapterEditor.phone && page.selected.length ? ChapterEditor.columns()[0] :
      active.find(id=>id==='ru'||id==='syn')||active[0];
    if(!page.selected.length && !draft.length && !last) edition.value='ru';
    if(previous && previous.book===page.book && field.value) {
      scope.value=previous.scope;
      edition.value=previous.edition;
    }
    show();
    update(false);
  }
  function openResult(result,query='') {
    const id=edition.value,selected=preferred();
    if(!selected.includes(id)) selected.push(id);
    const {book,c,v,chapter,verse}=result;
    previous={book,scope:scope.value,edition:id};
    close();
    clear();
    go({book,c,v,selected},{match:{id,chapter,verse,query}});
  }
  function message(str) {
    list.replaceChildren(node('p','search-msg',str));
  }
  function suggestExample(example) {
    const b=button(example,()=>{field.value=example;field.focus();update(true);},'example');
    return b;
  }
  function welcome() {
    const box=node('div','help');
    box.append(node('p','','Введите ссылку на стих или фразу из перевода.'));
    box.append(suggestExample('Быт 30:30'),suggestExample('Ин 3:16'),suggestExample('Пс 22:1'));
    list.replaceChildren(box);
  }
  function chooseGoal(action) {
    goal=action;
    if(submitted) {submitted=false;action();}
  }
  function referenceResult(ref,data,id) {
    // Resolve the printed number first, even if it belongs to a different aligned chapter.
    const col=editions.indexOf(id), {book,c,v}=ref;
    let place=null,maxC=0,maxV=0;
    for(const [chapter,rows] of Object.entries(data)) {
      for(const [row,cols] of rows) {
        for(const [ch,n,text] of cols[col]) {
          if(!text.trim()) continue;
          maxC=Math.max(ch,maxC);
          if(ch!==c) continue;
          maxV=Math.max(n,maxV);
          if((v===null||v===n)&&(!place||n<place.verse))
            place={book,c:Number(chapter),v:row,chapter:ch,verse:n,text};
        }
      }
    }
    const name=books.get(book).name;
    if(!place) {
      const reason=!maxC?'Книги нет в этом издании. Выберите другой перевод.':
        !maxV?'Глава не найдена. В этом издании доступны главы до '+maxC+'.':
        'Такого стиха нет. Последний номер в главе — '+maxV+'.';
      message(name+' · '+reason);
      return;
    }
    const b=button('',()=>openResult(place),'result jump');
    const heading=node('strong','',name+' '+c+(v===null?'':':'+v));
    heading.append(icon('return'));
    b.append(heading,excerpt(place,id,''));
    if(place.c!==c) b.append(node('span','muted','В параллельной разметке это глава '+place.c+'.'));
    list.replaceChildren(b);
    chooseGoal(()=>b.click());
  }
  function excerpt(item,id,query) {
    const p=node('span','excerpt');
    const text=displayText(item.text,id,item.book);
    p.lang=language(id,item.book);p.dir=p.lang==='he'?'rtl':'ltr';
    const start=query?Math.max((BibleSearch.ranges(text,query)[0]?.[0]||0)-50,0):0;
    const part=(start?'…':'')+text.slice(start,start+300);
    if(query) markHits(p,part,query);else p.textContent=part;
    return p;
  }
  async function search(text,ref,signal,limit=80) {
    const id=edition.value;
    try {
      if(ref) {
        const data=await loadBook(ref.book);
        if(!signal.aborted) referenceResult(ref,data,id);
        return;
      }
      const ids=scope.value==='all'?catalog.map(([id])=>id):[scope.value];
      const {results,total}=await BibleSearch.run({
        query:text,edition:editions.indexOf(id),books:ids,loadBook,signal,limit,
        onProgress:(n,all)=>{if(!signal.aborted && n%5===0) message('Поиск · '+n+' из '+all+' книг');}
      });
      if(signal.aborted) return;
      if(!total) {message('Совпадений нет. Попробуйте другой перевод или измените запрос.');return;}
      list.replaceChildren(node('p','search-count','Найдено стихов · '+total.toLocaleString('ru')));
      for(const hit of results) {
        const b=button('',()=>openResult(hit,text),'result');
        b.append(node('strong','',reference(hit.book,hit.chapter,hit.verse)),excerpt(hit,id,text));
        list.append(b);
      }
      if(results.length<total) {
        const more=button('Показать ещё',()=>{
          const offset=list.scrollTop;
          more.disabled=true;
          search(text,null,signal,limit+80).then(()=>{if(!signal.aborted)list.scrollTop=offset;});
        },'quiet more');
        list.append(more);
      }
      chooseGoal(()=>list.querySelector('.result')?.click());
    } catch(error) {
      if(!signal.aborted) { console.error(error);message('Не удалось открыть текст для поиска. Повторите запрос.'); }
    }
  }
  function update(immediate=false) {
    cancel();
    job=new AbortController();
    index=-1;goal=null;submitted=false;
    const text=field.value.trim(),ref=References.parse(text);
    lastQuery=text;
    list.scrollTop=0;
    $('clear').hidden=!text;
    $('searchForm').querySelector('kbd').hidden=!!text;
    scope.hidden=!!ref;
    if(!text) {welcome();return;}
    if(!ref && /\d\s*[:.,/]\s*\d/u.test(text)) {
      message('Не удалось распознать ссылку. Пример — Быт 30:30.');return;
    }
    if(!ref && BibleSearch.fold(text).length<2) {message('Введите хотя бы две буквы.');return;}
    message(ref?'Проверяю ссылку…':'Поиск…');
    if(immediate||ref) search(text,ref,job.signal);
    else timer=setTimeout(()=>search(text,ref,job.signal),300);
  }
  field.onfocus=field.onclick=()=>{if(panel.hidden) setup();};
  field.oninput=()=>{if(panel.hidden||!edition.options.length) setup();else update();};
  edition.onchange=scope.onchange=()=>{update(true);};
  $('clear').onclick=()=>{clear();field.focus();update();};
  $('searchForm').onsubmit=e=>{
    e.preventDefault();
    if(panel.hidden) setup();
    if(field.value.trim()!==lastQuery) update(true);
    if(index>=0) list.querySelectorAll('.result')[index]?.click();
    else if(goal) goal();
    else submitted=true;
  };
  $('finder').addEventListener('keydown',e=>{
    if(e.key==='Escape') {e.preventDefault();e.stopPropagation();close();}
    if(e.target!==field||!['ArrowUp','ArrowDown'].includes(e.key)) return;
    const all=list.querySelectorAll('.result');
    if(!all.length) return;
    e.preventDefault();
    all[index]?.classList.remove('active');
    index=Math.max(0,Math.min(all.length-1,index+(e.key==='ArrowUp'?-1:1)));
    all[index].classList.add('active');
    all[index].scrollIntoView({block:'nearest'});
  });
  document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!$('finder').contains(e.target))close();});
  document.addEventListener('focusin',e=>{if(!panel.hidden&&!$('finder').contains(e.target))close();});
})();
