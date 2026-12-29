import {paths,browseStudy,dateKey} from './knowledge.js?v=studio2';
import {calendarView,sketch,trainingInfo} from './journal.js?v=studio2';
import {request,json,loginOwner,logoutOwner,isOwner} from './album-cloud.js?v=studio2';

const sections={life:'林间步履',knowledge:'神经漫游',games:'人间游乐场',other:'拾叶集',
  home:'森林主页',index:'欢迎页',about:'个人介绍',projects:'兴趣项目',contact:'联系方式',messages:'留言树屋'};
const slots={
  home:{'cover-intro':'主页简介'},
  about:{'bilibili-link':'B 站主页链接','steam-link':'Steam 主页链接','bilibili-id':'B 站账号说明','steam-id':'Steam 账号说明','about-name':'昵称','about-bio':'自我介绍','about-tag-1':'标签一','about-tag-2':'标签二','about-tag-3':'标签三',
    'about-focus':'关注方向','about-status':'当前状态','about-purpose':'空间用途',
    'photo-caption-1':'照片说明一','photo-caption-2':'照片说明二','photo-caption-3':'照片说明三',
    'bilibili-description':'B 站简介','steam-description':'Steam 简介'},
  projects:Object.fromEntries([1,2,3,4].flatMap(i=>[['forest-section-'+i,'项目 '+i+' 标题'],['forest-copy-'+i,'项目 '+i+' 简介']])),
  contact:{'contact-title':'联系标题','contact-copy':'联系说明','contact-note':'留言便笺','contact-sign':'署名'}
};
const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',
  pdf:'application/pdf',doc:'application/msword',ppt:'application/vnd.ms-powerpoint',xls:'application/vnd.ms-excel',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  md:'text/markdown',txt:'text/plain',csv:'text/csv',zip:'application/zip',mp4:'video/mp4',mp3:'audio/mpeg'};
