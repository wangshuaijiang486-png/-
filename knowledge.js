window.mountKnowledge = function () {
const $ = selector => document.querySelector(selector);
const sections = {
  专业知识: ['神经解剖学','神经病学','疾病诊疗'],
  临床笔记: ['神经查体','病例分析','辅助检查','脑神经课程','医疗政策文件'],
  科研实验: ['实验方案','数据分析','R语言','脑出血乳酰化研究'],
  文献阅读: ['文献翻译','精读笔记','研究进展'],
  学习日志: ['每日记录','学习计划','阶段总结'],
  复习与题库: ['知识卡片','错题整理','自我测试'],
  神经病学: ['癫痫','脑血管病','脑炎','神经病学绪论','感觉系统与反射','颅内压增高','大脑','运动系统','运动系统损害表现及定位'],
  脑血管病: ['缺血性脑血管病']
};
const paths = new Map();
function register(name, parents) {
  paths.set(name, [...parents,name]);
  for (const child of sections[name] || []) register(child,paths.get(name));
}
Object.keys(sections).slice(0,6).forEach(name => register(name,[]));
const params = new URLSearchParams(location.search);
const topic = params.get('topic');
const trail = paths.get(topic) || [];
const query = (params.get('q') || '').trim();
const key = 'knowledge-forest-notes-v1';
let notes = [];
let available = true;
try {
  notes = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(notes)) throw Error();
} catch {
  available = false;
  notes = [];
  $('[role=status]').textContent = '无法读取本地笔记，已暂停保存。';
  $('#editor button').disabled = true;
  $('#backup').disabled = true;
}
function add(parent,tag,text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
function link(parent,name,label) {
  const a = add(parent,'a',label);
  a.href = 'knowledge.html?topic=' + encodeURIComponent(name);
  return a;
}
function card(name,description) {
  const a = link($('#topics'),name,'');
  a.className = 'card';
  add(a,'span','↗');
  add(a,'strong',name);
  add(a,'p',description);
}
const dateKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function activity() {
  $('#activity').hidden = false;
  const days = new Set(notes.flatMap(n => n.days));
  const today = new Date();
  function offset(i) {
    return dateKey(new Date(today.getFullYear(),today.getMonth(),today.getDate()+i));
  }
  let streak = 0;
  while (days.has(offset(-streak))) streak++;
  const papers = notes.filter(n => paths.get(n.topic)[0] === '文献阅读').length;
  for (const text of ['学习笔记 '+notes.length,'文献笔记 '+papers,'连续学习 '+streak+' 天']) add($('#stats'),'strong',text);
  for(let i=-167;i<=0;i++) {
    const cell = add($('#heat'),'i','');
    cell.title = offset(i);
    cell.classList.toggle('active',days.has(cell.title));
  }
}
function render() {
  for (const id of ['#entries','#stats','#heat','#topics']) $(id).replaceChildren();
  if (!query && !trail.length) {
    for (const name of Object.keys(sections).slice(0,6)) card(name,sections[name].slice(0,3).join(' · '));
    activity();
    return;
  }
  $('#notes').hidden = false;
  $('#editor').hidden = !!query;
  const matches = text => text.toLowerCase().includes(query.toLowerCase());
  if (query) {
    for (const [name,path] of paths) if(matches(name)) card(name,path.join(' / '));
  } else {
    for (const name of sections[topic] || []) card(name,sections[name]?.join(' · ') || '查看笔记');
  }
  const list = notes.filter(n => query ? matches([n.title,n.tags,n.body,n.source,n.page,n.review?"待复习":"",...paths.get(n.topic)].join(' ')) : n.topic === topic);
  if(!list.length) add($('#entries'),'p',query ? '没有匹配的笔记。' : '这里还没有笔记。');
  for(const n of list) {
    const item = add($('#entries'),'article','');
    link(item,n.topic,paths.get(n.topic).join(' / '));
    add(item,'h3',n.title);
    add(item,'small',n.days.at(-1)+'  '+n.tags);
    if(n.source || n.page || n.review) add(item,'p',[n.review?'待复习':'',n.source,n.page].filter(Boolean).join(' · '));
    if(n.body!==n.title) add(item,'p',n.body);
    if(!query) {
      add(item,'button','编辑').onclick = () => {
        if((dirty || editing || $('#tags').value || $('#review').checked || $('#bodytext').value || $('#subject').value || $('#page').value) && !confirm('放弃编辑框中未保存的内容？')) return;
        editing = n;
        setSource(n.source || '');
        $('#page').value=n.page || '';
        $('#review').checked=!!n.review;
        $('#subject').value = n.title;
        $('#tags').value = n.tags;
        $('#bodytext').value = n.body;
        $('#editor h3').textContent = '修改笔记';
        saveDraft();
        $('#subject').focus();
      };
    }
  }
}
let editing = null;
let dirty = false;
const draftKey = key + ':draft:' + topic;
function setSource(name) {
  const select = $('#source');
  if(name && !Array.from(select.options).some(o=>o.value===name)) select.add(new Option(name,name));
  select.value = name;
}
function fields() {
  return {title:$('#subject').value.trim(),tags:$('#tags').value,body:$('#bodytext').value,
    source:$('#source').value,page:$('#page').value.trim(),review:$('#review').checked};
}
function saveDraft() {
  dirty = true;
  try {
    localStorage.setItem(draftKey,JSON.stringify({...fields(),title:$("#subject").value,page:$("#page").value,original:editing}));
    $('#draftState').textContent='草稿已保存到本机';
    dirty = false;
  } catch { $('#draftState').textContent='草稿保存失败，请复制内容'; }
}
$('#editor').oninput = saveDraft;
$('#editor').onkeydown = e => {
  if((e.ctrlKey || e.metaKey) && e.key==='Enter') {
    e.preventDefault();
    $('#editor').requestSubmit();
  }
};
window.noteDirty = () => dirty;
$('#editor').onreset = e => {
  if(e.isTrusted && $('#bodytext').value && !confirm('清空当前草稿？')) {e.preventDefault();return;}
  try {localStorage.removeItem(draftKey);} catch {}
  $('#draftState').textContent='';
  editing = null;
  dirty = false;
  $('#editor h3').textContent = '写一篇笔记';
};
$('#editor').onsubmit = e => {
  e.preventDefault();
  if(!available || !trail.length || !$('#bodytext').value.trim()) return;
  const note = {topic,...fields(),title:fields().title || fields().body.trim().split(/\r?\n/)[0].slice(0,60),
    days:[...new Set([...(editing?.days || []),dateKey(new Date())])]};
  const next = [note,...notes.filter(n => n!==editing)];
  try {
    if((localStorage.getItem(key)||'[]')!==JSON.stringify(notes)) return alert('其他页面已更新笔记，请先复制草稿再刷新。');
    localStorage.setItem(key,JSON.stringify(next));
  } catch { return alert('保存失败，请先复制草稿并检查浏览器存储空间。'); }
  notes = next;
  $('#bodytext').value='';
  $('#editor').reset();
  render();
  $('#entries').scrollIntoView();
};
$('#backup').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(notes,null,2)],{type:'application/json'}));
  a.download = '知识森林-'+dateKey(new Date())+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
$('#search').onsubmit = e => {
  e.preventDefault();
  window.openForestPage('knowledge.html?q='+encodeURIComponent($('#search input').value.trim()));
};
if(query || trail.length) {
  add($('nav'),'a','学习空间').href='knowledge.html';
  for(const name of trail.slice(0,-1)) link($('nav'),name,' / '+name);
  $('h1').textContent = query ? '搜索结果' : topic;
  $('#search input').value = query;
  document.title = $('h1').textContent+' · 知识森林';
}
render();

if(available && trail.length && !query) {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey));
    if(draft) {
      editing = notes.find(n=>JSON.stringify(n)===JSON.stringify(draft.original)) || null;
      for(const id of ['subject','tags','bodytext','page']) $('#'+id).value=draft[({subject:'title',bodytext:'body'})[id] || id] || '';
      $('#review').checked=!!draft.review;
      setSource(draft.source);
      $('#editor h3').textContent=editing?'修改笔记':'写一篇笔记';
      $('#draftState').textContent='已恢复本章草稿';
    }
  } catch { $('#draftState').textContent='无法恢复草稿'; }
}

return {paths,trail,topic,link,query,add,$};
};
