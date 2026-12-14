'use strict';

// Keep the full set of editions in page/history, even in single-edition view.
const ChapterEditor=(()=>{
  const phone=matchMedia('(max-width: 759px), (max-width: 1024px) and (max-height: 500px)');
  let width=innerWidth,wasPhone=phone.matches;
  let open=false,edition=null,previousLeft=0,current=null,editor,slide,missingAnchor,touch;
  const pending=new Map(),unsaved=new Map();
  const paged=()=>open || phone.matches;
  const columns=()=>paged() && page.selected.length?[edition]:page.selected;

  function setOpen(value) {
    slide?.cancel();
    open=value;
    document.body.classList.toggle('noting',open);
    $('notePane').hidden=!open;
    $('chapterNotes').setAttribute('aria-expanded',String(open));
    if(!open) {
      current=null;editor.value='';
      if(!phone.matches) edition=null;
    }
  }
  function sync() {
    slide?.cancel();
    touch=missingAnchor=null;
    if(!page.selected.length) {
      if(open) setOpen(false);
      edition=null;
      return;
    }
    if(!paged()) return;
    if(phone.matches) edition=page.active || page.selected[0];
    else if(highlight && page.selected.includes(highlight.id)) edition=highlight.id;
    else if(!page.selected.includes(edition)) edition=page.selected[0];
    if(open && (current?.book!==page.book || current.chapter!==page.c)) load();
  }
  function resize() {
    const modeChanged=wasPhone!==phone.matches;
    if(!modeChanged && width===innerWidth) return;
    width=innerWidth;
    wasPhone=phone.matches;
    touch=null;
    if(!page.selected.length || (!modeChanged && !phone.matches)) return;
    // The new width has already reflowed the lines. Use the verse recorded
    // before rotation instead of reading the old pixel offset in the new layout.
    const v=last?.book===page.book && last.c===page.c?last.v:page.v;
    slide?.cancel();
    if(modeChanged) {
      if(phone.matches) {
        if(!open) edition=page.active || highlight?.id || page.selected[0];
        page.active=edition;
        history.replaceState(null,'',address(page));
        scrollBox.scrollLeft=0;
      } else if(!open) edition=null;
      repaint(v?{v,offset:0}:null);
    }
    if(v && rows.length) {
      if(v===page.v) reveal(v);
      else restoreAnchor({v,offset:0});
      updateProgress();
    }
  }
  function toggle() {
    const anchor=getAnchor();
    if(open) {
      setOpen(false);
      repaint(anchor);
      scrollBox.scrollLeft=phone.matches?0:previousLeft;
      scrollBox.focus({preventScroll:true});
      return;
    }
    previousLeft=scrollBox.scrollLeft;
    setOpen(true);
    if(!page.selected.length) {
      const resume=!draft.length && last?.book===page.book && last.c===page.c;
      go({selected:preferred(),v:resume?last.v:0,active:resume && phone.matches?last.active:undefined});
    } else {
      if(!phone.matches) edition=page.selected[0];
      load();
      repaint(anchor);
    }
  }
  function repaint(anchor) {
    if(!rows.length) return;
    renderChapter();
    anchor=anchor || missingAnchor;
    missingAnchor=null;
    if(anchor) {
      // Some translations omit or combine the anchored verse.
      let row=$('v'+anchor.v);
      if(!row) {
        const verses=[...$('text').querySelectorAll('.verse')];
        row=verses.find(r=>+r.dataset.v>anchor.v) || verses.at(-1);
      }
      if(row) restoreAnchor({v:row.dataset.v,offset:Math.max(anchor.offset,Math.min(32,row.offsetHeight)-row.offsetHeight)});
      else missingAnchor=anchor;
    }
    updateProgress();
  }
  function pager(labels) {
    const position=page.selected.indexOf(edition),count=page.selected.length;
    const prev=title(button('',()=>turn(-1),'','prev'),'Предыдущий перевод');
    const next=title(button('',()=>turn(1),'','next'),'Следующий перевод');
    prev.id='prevTranslation';next.id='nextTranslation';
    prev.disabled=position<=0;next.disabled=position>=count-1;
    const name=node('span','',label(edition,page.book));
    name.setAttribute('aria-live','polite');
    const caption=node('div','translation-name');
    caption.append(name);
    if(count>1) caption.append(node('small','',(position+1)+' / '+count));
    labels.className='labels pager';
    labels.title=count>1?(phone.matches?'Смахните влево или вправо, чтобы сменить перевод':'Листайте переводы двумя пальцами по горизонтали'):name.textContent;
    if(count===1 && phone.matches) prev.hidden=next.hidden=true;
    labels.append(prev,caption,next);
  }
  function choose(id) {
    if(id===edition || !id) return;
    slide?.cancel();
    const direction=page.selected.indexOf(id)-page.selected.indexOf(edition);
    const anchor=getAnchor();
    edition=id;
    if(phone.matches) page.active=id;
    if(!page.selected.includes(id)) { changeColumns([...page.selected,id]);return; }
    if(phone.matches) history.replaceState(null,'',address(page));
    repaint(anchor);
    if(phone.matches) remember();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      slide=$('text').animate([{transform:'translateX('+Math.sign(direction)*12+'%)',opacity:.35},
                        {transform:'translateX(0)',opacity:1}],{duration:195,easing:'cubic-bezier(.18,.75,.25,1)'});
  }
  function turn(delta) {
    choose(page.selected[page.selected.indexOf(edition)+delta]);
  }
  // A quiet interval separates trackpad gestures from inertial wheel events.
  let locked=false,dx=0,dy=0,lastWheel=0;
  function wheel(e) {
    if(!paged() || sheet.open || e.ctrlKey || page.selected.length<2) return;
    const t=performance.now();
    if(t-lastWheel>210) {locked=false;dx=dy=0;}
    lastWheel=t;
    const x=e.deltaX || (e.shiftKey?e.deltaY:0);
    const y=e.shiftKey?0:e.deltaY;
    if(Math.abs(x)>Math.abs(y)) e.preventDefault();
    if(locked) return;
    const unit=e.deltaMode===0?1:e.deltaMode===1?16:scrollBox.clientWidth;
    dx+=x*unit;dy+=y*unit;
    if(Math.abs(dy)>16 && Math.abs(dy)>Math.abs(dx)) locked=true;
    if(Math.abs(dx)>=32 && Math.abs(dx)>1.35*Math.abs(dy)) {
      locked=true;
      turn(Math.sign(dx));
    }
  }

  // A draft belongs to one destination and chapter.
  function key(doc) {return 'chapter.'+doc.book+'.'+doc.chapter+'.'+doc.destination.id;}
  function readDraft(doc) {
    return unsaved.get(storagePrefix+key(doc)) || read(key(doc),null);
  }
  function keepDraft(doc) {
    const id=storagePrefix+key(doc);
    const draft=doc.text===doc.base && !doc.conflict?null:
      {text:doc.text,revision:doc.revision,vault:doc.vault};
    try {
      if(draft) localStorage.setItem(id,JSON.stringify(draft));
      else localStorage.removeItem(id);
      unsaved.delete(id);
      doc.volatile=false;
    } catch {
      if(draft) unsaved.set(id,draft);else unsaved.delete(id);
      doc.volatile=!!draft;
    }
  }
  function download() {
    if(!current || current.loading) return;
    const link=node('a');
    link.download=current.name+'.md';
    link.href=URL.createObjectURL(new Blob([current.text],{type:'text/markdown;charset=utf-8'}));
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  async function storage() {
    await NoteStore.ready;
    const body=modal('Хранение заметок','storage');
    const {dir}=NoteStore.target;
    const active=node('div','storage-active');
    active.append(icon(dir?'folder':'journal'),node('span','',dir?'Папка «'+dir.name+'»':'В этом браузере'));
    const message=node('p','muted');
    message.setAttribute('role','alert');
    const actions=node('div','actions');
    async function change(method) {
      message.textContent='';
      const previous=current;
      const controls=[...actions.children,$('dismiss')];
      if(previous?.saving || previous?.loading) {
        message.textContent='Дождитесь завершения работы с заметкой.';return;
      }
      controls.forEach(b=>b.disabled=true);
      const block=e=>e.preventDefault();
      sheet.addEventListener('cancel',block);
      try {
        const remembered=await NoteStore.select(method);
        sheet.close();
        if(current) {
          // Carry the chapter being written, without writing into a newly selected folder.
          const carry=previous===current && current.destination.id!==NoteStore.target.id &&
            (current.text!==current.base || (!dir && current.exists)) ? current.text : undefined;
          await load(false,carry);
        }
        if(!remembered) notice('Выбор действует только в этой вкладке.');
        else if(!current) notice(NoteStore.target.dir?'Папка выбрана':'Заметки будут сохраняться в браузере');
      } catch(error) {
        if(error.name!=='AbortError') message.textContent='Нет доступа к папке. Разрешите чтение и запись или выберите другую папку.';
      } finally {
        controls.forEach(b=>b.disabled=false);
        sheet.removeEventListener('cancel',block);
      }
    }
    body.append(active,node('p','muted','Выберите папку для файлов Markdown. Подойдёт «Библия» внутри хранилища Obsidian или любая другая папка на устройстве.'));
    const example=node('div','storage-example');
    example.append(icon('journal'),node('span','',(current?.name||'Бытие 1')+'.md'));
    body.append(example);
    if(NoteStore.supported) {
      if(dir && await dir.queryPermission({mode:'readwrite'}).catch(()=>'denied')!=='granted')
        actions.append(button('Разрешить доступ',()=>change('allow'),'primary'));
      actions.append(button(dir?'Сменить папку':'Выбрать папку',()=>change('choose'),actions.childElementCount?'quiet':'primary','folder'));
    } else {
      body.append(node('p','muted','Этот браузер не поддерживает запись в папку. Можно скачать заметку в Markdown или открыть сайт в Chrome или Edge на компьютере.'));
    }
    if(dir) actions.append(button('Хранить в браузере',()=>change('local'),'quiet'));
    if(current && !current.loading && (current.text || current.exists))
      actions.append(button('Скачать Markdown',download,'quiet','download'));
    body.append(actions,message,node('p','muted storage-privacy',
      'Заметки остаются на устройстве. При смене папки другие главы не переносятся. Очистка данных сайта удалит черновики и заметки из браузера, но файлы в папке сохранятся.'));
  }
  function update(doc) {
    if(doc!==current) return;
    const dirty=doc.text!==doc.base;
    const status=doc.loading?'Открываю…':doc.saving?'Сохранение…':
      doc.volatile?'Черновик только в этом окне':doc.conflict?'Версии различаются':
      dirty?'Локальный черновик':doc.error?'Ошибка доступа':doc.exists?'Сохранено':'Новая заметка';
    if($('chapterStatus').textContent!==status) $('chapterStatus').textContent=status;
    const folder=doc.destination?.dir;
    $('chapterPath').textContent=folder?folder.name:'В браузере';
    $('chapterPath').title=(folder?folder.name+'/':'')+doc.name+'.md';
    $('noteFolder').disabled=!!(doc.loading || doc.saving);
    $('downloadChapter').disabled=doc.loading || (!doc.text && !doc.exists);
    $('saveChapter').disabled=!!(doc.loading || doc.saving || (!dirty && !doc.conflict && !doc.error));
    const alert=$('chapterAlert');
    alert.hidden=!doc.error && !doc.conflict;
    if(!alert.hidden) {
      alert.firstElementChild.textContent=doc.error || 'Есть другая версия этой заметки.';
      alert.lastElementChild.textContent=doc.conflict?'Сравнить':doc.permission?'Доступ':'Повторить';
      alert.lastElementChild.onclick=()=>doc.conflict?compare(doc):doc.permission?storage():load();
    }
    for(const b of document.querySelectorAll('[data-format]')) b.disabled=doc.loading;
  }
  function setBase(doc,file) {
    doc.base=file.text.replace(/\r\n?/g,'\n');
    doc.revision=file.revision;
    doc.vault=file.vault;
    doc.exists=file.exists;
    doc.conflict=null;doc.error='';
  }
  async function load(saveAfterLoad=false,carry) {
    const doc=current={book:page.book,chapter:page.c,name:books.get(page.book).name+' '+page.c,
      text:'',base:'',loading:true};
    $('chapterTitle').textContent=doc.name;
    $('chapterTitle').title=doc.name;
    editor.disabled=true;
    editor.value='';
    update(doc);
    await NoteStore.ready;
    doc.destination=NoteStore.target;
    await pending.get(key(doc));
    if(doc!==current) return;
    const file=await NoteStore.request(doc,'load');
    if(doc!==current) return;
    let draft=readDraft(doc);
    if(carry!==undefined) {
      if(draft && draft.text!==carry) notice('Здесь уже есть черновик. Предыдущий текст остался в прежнем хранилище.');
      else if(!draft) draft={text:carry,revision:'missing',vault:doc.destination.id};
    }
    if(file.status==='ok') {
      setBase(doc,file);
      if(draft && draft.text!==doc.base &&
         (draft.revision!==file.revision || draft.vault!==file.vault) &&
         (draft.revision || file.exists)) {
        // Do not acknowledge the newer revision until the user compares versions.
        doc.conflict=file;
        doc.revision=draft.revision;doc.vault=draft.vault;
      }
    } else {
      doc.loadFailed=true;
      doc.error=file.message;doc.permission=file.permission;
      doc.revision=draft?.revision;doc.vault=draft?.vault;
    }
    doc.text=draft?.text??doc.base;
    if(draft) keepDraft(doc);
    doc.loading=false;
    editor.value=doc.text;
    editor.disabled=false;
    editor.scrollTop=0;
    update(doc);
    if(!sheet.open && !$('finder').contains(document.activeElement))
      editor.focus({preventScroll:true});
    if(saveAfterLoad && !doc.error && !doc.conflict) save();
  }
  async function save() {
    const doc=current;
    if(!doc || doc.loading || doc.saving) return;
    if(doc.conflict) {compare(doc);return;}
    if(doc.permission) {storage();return;}
    if(!doc.revision || doc.loadFailed) {load(true);return;}
    if(doc.text===doc.base) return;
    doc.saving=true;doc.error='';
    update(doc);
    const task=NoteStore.request(doc,'save',{text:doc.text,revision:doc.revision});
    pending.set(key(doc),task);
    const result=await task;
    pending.delete(key(doc));
    doc.saving=false;
    if(result.status==='ok' || (result.status==='conflict' && result.text===doc.text)) {
      setBase(doc,result);
      doc.saved=true;
    } else if(result.status==='conflict') doc.conflict=result;
    else {doc.error=result.message;doc.permission=result.permission;}
    // Typing during a write creates a new draft on top of the saved revision.
    keepDraft(doc);
    update(doc);
    if(doc!==current && !doc.saved) notice('Проверьте черновик «'+doc.name+'». Не удалось сохранить заметку.');
  }
  function compare(doc) {
    const file=doc.conflict;
    const body=modal(doc.name,'conflict');
    const source=doc.destination.dir?'Файл в папке':'Заметка в браузере';
    body.append(node('p','muted','Выберите версию для дальнейшей работы или объедините обе. Выбранный текст попадёт в редактор. Для записи нажмите «Сохранить».'));
    for(const [name,text] of [[source,file.text],['Ваш черновик',doc.text]])
      body.append(node('h3','eyebrow',name),node('pre','',text || 'Пустая заметка'));
    function use(text) {
      setBase(doc,file);
      editor.value=text;
      doc.text=editor.value;
      keepDraft(doc);
      update(doc);
      sheet.close();editor.focus();
    }
    const actions=node('div','actions');
    actions.append(button(doc.destination.dir?'Из файла':'Из браузера',()=>use(file.text),'quiet'),
      button('Мой текст',()=>use(doc.text),'quiet'),
      button('Объединить',()=>use([file.text,doc.text].filter(Boolean).join('\n\n')),'primary'));
    body.append(actions);
  }
  function edit() {
    if(!current || current.loading) return;
    current.text=editor.value;
    current.saved=false;
    keepDraft(current);
    update(current);
  }
  function format(kind) {
    if(editor.disabled) return;
    editor.focus();
    const {value,selectionStart:a,selectionEnd:b}=editor;
    const wrap={bold:'**',italic:'*'}[kind];
    const start=wrap?a:value.slice(0,a).lastIndexOf('\n')+1;
    const selected=value.slice(start,b);
    const prefix={heading:'## ',list:'- ',quote:'> '}[kind];
    const text=wrap?wrap+selected+wrap:selected.split('\n').map(s=>prefix+s).join('\n');
    editor.setSelectionRange(start,b);
    // WebKit's editing command keeps Markdown actions on the normal Undo stack.
    if(!document.execCommand('insertText',false,text)) editor.setRangeText(text,start,b,'end');
    const end=start+text.length-(wrap?.length||0);
    editor.setSelectionRange(wrap?a+wrap.length:end,end);
    edit();
  }
  function init() {
    editor=$('chapterText');
    $('chapterNotes').onclick=$('closeChapter').onclick=toggle;
    editor.oninput=edit;
    $('saveChapter').onclick=save;
    $('noteFolder').onclick=storage;
    $('downloadChapter').onclick=download;
    if(!/Mac|iPhone|iPad/.test(navigator.platform)) {
      $('saveChapter').querySelector('kbd').textContent='Ctrl S';
      for(const b of document.querySelectorAll('[data-format]')) b.title=b.title.replace('⌘','Ctrl+');
    }
    for(const b of document.querySelectorAll('[data-format]')) {
      b.onmousedown=e=>e.preventDefault();
      b.onclick=()=>format(b.dataset.format);
    }
    phone.addEventListener('change',resize);
    window.addEventListener('resize',resize);
    scrollBox.addEventListener('wheel',wheel,{passive:false});
    // Decide once, on release. Scrolling, pinching and selecting text stay native.
    scrollBox.addEventListener('touchstart',e=>{
      touch=paged() && !sheet.open && page.selected.length>1 && e.touches.length===1 &&
        !(window.visualViewport?.scale>1) && getSelection().isCollapsed?e.touches[0]:null;
    },{passive:true});
    scrollBox.addEventListener('touchmove',e=>{
      if(!touch) return;
      const p=e.touches[0];
      if(e.touches.length!==1 || Math.abs(touch.clientY-p.clientY)>Math.max(12,Math.abs(touch.clientX-p.clientX)))
        touch=null;
    },{passive:true});
    scrollBox.addEventListener('touchcancel',()=>{touch=null;});
    scrollBox.addEventListener('touchend',e=>{
      const start=touch;
      touch=null;
      if(!start || !paged() || sheet.open || e.touches.length || !getSelection().isCollapsed) return;
      const point=e.changedTouches[0];
      if(point.identifier!==start.identifier) return;
      const x=start.clientX-point.clientX,y=start.clientY-point.clientY;
      const threshold=Math.min(45,Math.max(32,scrollBox.clientWidth*.11));
      if(Math.abs(x)<threshold || Math.abs(x)<=1.5*Math.abs(y)) return;
      if(e.cancelable) e.preventDefault();
      turn(Math.sign(x));
    },{passive:false});
    document.addEventListener('keydown',e=>{
      if(!open || sheet.open || e.isComposing || $('finder').contains(e.target)) return;
      const mod=e.metaKey||e.ctrlKey;
      if(mod && e.code==='KeyS') save();
      else if(mod && e.target===editor && ['KeyB','KeyI'].includes(e.code)) format(e.code==='KeyB'?'bold':'italic');
      else if(e.key==='Escape') toggle();
      else return;
      e.preventDefault();e.stopImmediatePropagation();
    });
  }
  return {init,sync,columns,pager,choose,storage,get open(){return open;},
    get paged(){return paged();},get phone(){return phone.matches;}};
})();
