window.mountJournal = function ({paths,trail,topic,link}) {
  function add(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }
  const root = document.querySelector('.journal');
  const fitness = root.dataset.mode === 'fitness';
  const find = s => root.querySelector(s);
  const key = 'forest-journal-v1-'+root.dataset.mode;
  const pad = n => String(n).padStart(2,'0');
  const now = new Date();
  const today = [now.getFullYear(),pad(now.getMonth()+1),pad(now.getDate())].join('-');
  let month = new Date(now.getFullYear(),now.getMonth(),1);
  let selected = today;
  let editing = null;
  let changed = false;
  let ink = '';
  let data;
  try {
    data = JSON.parse(localStorage.getItem(key)||'[]');
    if(!Array.isArray(data)) throw Error();
  } catch {
    root.textContent='浏览器存储不可用，请先检查本机数据。';
    return;
  }
  root.innerHTML = `
    <div class="strip"><h2>${fitness?'健身签到簿':'学习资料夹'}</h2>
    <button class="primary" id="newRecord">${fitness?'＋ 记今天':'＋ 添加资料'}</button></div>
    ${fitness?`<div class="strip"><button id="prev" aria-label="上一月">←</button><strong id="monthTitle"></strong><button id="next" aria-label="下一月">→</button></div>
    <div class="month"></div><p id="summary"></p>`:
    '<input id="filter" type="search" aria-label="查找学习资料" placeholder="按名称、章节、网址或批注查找">'}
    <div id="records"></div>
    <form hidden>
      <strong id="recordTitle"></strong>
      ${fitness?`<div class="tools"><button type="button" id="check">✓ 签到</button><button type="button" id="clearInk">清除涂鸦</button></div>
      <canvas width="680" height="340" aria-label="用手指或鼠标绘制签到标记"></canvas>`:
      '<label>所属章节<select id="folder"></select></label>'}
      <input id="label" aria-label="名称" placeholder="${fitness?'训练项目，如慢跑 30 分钟':'资料名称，可留空'}">
      <input id="address" aria-label="资料链接" placeholder="粘贴网址或本机文件路径${fitness?'（选填）':''}">
      <textarea id="memo" rows="3" aria-label="批注" placeholder="${fitness?'重量、组数、感受或下次目标':'随手批注，如第 12 页需要再看'}"></textarea>
      <div class="tools"><button class="primary">保存记录</button><button type="button" id="cancel">取消</button></div>
    </form>
    <div class="strip"><small>仅保存在此浏览器 · 本机路径仅限本地网页使用</small><button id="exportRecords">导出记录</button></div>
    <div role="status"></div>`;
  const form = find('form');
  const status = find('[role=status]');
  const canvas = find('canvas');
  const ctx = canvas?.getContext('2d');
  if(!fitness) {
    for(const [name,path] of paths) find('#folder').add(new Option(path.join(' / '),name));
  }
  function address(raw) {
    if(!raw) return '';
    if(/^[a-z]:[\\/]/i.test(raw)) raw='file:///'+raw.replaceAll('\\','/').split('/').map((part,i)=>i?encodeURIComponent(part):part).join('/');
    const url = new URL(raw);
    if(['https:','http:'].includes(url.protocol) || (location.protocol==='file:' && url.protocol==='file:' && !url.host)) return url.href;
    throw Error();
  }
  function discardOK() {
    return !changed || confirm('放弃本次尚未保存的修改？');
  }
  function openEntry(entry) {
    if(!discardOK()) return;
    editing=entry;
    changed=false;
    form.hidden=false;
    find('#recordTitle').textContent=fitness?selected+' · 健身记录':entry?'修改资料':'添加学习资料';
    find('#label').value=entry?.label||'';
    find('#address').value=entry?.url||'';
    find('#memo').value=entry?.memo||'';
    if(fitness) {
      ink=entry?.ink||'';
      ctx.clearRect(0,0,680,340);
      if(ink) {
        const image=new Image();
        image.onload=()=>{if(ink===image.src) ctx.drawImage(image,0,0);};
        image.src=ink;
      }
      find('#check').setAttribute('aria-pressed',String(entry?.done??true));
    } else {
      find('#folder').value=entry?.folder || (trail.length?topic:'神经病学');
    }
    form.scrollIntoView({block:'nearest'});
    if(!fitness) find('#address').focus();
  }
  function calendar() {
    const year=month.getFullYear(), m=month.getMonth();
    const prefix=year+'-'+pad(m+1)+'-';
    const count=data.filter(r=>r.date.startsWith(prefix)&&r.done).length;
    find('#monthTitle').textContent=year+' 年 '+(m+1)+' 月';
    find('#summary').textContent='本月已签到 '+count+' 天 · 点日期补记，可在画板上涂鸦';
    const grid=find('.month');
    grid.replaceChildren();
    for(const day of '一二三四五六日') add(grid,'span',day);
    for(let i=0;i<(month.getDay()+6)%7;i++) add(grid,'span','');
    for(let i=1;i<=new Date(year,m+1,0).getDate();i++) {
      const date=prefix+pad(i);
      const entry=data.find(r=>r.date===date);
      const cell=add(grid,'button','');
      cell.classList.toggle('today',date===today);
      cell.setAttribute('aria-pressed',String(selected===date));
      cell.setAttribute('aria-label',date+(entry?.done?' 已签到':''));
      add(cell,'b',i);
      if(entry?.ink) add(cell,'img','').src=entry.ink;
      else if(entry) add(cell,'em',entry.done?'✓':'·');
      cell.onclick=()=>choose(date);
    }
  }
  function choose(date) {
    if(!discardOK()) return;
    changed=false;
    selected=date;
    month=new Date(date+'T12:00:00');
    month.setDate(1);
    draw();
    openEntry(data.find(r=>r.date===date));
  }
  function draw() {
    const list=find('#records');
    list.replaceChildren();
    if(fitness) calendar();
    const term=find('#filter')?.value.trim().toLowerCase();
    const results=data.filter(r=>{
      if(fitness) return r.date===selected;
      const path=paths.get(r.folder)||[r.folder];
      if(term) return [...path,r.label,r.url,r.memo].join(' ').toLowerCase().includes(term);
      return !trail.length || path.includes(topic);
    });
    if(!results.length) add(list,'p',fitness?selected+' · 尚未记录':term?'没有匹配资料':'可以添加课程、文献或视频链接，配上一句批注。');
    for(const r of results) {
      const row=add(list,'div','');
      row.className='entry';
      if(!fitness) link(row,r.folder,r.folder+' · ');
      else add(row,'strong',r.date+' · '+(r.done?'已签到':'未签到')+' ');
      if(r.url) {
        const a=add(row,'a',r.label||r.url);
        a.href=address(r.url);
        a.target='_blank';
        a.rel='noopener noreferrer';
      } else add(row,'span',r.label);
      add(row,'button','编辑').onclick=()=>openEntry(r);
      if(r.memo) add(row,'p',r.memo);
    }
  }
  if(fitness) {
    for(const [id,delta] of [['#prev',-1],['#next',1]]) find(id).onclick=()=>{
      if(!discardOK()) return;
      changed=false;
      form.hidden=true;
      month.setMonth(month.getMonth()+delta);
      selected=month.getFullYear()+'-'+pad(month.getMonth()+1)+'-01';
      draw();
    };
    find('#check').onclick=e=>{
      changed=true;
      e.target.setAttribute('aria-pressed',String(e.target.getAttribute('aria-pressed')!=='true'));
    };
    find('#clearInk').onclick=()=>{
      ctx.clearRect(0,0,680,340);
      ink='';
      changed=true;
    };
    ctx.strokeStyle='#26714e';
    ctx.lineWidth=12;
    ctx.lineCap='round';
    function point(e) {
      const box=canvas.getBoundingClientRect();
      return [(e.clientX-box.left)*680/box.width,(e.clientY-box.top)*340/box.height];
    }
    canvas.onpointerdown=e=>{
      canvas.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(...point(e));
      ctx.lineTo(...point(e));
      ctx.stroke();
      changed=true;
    };
    canvas.onpointermove=e=>{
      if(!canvas.hasPointerCapture(e.pointerId)) return;
      ctx.lineTo(...point(e));
      ctx.stroke();
    };
    canvas.onpointerup=canvas.onpointercancel=()=>{ink=canvas.toDataURL();};
  } else find('#filter').oninput=draw;
  find('#newRecord').onclick=()=>fitness?choose(today):openEntry(null);
  find('#cancel').onclick=()=>{if(discardOK()){form.hidden=true;changed=false;}};
  form.oninput=()=>changed=true;
  window.journalDirty = () => changed;
  form.onsubmit=e=>{
    e.preventDefault();
    const label=find('#label').value.trim(),memo=find('#memo').value.trim();
    let url;
    try {
      url=address(find('#address').value.trim());
      if(!fitness&&!url) throw Error();
    } catch {return alert('请填写完整的 http、https 网址或本机文件路径。');}
    const record={label,memo,url};
    if(fitness) Object.assign(record,{date:selected,ink,done:find('#check').getAttribute('aria-pressed')==='true'});
    else record.folder=find('#folder').value;
    const next=[record,...data.filter(r=>r!==editing)];
    try {
      if((localStorage.getItem(key)||'[]')!==JSON.stringify(data)) return alert('其他页面已修改记录，请复制当前内容后刷新。');
      localStorage.setItem(key,JSON.stringify(next));
    } catch {return alert('存储空间不足或不可用，请先复制内容并导出记录。');}
    data=next;
    changed=false;
    form.hidden=true;
    if(!fitness) find('#filter').value=record.folder && trail.length && !paths.get(record.folder).includes(topic)?record.label||record.url:'';
    draw();
    status.textContent='已保存到本机 · '+(fitness?selected:record.folder);
    root.scrollIntoView({block:'nearest'});
  };
  find('#exportRecords').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.download=(fitness?'健身签到':'学习链接')+'-'+today+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  draw();
};
