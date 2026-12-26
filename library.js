window.mountLocalLibrary = function ({paths,trail,topic,link,query,add,$}) {
if (location.protocol === 'file:') {
  const catalog = document.createElement('script');
  catalog.src = '../neurology-local.js';
  catalog.onload = showLibrary;
  catalog.onerror = () => {
    document.querySelector('[role=status]').textContent = '未找到本机资料目录，请检查上级文件夹中的 neurology-local.js。';
  };
  document.head.append(catalog);
}

function showLibrary() {
  const area = document.createElement('section');
  document.querySelector('#topics').after(area);
  const files = window.studyLibrary;
  const chapters = ['神经病学绪论','感觉系统与反射','颅内压增高','大脑','运动系统','运动系统损害表现及定位','缺血性脑血管病'];
  const numbers = ['01','02','03','05','06-1','06-2','09'];
  if (!query && (!trail.length || topic === '神经病学')) {
    add(area,'h2','神经内科 · 本机资料');
    add(area,'p','共 '+files.length+' 份，含 '+files.filter(f=>f.kind==='历史修订版本').length+' 份历史版本');
    const grid = add(area,'div','');
    grid.className = 'library-grid';
    for (const name of [...chapters,'神经病学','脑神经课程','脑出血乳酰化研究','医疗政策文件']) {
      const count = files.filter(f=>f.topic===name && f.kind!=='历史修订版本').length;
      if(!count) continue;
      const i = chapters.indexOf(name);
      const label = name === '神经病学' ? '专业教材' : name;
      const a = link(grid,name,i<0 ? label : numbers[i]+'  '+label);
      add(a,'small',count+' 份 ↗');
    }
    if(!trail.length) return;
  }
  const index = chapters.indexOf(topic);
  if (!query && index >= 0) {
    const nav = add(area,'nav','');
    if(index>0) link(nav,chapters[index-1],'← '+chapters[index-1]);
    link(nav,'神经病学','章节目录');
    if(index<chapters.length-1) link(nav,chapters[index+1],chapters[index+1]+' →');
  }
  const selected = files.filter(file => {
    if(query) return [file.topic,file.kind,file.name].join(' ').toLowerCase().includes(query.toLowerCase());
    return file.topic === topic;
  });
  if (!selected.length) {
    if(query) add(area,'p','未找到匹配的本机资料。');
    return;
  }
  add(area,'h2','本机资料 · '+selected.length+' 份');
  add(area,'p','PDF 可在新标签页阅读。Word 和课件由浏览器下载或交给本机应用打开。');
  const groups = ['精读学习讲义','手机阅读版','原始教学课件','配套课件','专业教材','课程录音与转录','科研文献与汇报','医疗政策文件','历史修订版本'];
  for (const group of groups) {
    const items = selected.filter(file => file.kind === group);
    if (!items.length) continue;
    const panel = add(area,'details','');
    panel.open = group !== '历史修订版本';
    add(panel,'summary',group+' · '+items.length);
    for (const item of items) {
      const row = add(panel,'div','');
      const a = add(row,'a',item.name+' ↗');
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if(query) link(row,item.topic,'查看章节');
      else {
        const chosen = $('#source').value;
        setSource(item.name);
        setSource(chosen);
        const record = add(row,'button','随手记');
        record.onclick = () => {
          if($('#source').value && $('#source').value!==item.name && ($('#bodytext').value || $('#page').value)) {
            if(!confirm('保留当前内容，改为关联这份资料？')) return;
          }
          setSource(item.name);
          saveDraft();
          $('#editor').scrollIntoView();
          $('#page').focus();
        };
      }
    }
  }
}

};