import {request,json,loginOwner,logoutOwner,isOwner} from './album-cloud.js?v=desk1';

const sections={life:'林间步履',knowledge:'神经漫游',games:'人间游乐场',other:'拾叶集',
  home:'森林主页',index:'欢迎页',about:'个人介绍',projects:'兴趣项目',contact:'联系方式',messages:'留言树屋'};
const slots={
  home:{'cover-intro':'主页简介'},
  about:{'about-name':'昵称','about-bio':'自我介绍','about-tag-1':'标签一','about-tag-2':'标签二','about-tag-3':'标签三',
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
  return rows.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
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
function mountPage(signal,section,saved) {
  const feed=make('div',null,'desk-feed');
  const access=make('a',section==='home'?'站主后台 →':'管理本栏 →','desk-access');
  access.href='admin.html?section='+section;
  const host=document.querySelector('main')||document.querySelector('.entry-card');
  host.append(feed,access);
  const fields=[...document.querySelectorAll('[data-editable]')];
  const original=new Map(fields.map(node=>[node,node.textContent]));
  const touched=new Set();
  fields.forEach(node=>node.addEventListener('input',()=>touched.add(node),{signal}));
  let loading=false;
  async function refresh(){
    if(loading)return;
    loading=true;
    try {
      const rows=await readRows(signal,section);
      if(signal.aborted)return;
      for(const node of fields) {
        const slot=node.dataset.editable;
        if(typeof saved?.[slot]!=='string'&&!touched.has(node)&&node!==document.activeElement)
          node.textContent=rows.find(r=>r.slot===slot)?.body??original.get(node);
      }
      feed.replaceChildren();
      const entries=rows.filter(row=>!row.slot&&row.visible);
      if(section==='other')document.querySelectorAll('#other .empty').forEach(n=>n.hidden=!!entries.length);
      if(section==='games'){
        const intro=document.querySelector('.pastimes section:first-child p');
        if(intro)intro.textContent=entries.length?'本栏已更新，向下查看记录。':'还在等第一篇冒险故事。';
      }
      if(entries.length)feed.append(make('h2',sections[section]+' · 新近记录'));
      for(const row of entries){
        const item=make('article');
        item.append(make('small',new Date(row.updated_at).toLocaleDateString('zh-CN')),make('h3',row.title));
        if(row.body)item.append(make('p',row.body));
        if(validUrl(row.link)){
          const link=make('a','打开链接 ↗');
          link.href=row.link; link.target='_blank';link.rel='noopener noreferrer';
          item.append(link);
        }
        for(const file of row.attachments)item.append(downloadButton(file,signal,true));
        feed.append(item);
      }
    }catch{
      if(!signal.aborted) {
        const retry=make('button','云端内容载入失败，点此重试','desk-file');
        retry.onclick=refresh;
        feed.replaceChildren(retry);
      }
    }finally{loading=false;}
  }
  refresh();
  window.addEventListener('focus',refresh,{signal});
}
export function mount(signal,saved) {
  const section=location.pathname.split('/').pop().replace(/\.html$/,'')||'index';
  if(section==='admin')mountDesk(signal);
  else if(Object.hasOwn(sections,section))mountPage(signal,section,saved);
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
    busy=value;
    for(const node of [$('post-fields'),filter,exit,$('new-post'),$('desk-sync')])node.disabled=value;
  }
  function renderList(){
    const q=search.value.trim().toLowerCase();
    collection.replaceChildren();
    for(const o of filter.options){
      const count=o.value?rows.filter(r=>r.section===o.value).length:rows.length;
      o.textContent=(sections[o.value]||'所有栏目')+' · '+count;
    }
    for(const row of rows){
      if(filter.value&&row.section!==filter.value)continue;
      if(![row.title,row.body,row.link,...row.attachments.map(a=>a.name)].join(' ').toLowerCase().includes(q))continue;
      const button=make('button');
      button.setAttribute('aria-pressed',String(current?.id===row.id));
      const info=sections[row.section]+' · '+(row.visible?'公开':'私密')+(row.attachments.length?' · '+row.attachments.length+' 个附件':'');
      button.append(make('strong',row.title),make('small',info));
      button.onclick=()=>{if(allowChange())edit(row.section,row);};
      collection.append(button);
    }
    if(!collection.childElementCount)collection.append(make('p',q?'没有匹配的记录。':'还没有内容，在编辑区写下第一条吧。'));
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
    slot.disabled=!!row;
    dest.disabled=!!key;
    $('headline').hidden=$('resources').hidden=title.disabled=!!key;
    $('text-tip').hidden=!key;
    title.value=row?.title||(key?slots[section][key]:'');
    body.value=row?.body||'';body.required=!!key;
    body.maxLength=key?600:50000;
    link.value=row?.link||'';
    level.value=row?.visible?'public':'private';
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
        if(seq===version)body.value=templates.get(section).querySelector('[data-editable="'+key+'"]').textContent;
      }catch{if(seq===version)status.textContent='未能加载原文，可重新选择或手动填写。';}
      finally{if(seq===version)body.readOnly=false;}
    }
  }
  search.oninput=renderList;
  filter.onchange=()=>{renderList();if(!dirty&&!current)edit(filter.value||'life');};
  $('new-post').onclick=()=>{if(allowChange()){edit(filter.value||'life');title.focus();}};
  dest.onchange=()=>{setSection(dest.value);if(current)dirty=true;};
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
    const data={section,title:title.value.trim(),body:body.value,link:link.value.trim(),visible};
    if(!data.title||(key&&!data.body.trim())){status.textContent='请填写有效的标题或页面文字。';return;}
    if(data.link&&!validUrl(data.link)){status.textContent='请填写以 https:// 或 http:// 开头的完整网址。';return;}
    if(data.link)data.link=new URL(data.link).href;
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
      const [saved]=await (await request(posts+query,{...options,signal})).json();
      if(!saved)throw Error('另一台设备已修改此记录。请先复制未保存的文字，再刷新核对。');
      if(signal.aborted)return;
      rows=[saved,...rows.filter(r=>r.id!==saved.id)];
      if(filter.value)filter.value=section;
      search.value='';edit(section,saved);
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
      if(!signal.aborted)edit(filter.value||'life');
    }catch(error){
      if(!signal.aborted){status.textContent=error.message+' 请点击刷新。';if(error.status===401)expire();}
    }finally{lock(false);}
  }
  $('desk-sync').onclick=load;
  function show(auth){
    gate.hidden=auth;workspace.hidden=exit.hidden=!auth;
    message.textContent='';
  }
  function expire(){
    logoutOwner();show(false);
    message.textContent='登录已过期，重新登录后可继续编辑。';
    window.scrollTo(0,0);
  }
  exit.onclick=()=>{
    if(!allowChange())return;
    logoutOwner();rows=[];search.value='';filter.value=selected;
    edit(selected||'life');show(false);
  };
  login.onsubmit=async e=>{
    e.preventDefault();
    const submit=login.querySelector('button');
    submit.disabled=true;message.textContent='验证中…';
    try{
      await loginOwner({email:$('desk-email').value.trim(),password:$('desk-password').value},signal);
      if(signal.aborted)return;
      login.reset();show(true);
      if(!dirty)await load();
    }catch{message.textContent='无法验证站主，请检查邮箱、密码和网络。';}
    finally{submit.disabled=false;login.querySelector('input[type=password]').value='';}
  };
  login.querySelector('button').disabled=false;
  show(isOwner());
  if(isOwner())load();
  const timer=setInterval(()=>{if(!busy&&!gate.hidden&&!isOwner())expire();},15000);
  signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
}
