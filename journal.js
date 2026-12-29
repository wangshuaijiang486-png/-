import {dateKey} from './knowledge.js?v=studio2';
const safeInk=s=>/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s||'');
export function calendarView(root,rows,selected,onPick){
  const today=dateKey(new Date()),pad=n=>String(n).padStart(2,'0');
  const month=new Date(selected+'T12:00:00'); month.setDate(1);
  const data=rows.filter(r=>r.section==='life'&&!r.slot).map(r=>({...r.meta,title:r.title}));
  const find=s=>root.querySelector(s);
  const add=(parent,tag,text)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  root.innerHTML='<div class="strip"><button type="button" id="prev" aria-label="上一月">←</button><strong id="monthTitle"></strong><button type="button" id="next" aria-label="下一月">→</button></div><div class="month"></div><p id="summary"></p><div class="day-summary"></div>';
  function showDay(day){
    const list=find('.day-summary');list.replaceChildren();
    const matches=data.filter(r=>r.date===day);
    add(list,'small',day+(matches.length?'':' · 暂无公开训练'));
    for(const m of matches)add(list,'p',m.title+' · '+trainingInfo(m));
  }
  function calendar() {
    const year=month.getFullYear(), m=month.getMonth();
    const prefix=year+'-'+pad(m+1)+'-';
    const count=new Set(data.filter(r=>r.date.startsWith(prefix)&&r.done).map(r=>r.date)).size;
    find('#monthTitle').textContent=year+' 年 '+(m+1)+' 月';
    find('#summary').textContent='本月已签到 '+count+' 天 · '+(onPick?'可点日期补记':'点日期查看公开训练');
    const grid=find('.month');
    grid.replaceChildren();
    for(const day of '一二三四五六日') add(grid,'span',day);
    for(let i=0;i<(month.getDay()+6)%7;i++) add(grid,'span','');
    for(let i=1;i<=new Date(year,m+1,0).getDate();i++) {
      const date=prefix+pad(i);
      const entry=data.find(r=>r.date===date&&r.done)||data.find(r=>r.date===date);
      const cell=add(grid,'button','');
      cell.classList.toggle('today',date===today);
      cell.setAttribute('aria-pressed',String(selected===date));
      cell.setAttribute('aria-label',date+(entry?.done?' 已签到':''));
      add(cell,'b',i);
      if(safeInk(entry?.ink)) add(cell,'img','').src=entry.ink;
      else if(entry) add(cell,'em',entry.done?'✓':'·');
      cell.type='button';cell.onclick=()=>{selected=date;calendar();if(onPick)onPick(date);else showDay(date);};
    }
  }

  for(const [id,delta] of [['#prev',-1],['#next',1]])find(id).onclick=()=>{
    month.setMonth(month.getMonth()+delta);calendar();find('.day-summary').replaceChildren();
  };
  calendar();if(!onPick)showDay(selected);
}
export function trainingInfo(m){
  return [m.done?'已签到':'训练记录',m.kg&&m.kg+' kg',m.sets&&m.sets+' 组',m.reps&&'每组 '+m.reps+' 次',m.mins&&m.mins+' 分钟'].filter(Boolean).join(' · ');
}
export function sketch(root,change){
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d');
  const check=root.querySelector('#check');
  let ink='',version=0;
  function reset(value){
    const id=++version;
    ink=safeInk(value)?value:'';
    ctx.clearRect(0,0,680,340);
    if(ink){
      const img=new Image();
      img.onload=()=>{if(id===version)ctx.drawImage(img,0,0,680,340);};
      img.src=ink;
    }
  }
  check.onclick=()=>{check.setAttribute('aria-pressed',String(check.getAttribute('aria-pressed')!=='true'));change();};
  root.querySelector('#clearInk').onclick=()=>{reset('');change();};
  ctx.strokeStyle='#26714e';ctx.lineWidth=12;ctx.lineCap='round';
  function point(e){
    const b=canvas.getBoundingClientRect();
    return [(e.clientX-b.left)*680/b.width,(e.clientY-b.top)*340/b.height];
  }
  canvas.onpointerdown=e=>{
    version++;canvas.setPointerCapture(e.pointerId);
    ctx.beginPath();ctx.moveTo(...point(e));ctx.lineTo(...point(e));ctx.stroke();change();
  };
  canvas.onpointermove=e=>{
    if(canvas.hasPointerCapture(e.pointerId)){ctx.lineTo(...point(e));ctx.stroke();}
  };
  canvas.onpointerup=canvas.onpointercancel=()=>{ink=canvas.toDataURL('image/webp',.76);};
  return {
    fill(m){reset(m.ink);check.setAttribute('aria-pressed',String(m.done??true));},
    read(){return {ink,done:check.getAttribute('aria-pressed')==='true'};}
  };
}