const posts='/rest/v1/forest_posts';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
const kb=size=>size>1048576?(size/1048576).toFixed(1)+' MB':Math.ceil(size/1024)+' KB';
const validUrl=s=>{try{return /^https?:\/\//i.test(s)&&['http:','https:'].includes(new URL(s).protocol);}catch{return false;}};

// Keep existing plain-text records readable without migrating the live database.
const prefix='FOREST/2\n';
const state=r=>r.visible?'public':r.meta?.draft?'draft':'private';
function decode(row){
  const date=dateKey(new Date(row.updated_at));
  if(row.body.startsWith(prefix)){
    try{
      const {text,meta}=JSON.parse(row.body.slice(prefix.length));
      if(typeof text==='string'&&meta&&typeof meta==='object')return {...row,body:text,meta:{date,...meta}};
    }catch{}
  }
  return {...row,meta:{date}};
}
async function readRows(signal,section) {
  const rows=[];
  const params=new URLSearchParams({order:'id',limit:'100'});
  if(section){params.set('visible','eq.true');params.set('section','eq.'+section);}
  while(true){
    const batch=await (await request(posts+'?'+params,{signal},section?null:undefined)).json();
    rows.push(...batch);
    if(batch.length<100)break;
    params.set('id','gt.'+batch.at(-1).id);
  }
  return rows.map(decode).sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
}
function downloadButton(file,signal,guest) {
  const button=make('button','↓ '+file.name+' · '+kb(file.size),'desk-file');
  button.type='button';
  button.onclick=async()=>{
    button.disabled=true;
    try{
      if(!/^[a-f0-9-]{36}\.[a-z0-9]{2,5}$/.test(file.path))throw Error();
      const res=await request('/storage/v1/object/authenticated/forest-files/'+file.path,{signal},guest?null:undefined);
      const a=make('a');
      a.href=URL.createObjectURL(await res.blob());
      a.download=file.name;
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }catch{if(!signal.aborted)alert('附件暂时无法下载，请检查网络、登录状态或公开范围。');}
    finally{button.disabled=false;}
  };
  return button;
}
function mountPage(signal,section) {
  const feed=make('div',null,'desk-feed');
  const host=document.querySelector('main')||document.querySelector('.entry-card');
  if(!host)return;
  host.append(feed);
  const fields=[...document.querySelectorAll('[data-editable]')];
  const original=new Map(fields.map(node=>[node,node.textContent]));
  const links=[...document.querySelectorAll('[data-account]')];
  const urls=new Map(links.map(node=>[node,node.href]));
  let loading=false;
  async function refresh(){
    if(loading)return;
    loading=true;
    try {
      const rows=(await readRows(signal,section)).filter(r=>r.visible&&!r.meta.draft);
      if(section==='games'){
        const profile=await readRows(signal,'about');
        rows.push(...profile.filter(r=>r.slot==='steam-link'&&r.visible&&!r.meta.draft));
      }
      if(signal.aborted)return;
      for(const node of fields)node.textContent=rows.find(r=>r.slot===node.dataset.editable)?.body??original.get(node);
      for(const node of links){
        const url=rows.find(r=>r.slot===node.dataset.account)?.body;
        node.href=validUrl(url)?url:urls.get(node);
      }
      feed.replaceChildren();
      let entries=rows.filter(row=>!row.slot).sort((a,b)=>b.meta.date.localeCompare(a.meta.date));
      if(section==='knowledge')entries=browseStudy(entries);
      if(section==='life'){
        const book=document.querySelector('.journal');
        book.replaceChildren(make('h2','健身签到簿'));
        const view=make('div');book.append(view);
        calendarView(view,entries,dateKey(new Date()));
      }
      if(section==='other')document.querySelectorAll('#other .empty').forEach(n=>n.hidden=!!entries.length);
      if(section==='games'){
        const intro=document.querySelector('.pastimes section:first-child p');
        if(intro)intro.textContent=entries.length?'本栏已更新，向下查看记录。':'还在等第一篇冒险故事。';
      }
      if(entries.length)feed.append(make('h2',section==='knowledge'?'学习时间轴':sections[section]+' · 新近记录'));
      else if(section==='knowledge')feed.append(make('p','这里还没有匹配的公开记录。'));
      const cats=[...new Set(entries.map(r=>r.meta.category).filter(Boolean))];
      const picker=make('select');
      if(cats.length){
        picker.setAttribute('aria-label','按分类浏览');picker.add(new Option('全部分类',''));
        for(const c of cats)picker.add(new Option(c,c));
        picker.onchange=()=>feed.querySelectorAll('article').forEach(a=>a.hidden=!!picker.value&&a.dataset.category!==picker.value);
        feed.append(picker);
      }
      for(const row of entries){
        const m=row.meta,item=make('article');
        item.dataset.category=m.category||'';
        item.append(make('small',[m.date,m.kind,m.category,section==='life'?trainingInfo(m):''].filter(Boolean).join(' · ')),make('h3',row.title));
        if(section==='knowledge'&&m.topic){
          const a=make('a',(paths.get(m.topic)||[m.topic]).join(' / '));
          a.href='knowledge.html?topic='+encodeURIComponent(m.topic);item.append(a);
          item.append(make('small',[m.tags,m.source,m.page,m.review?'待复习':''].filter(Boolean).join(' · ')));
        }
        if(row.body)item.append(make('p',row.body));
        if(validUrl(row.link)){
          const link=make('a','打开链接 ↗');
          link.href=row.link;link.target='_blank';link.rel='noopener noreferrer';
          item.append(link);
        }
        for(const file of row.attachments){
          if(section==='life'&&/\.(png|jpe?g|webp|gif)$/i.test(file.path)&&/^[a-f0-9-]{36}\./.test(file.path)){
            const img=make('img');img.alt=file.name;item.append(img);
            request('/storage/v1/object/authenticated/forest-files/'+file.path,{signal},null)
              .then(res=>res.blob()).then(blob=>{
                if(!img.isConnected||signal.aborted)return;
                const url=URL.createObjectURL(blob);
                img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;
              }).catch(()=>img.remove());
          }
          item.append(downloadButton(file,signal,true));
        }
        feed.append(item);
      }
    }catch{
      if(!signal.aborted){
        const retry=make('button','云端内容载入失败，点此重试','desk-file');
        retry.onclick=refresh;feed.replaceChildren(retry);
      }
    }finally{loading=false;}
  }
  if(section==='knowledge')browseStudy([]);
  refresh();
  window.addEventListener('focus',refresh,{signal});
}
export function mount(signal){
  const section=location.pathname.split('/').pop().replace(/\.html$/,'')||'index';
  if(section==='admin')mountDesk(signal);
  else if(Object.hasOwn(sections,section))mountPage(signal,section);
}

function mountDesk(signal) {
  const gate=$('gate'), workspace=$('workspace'), login=$('desk-login'), message=$('desk-message');
  const filter=$('filter'), dest=$('destination'), slot=$('slot'), title=$('post-title'), body=$('post-body');
  const link=$('post-url'), files=$('post-files'), level=$('visibility'), status=$('desk-result');
  const editor=$('composer'), collection=$('collection'), search=$('find-post'), exit=$('desk-out');
  const initial=new URLSearchParams(location.search).get('section');
  const selected=Object.hasOwn(sections,initial)?initial:'';
  const templates=new Map();
  let rows=[], current=null, attachments=[], pending=[], dirty=false, busy=false, version=0, draftId;
  let panel=selected||'overview';
  let revision=0;
  async function refreshLibrary(){
    if(!isOwner()||busy||signal.aborted)return;
    const seq=++revision;
    try{
      const latest=await readRows(signal);
      if(signal.aborted||seq!==revision||!isOwner()||busy)return;
      rows=latest;
      if(panel==='overview')dashboard();
      else if(!$('post-panel').hidden){
        renderList();
        const next=current&&rows.find(r=>r.id===current.id);
        if(next&&next.revision!==current.revision){
          if(dirty)status.textContent='其他设备更新了这条记录，当前编辑已保留，请先复制再刷新。';
          else edit(next.section,next);
        }
        if(!dirty&&dest.value==='life')drawBook();
      }
    }catch{if(!signal.aborted&&isOwner())status.textContent='暂时无法刷新云端，请稍后重试。';}
  }
  window.addEventListener('focus',refreshLibrary,{signal});
  const scope=$('scope'),date=$('record-date'),mapHost=$('map-workshop');
  const pad=sketch($('training'),()=>{dirty=true;});
  const today=()=>dateKey(new Date());
  const fields=['kg','sets','reps','mins'];
  for(const [key,path] of paths)$('study-topic').add(new Option(path.join(' / '),key));
  function showFields(section,m={},key=''){
    const life=section==='life',study=section==='knowledge';
    $('training').hidden=!life;$('study-fields').hidden=!study;
    $('category').hidden=!!key||study||life;
    $('category-name').value=m.category||'';
    $('record-day').hidden=date.disabled=!!key;
    date.required=!key;date.value=m.date||today();
    $('study-kind').value=m.kind||'学习笔记';
    $('study-topic').value=paths.has(m.topic)?m.topic:'神经病学';
    for(const k of ['page','source','tags'])$('study-'+k).value=m[k]||'';
    $('study-review').checked=!!m.review;
    for(const id of fields)$(id).value=m[id]??'';
    pad.fill(m);
    title.placeholder=life?'训练项目，如慢跑或深蹲':study?'笔记或资料名称':'给这条记录起个名字';
    title.required=!life&&!study;
    for(const id of fields)$(id).disabled=!life;
    if(life)drawBook();
    for(const [id,options] of [['categories',rows.filter(r=>r.section===section).map(r=>r.meta.category)],['sources',rows.filter(r=>r.section==='knowledge'&&!r.slot).map(r=>r.title)]]){
      $(id).replaceChildren(...[...new Set(options.filter(Boolean))].map(t=>new Option(t,t)));
    }
  }
  function drawBook(){
    calendarView($('owner-calendar'),rows,date.value||today(),day=>{
      if(!allowChange()){drawBook();return;}
      const row=rows.find(r=>r.section==='life'&&r.meta.date===day);
      edit('life',row);date.value=day;drawBook();
    });
  }
  date.onchange=()=>{if(dest.value==='life')drawBook();};
  function details(section,key){
    const meta={draft:level.value==='draft'};
    if(key)return meta;
    meta.date=date.value;
    if(section==='life'){
      Object.assign(meta,pad.read());
      for(const id of fields)meta[id]=$(id).value;
    }else if(section==='knowledge'){
      for(const id of ['kind','topic','tags','source','page'])meta[id]=$('study-'+id).value;
      meta.review=$('study-review').checked;
      meta.days=[meta.date];
    }else meta.category=$('category-name').value.trim();
    return meta;
  }
  function dashboard(){
    const metrics=$('metrics'),recent=$('recent');
    metrics.replaceChildren();recent.replaceChildren();
    const count=section=>rows.filter(r=>r.section===section&&!r.slot).length;
    for(const [label,value,key] of [['学习记录',count('knowledge'),'knowledge'],['签到天数',new Set(rows.filter(r=>r.section==='life'&&r.meta.done).map(r=>r.meta.date)).size,'life'],['附件',rows.reduce((n,r)=>n+r.attachments.length,0),'files'],['公开内容',rows.filter(r=>r.visible).length,'privacy']]){
      const card=make('button');card.append(make('span',label),make('strong',value));card.onclick=()=>openPanel(key);metrics.append(card);
    }
    for(const row of rows.slice(0,6)){
      const line=make('button');
      line.append(make('span',row.title),make('small',sections[row.section]+' · '+stateLabel(row)));
      line.onclick=()=>openPanel(row.slot?'pages':row.section,row);
      recent.append(line);
    }
    if(!rows.length)recent.append(make('p','还没有记录。可以从一篇笔记或一次签到开始。'));
    recent.append(make('p','这里统计内容库中的记录。单张照片、旅行相册和本机草稿在「地图相册」中管理。'));
  }
  function stateLabel(row){return {draft:'草稿',public:'公开',private:'私密'}[state(row)];}
  function closeMap(){
    if(mapHost.childElementCount){
      window.unmountAlbumMap?.();
      mapHost.replaceChildren();
    }
  }
  function openPanel(key,row=null,force=false){
    if(!isOwner()||(!force&&!allowChange()))return;
    if(panel==='album'&&key==='album'&&mapHost.childElementCount)return;
    closeMap();panel=key;dirty=false;
    if(!force&&key!=='album'&&key!=='local')refreshLibrary();
    $('old-list').replaceChildren();$('local-export').onclick=null;
    $('overview').hidden=key!=='overview';
    $('new-post').hidden=['pages','local','album'].includes(key);
    $('collection-title').textContent=({pages:'网站设置',privacy:'隐私与发布',files:'文件资源'})[key]||'内容库';
    $('archive').hidden=key!=='local';
    mapHost.hidden=key!=='album';
    $('post-panel').hidden=['overview','local','album'].includes(key);
    for(const btn of $('studio-nav').children)btn.setAttribute('aria-current',String(btn.dataset.panel===key));
    if(key==='album'){
      mapHost.append($('gallery-template').content.cloneNode(true));
      window.mountMapPanel();
    }else if(key==='local')archive();
    else if(key==='overview')dashboard();
    else{
      scope.value='';search.value='';
      filter.value=row?.section||(Object.hasOwn(sections,key)?key:key==='pages'?'home':'');
      if(key==='privacy'||key==='files'||key==='pages')filter.value='';
      const section=row?.section||filter.value||(key==='pages'?'home':'other');
      const slotKey=row?.slot||(key==='pages'?Object.keys(slots[section]||{})[0]:'');
      edit(section,row||(slotKey&&rows.find(r=>r.slot===slotKey&&r.section===section))||null,slotKey);
    }
  }
  for(const btn of workspace.querySelectorAll('[data-panel]'))btn.onclick=()=>openPanel(btn.dataset.panel);
  function archive(){
    const list=$('old-list'),backup={};
    const offer=(section,label,text,meta,url='',slotKey='')=>{
      const btn=make('button',sections[section]+' · '+label);
      btn.onclick=()=>{
        const old=slotKey&&rows.find(r=>r.slot===slotKey&&r.section===section);
        if(old){alert('此处已有云端文字，未覆盖。请备份本机文字后在网站设置中核对。');return;}
        openPanel(section);
        edit(section,null,slotKey);version++;body.readOnly=false;
        title.value=label.slice(0,150);body.value=text;
        link.value=validUrl(url)?url:'';
        showFields(section,meta,slotKey);
        level.value='draft';dirty=true;
        status.textContent='已带入本机记录，尚未上传。请核对日期和内容。'+(url&&!link.value?'本机路径未带入，请重新选择文件。':'');
      };
      list.append(btn);
    };
    try{
      const get=(key,def=[])=>backup[key]=JSON.parse(localStorage.getItem(key)||JSON.stringify(def));
      for(const n of get('forest-journal-v1-fitness'))offer('life',n.label||n.date+' 签到',n.memo||'',n,n.url);
      for(const n of get('forest-journal-v1-study'))offer('knowledge',n.label||'学习资料',n.memo||'',{kind:'学习资料',topic:n.folder},n.url);
      for(const n of get('knowledge-forest-notes-v1'))offer('knowledge',n.title||'笔记',n.body||'',{...n,date:n.days?.at(-1)});
      for(const key of Object.keys(localStorage).filter(k=>k.startsWith('knowledge-forest-notes-v1:draft:'))){
        const n=get(key,{});offer('knowledge',n.title||'旧草稿',n.body||'',{...n,topic:key.split(':').at(-1)});
      }
      for(const [slotKey,text] of Object.entries(get('wang-shuai-jiang-forest-site',{}))){
        const section=Object.keys(slots).find(k=>Object.hasOwn(slots[k],slotKey));
        if(section)offer(section,slots[section][slotKey],text,{},'',slotKey);
      }
      if(!list.childElementCount)list.append(make('p','当前浏览器没有旧的文字、学习或签到记录。'));
      $('local-export').onclick=()=>{
        const a=make('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
        a.download='森林旧记录-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
      };
    }catch{list.append(make('p','部分数据无法读取，请保留原浏览器数据。'));}
  }
  window.deskDirty=()=>dirty||busy;
  signal.addEventListener('abort',()=>{window.deskDirty=null;},{once:true});
  filter.add(new Option('所有栏目',''));
  for(const [key,label] of Object.entries(sections)){
    dest.add(new Option(label,key));filter.add(new Option(label,key));
  }
  filter.value=selected;
  files.accept=Object.keys(types).map(x=>'.'+x).join(',');
  function allowChange(){return !busy&&(!dirty||confirm('这条记录还有未保存的修改，确定放弃吗？'));}
  function lock(value) {
    if(value)revision++;
    busy=value;
    for(const node of [$('post-fields'),filter,exit,$('new-post'),$('desk-sync')])node.disabled=value;
  }
  function renderList(){
    const q=search.value.trim().toLowerCase();
    collection.replaceChildren();
    for(const o of filter.options){
      o.hidden=panel==='pages'&&!!o.value&&!slots[o.value];
      if(panel==='pages'){o.textContent=sections[o.value]||'所有页面文字与账号';continue;}
      const count=o.value?rows.filter(r=>r.section===o.value).length:rows.length;
      o.textContent=(sections[o.value]||'所有栏目')+' · '+count;
    }
    if(panel==='pages'){
      for(const [page,keys] of Object.entries(slots)){
        if(filter.value&&page!==filter.value)continue;
        for(const [key,name] of Object.entries(keys)){
          const row=rows.find(r=>r.section===page&&r.slot===key);
          if(scope.value&&(!row||state(row)!==scope.value))continue;
          if(![sections[page],name,row?.body].join(' ').toLowerCase().includes(q))continue;
          const button=make('button');
          button.setAttribute('aria-pressed',String(dest.value===page&&slot.value===key));
          button.append(make('strong',name),make('small',sections[page]+' · '+(row?stateLabel(row):'原版')));
          button.onclick=()=>{if(allowChange())edit(page,row||null,key);};
          collection.append(button);
        }
      }
      return;
    }
    for(const row of rows){
      if(panel==='files'&&!row.attachments.length)continue;
      if(scope.value&&scope.value!==state(row))continue;
      if(filter.value&&row.section!==filter.value)continue;
      if(![row.title,row.body,row.link,row.meta.topic,row.meta.category,row.meta.tags,...row.attachments.map(a=>a.name)].join(' ').toLowerCase().includes(q))continue;
      const button=make('button');
      button.setAttribute('aria-pressed',String(current?.id===row.id));
      const info=sections[row.section]+' · '+stateLabel(row)+(row.attachments.length?' · '+row.attachments.length+' 个附件':'');
      button.append(make('strong',row.title),make('small',info));
      button.onclick=()=>{if(allowChange())edit(row.section,row);};
      collection.append(button);
    }
    if(!collection.childElementCount)collection.append(make('p',q?'没有匹配的记录。':'暂无匹配的内容。'));
  }
  function renderFiles(){
    const list=$('file-list');
    list.replaceChildren();
    for(const file of attachments)list.append(downloadButton(file,signal,false));
    for(const item of pending){
      const line=make('div',item.name+' · '+kb(item.size)+' ');
      const remove=make('button','取消选择');
      remove.type='button';
      remove.onclick=()=>{pending=pending.filter(p=>p!==item);dirty=true;renderFiles();};
      line.append(remove);list.append(line);
    }
  }
  function setSection(section,key=''){
    dest.value=section;
    slot.replaceChildren(new Option('记录与附件',''));
    for(const [k,name] of Object.entries(slots[section]||{}))slot.add(new Option('页面文字 · '+name,k));
    slot.value=key;
    $('to-page').href=section+'.html';
  }
  async function edit(section,row=null,key=row?.slot||''){
    const seq=++version;
    current=row;dirty=false;status.textContent='';
    draftId=row?.id||crypto.randomUUID();
    setSection(section,key);
    $('writing').textContent=key?'编辑页面文字':row?'编辑记录':'新增内容';
    slot.disabled=!!row||panel==='pages';
    dest.disabled=!!row||panel==='pages';
    showFields(section,row?.meta||{},key);
    $('headline').hidden=$('resources').hidden=title.disabled=!!key;
    $('text-tip').hidden=!key;
    $('text-tip').textContent=key.endsWith('-link')?'请在正文中填写完整的 https:// 主页地址。公开后替换原链接。':'公开后替换页面对应文字。转为私密后，访客将看到原版文字。';
    title.value=row?.title||(key?slots[section][key]:'');
    body.value=row?.body||'';body.required=!!key;
    body.maxLength=key?600:50000;
    link.value=row?.link||'';
    level.value=row?state(row):'private';
    attachments=row?.attachments||[];pending=[];files.value='';
    renderFiles();renderList();
    body.readOnly=false;
    if(key&&!row){
      body.readOnly=true;
      try{
        if(!templates.has(section)){
          const response=await fetch(section+'.html',{signal});
          if(!response.ok)throw Error();
          const template=document.createElement('template');
          template.innerHTML=await response.text();
          templates.set(section,template.content);
        }
        if(seq===version)body.value=key.endsWith('-link')?templates.get(section).querySelector('[data-account="'+key+'"]').href:templates.get(section).querySelector('[data-editable="'+key+'"]').textContent;
      }catch{if(seq===version)status.textContent='未能加载原文，可重新选择或手动填写。';}
      finally{if(seq===version)body.readOnly=false;}
    }
  }
  scope.onchange=renderList;search.oninput=renderList;
  filter.onchange=()=>{
    renderList();
    if(panel==='pages'){
      if(!dirty)collection.querySelector('button')?.click();
    }else if(!dirty&&!current)edit(filter.value||'other');
  };
  $('new-post').onclick=()=>{openPanel($('post-panel').hidden?'other':filter.value||'other');if(!title.disabled)title.focus();};
  dest.onchange=()=>{
    if(slot.value||dirty){
      if(!allowChange()){dest.value=current?.section||$('to-page').getAttribute('href').split('.')[0];return;}
    }
    edit(dest.value);
  };
  slot.onchange=()=>{
    const key=slot.value;
    if(!allowChange()){slot.value=current?.slot||'';return;}
    const row=key&&rows.find(r=>r.section===dest.value&&r.slot===key);
    edit(dest.value,row||null,key);
  };
  editor.oninput=e=>{if(e.target!==slot&&e.target!==files&&e.target!==dest)dirty=true;};
  function chooseFiles(batch){
    if(busy||slot.value||!batch.length)return;
    if(attachments.length+pending.length+batch.length>10){status.textContent='每条记录最多 10 个附件。';return;}
    const next=[];
    for(const file of batch){
      const ext=file.name.split('.').at(-1).toLowerCase();
      if(!Object.hasOwn(types,ext)||!file.size||file.size>52428800||file.name.length>220){
        status.textContent='未加入本批附件，请检查格式、文件名和大小。问题文件为 '+file.name;return;
      }
      next.push({file,name:file.name,size:file.size,path:crypto.randomUUID()+'.'+ext,type:types[ext]});
    }
    if(!title.value.trim())title.value=batch[0].name.slice(0,150);
    pending.push(...next);dirty=true;status.textContent='';renderFiles();
  }
  files.onchange=()=>{chooseFiles([...files.files]);files.value='';};
  const drop=files.parentElement;
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('dragging');};
  drop.ondragleave=()=>drop.classList.remove('dragging');
  drop.ondrop=e=>{
    e.preventDefault();drop.classList.remove('dragging');
    chooseFiles([...e.dataTransfer.files]);
  };
  editor.onsubmit=async event=>{
    event.preventDefault();
    if(busy||body.readOnly)return;
    if(!isOwner()){expire();return;}
    const section=dest.value, key=slot.value, visible=level.value==='public';
    if(key&&!Object.hasOwn(slots[section]||{},key))return;
    const meta=details(section,key);
    const fallback=section==='life'?meta.date+' · 健身记录':section==='knowledge'?body.value.trim().split('\n')[0].slice(0,80)||link.value.slice(0,80):'';
    const data={section,title:title.value.trim()||fallback,body:body.value,link:link.value.trim(),visible};
    if(key.endsWith('-link')&&!validUrl(data.body.trim())){status.textContent='请填写有效的主页网址。';return;}
    if(key.endsWith('-link'))data.body=data.body.trim();
    if(!data.title||(key&&!data.body.trim())){status.textContent='请填写有效的标题或页面文字。';return;}
    if(data.link&&!validUrl(data.link)){status.textContent='请填写以 https:// 或 http:// 开头的完整网址。';return;}
    if(data.link)data.link=new URL(data.link).href;
    data.body=prefix+JSON.stringify({meta,text:data.body});
    if(data.body.length>50000){status.textContent='内容太长，请缩短文字或简化涂鸦。';return;}
    if(visible&&!confirm('确认公开到「'+sections[section]+'」？任何访客都能看到正文、链接和全部附件，并可下载保存。'))return;
    lock(true);
    try{
      for(const [i,item] of pending.entries()){
        if(item.sent)continue;
        status.textContent='正在上传 '+(i+1)+' / '+pending.length+' · '+item.name;
        await request('/storage/v1/object/forest-files/'+item.path,{method:'POST',body:item.file,signal,
          headers:{'Content-Type':item.type,'cache-control':'0'}});
        item.sent=true;
      }
      data.attachments=attachments.concat(pending.map(({path,name,size})=>({path,name,size})));
      status.textContent='保存中…';
      const query=current?'?id=eq.'+current.id+'&revision=eq.'+current.revision:'';
      const options=current?json('PATCH',data):json('POST',{...data,id:draftId,slot:key||null});
      const [responseRow]=await (await request(posts+query,{...options,signal})).json();
      const saved=responseRow&&decode(responseRow);
      if(!saved)throw Error('另一台设备已修改此记录。请先复制未保存的文字，再刷新核对。');
      if(signal.aborted)return;
      rows=[saved,...rows.filter(r=>r.id!==saved.id)];
      if(filter.value)filter.value=section;
      search.value='';scope.value='';edit(section,saved);
      status.textContent=visible?'已公开，可通过「查看栏目」核对。':'已保存，仅站主登录后可见。';
    }catch(error){
      if(signal.aborted)return;
      dirty=true;
      status.textContent=error.message+' 已保留本次编辑，请核对后再试。';
      if(error.status===401)expire();
    }finally{lock(false);}
  };
  async function load(){
    if(!allowChange())return;
    lock(true);status.textContent='读取云端内容…';
    try{
      rows=await readRows(signal);
      if(!signal.aborted)openPanel(panel,null,true);
    }catch(error){
      if(!signal.aborted){$('post-panel').hidden=false;edit('other');status.textContent=error.message+' 请点击刷新。';if(error.status===401)expire();}
    }finally{lock(false);}
  }
  $('desk-sync').onclick=load;
  function show(auth){
    gate.hidden=auth;workspace.hidden=exit.hidden=!auth;
    if(!auth){$('overview').hidden=$('post-panel').hidden=$('archive').hidden=mapHost.hidden=true;}
    message.textContent='';
  }
  function expire(){
    revision++;closeMap();logoutOwner();show(false);
    message.textContent='登录已过期，重新登录后可继续编辑。';
    window.scrollTo(0,0);
  }
  exit.onclick=()=>{
    if(!allowChange())return;
    revision++;closeMap();logoutOwner();rows=[];search.value='';filter.value=selected;panel='overview';
    for(const id of ['old-list','recent','metrics'])$(id).replaceChildren();
    $('local-export').onclick=null;
    edit(selected||'life');show(false);
  };
  window.addEventListener('studio-expired',expire,{signal});
  login.onsubmit=async e=>{
    e.preventDefault();
    const submit=login.querySelector('button');
    submit.disabled=true;message.textContent='验证中…';
    try{
      await loginOwner({email:$('desk-email').value.trim(),password:$('desk-password').value},signal);
      if(signal.aborted)return;
      login.reset();show(true);
      if(!dirty)await load();else $('post-panel').hidden=false;
    }catch{message.textContent='无法验证站主，请检查邮箱、密码和网络。';}
    finally{submit.disabled=false;login.querySelector('input[type=password]').value='';}
  };
  login.querySelector('button').disabled=false;
  show(isOwner());
  if(isOwner())load();
  const timer=setInterval(()=>{if(!busy&&!gate.hidden&&!isOwner())expire();},15000);
  signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
}
