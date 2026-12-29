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
export const paths = new Map();
function register(name, parents) {
  paths.set(name, [...parents,name]);
  for (const child of sections[name] || []) register(child,paths.get(name));
}
Object.keys(sections).slice(0,6).forEach(name => register(name,[]));

const add=(parent,tag,text)=>{
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
};
export function browseStudy(entries){
  const params=new URLSearchParams(location.search);
  const trail=paths.get(params.get('topic'))||[];
  const query=(params.get('q')||'').trim();
  const topic=trail.at(-1);
  const matches=s=>s.toLowerCase().includes(query.toLowerCase());
  const by=id=>document.getElementById(id);
  const nav=document.querySelector('main nav');
  nav.replaceChildren();by('topics').replaceChildren();
  const link=(parent,name,label)=>{const a=add(parent,'a',label);a.href='knowledge.html'+(name?'?topic='+encodeURIComponent(name):'');return a;};
  const form=by('search');
  form.onsubmit=e=>{e.preventDefault();window.openForestPage('knowledge.html?q='+encodeURIComponent(form.querySelector('input').value.trim()));};
  if(query||topic){
    link(nav,'','学习空间');
    for(const name of trail.slice(0,-1))link(nav,name,' / '+name);
    document.querySelector('h1').textContent=query?'搜索结果':topic;
    if(document.activeElement!==form.querySelector('input'))form.querySelector('input').value=query;
    document.title=document.querySelector('h1').textContent+' · 知识森林';
  }
  const options=query?[...paths.keys()].filter(matches):topic?sections[topic]||[]:Object.keys(sections).slice(0,6);
  for(const name of options){
    const card=link(by('topics'),name,'');card.className='card';
    add(card,'span','↗');add(card,'strong',name);
    const count=entries.filter(r=>paths.get(r.meta.topic)?.includes(name)).length;
    add(card,'p',sections[name]?.slice(0,3).join(' · ')||count+' 条公开记录');
  }
  by('activity').hidden=!!(query||topic);
  const days=new Set(entries.flatMap(r=>r.meta.days||[r.meta.date]));
  const now=new Date();
  const day=i=>dateKey(new Date(now.getFullYear(),now.getMonth(),now.getDate()+i));
  let streak=0;
  while(days.has(day(-streak)))streak++;
  by('stats').replaceChildren();by('heat').replaceChildren();
  for(const text of ['公开记录 '+entries.length,'文献阅读 '+entries.filter(r=>paths.get(r.meta.topic)?.[0]==='文献阅读').length,'连续学习 '+streak+' 天'])add(by('stats'),'strong',text);
  for(let i=-167;i<=0;i++){
    const cell=add(by('heat'),'i','');
    cell.title=day(i);cell.classList.toggle('active',days.has(cell.title));
  }
  return entries.filter(r=>{
    const path=paths.get(r.meta.topic)||[];
    if(query)return matches([r.title,r.body,r.link,...path,...Object.values(r.meta),...r.attachments.map(f=>f.name)].join(' '));
    return !topic||path.includes(topic);
  });
}
export const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
