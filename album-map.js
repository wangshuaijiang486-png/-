(() => {
  let libraryPromise;
  const CHINA_BOUNDS = [[73, 17], [135, 54]];
  const DB_NAME = 'forest-map-album';
  const STORE = 'photos';
  let generation = 0;
  let map = null;
  let mountedNode = null;
  let listeners = null;
  let markers = [];
  let previewMarker = null;
  let searchMarker = null;
  let searchRequest = null;
  let pendingSearchFeature = null;
  let placeIndex = null;
  let placesPromise;
  let slowMapTimer = null;
  let photos = [];
  let cloud = null;
  let editingPhoto = null;
  let loadId = 0;
  let draftIds = new Set();
  let choosingPoint = false;
  let chosenPoint = null;
  let existingImage = '';
  let batch = [];
  let batchBusy = false;
  let offline = true;
  let editingId = null;
  let landRings = [];
  let offlineCenter = null;
  let offlineZoom = 1;
  let onlineLoading = false;
  const searchCache = new Map();
  const provinces = {
    安徽:'合肥 芜湖 蚌埠 淮南 马鞍山 淮北 铜陵 安庆 黄山 滁州 阜阳 宿州 六安 亳州 池州 宣城',
    河南:'郑州 开封 洛阳 平顶山 安阳 鹤壁 新乡 焦作 濮阳 许昌 漯河 三门峡 南阳 商丘 信阳 周口 驻马店 济源',
    浙江:'杭州 宁波 温州 嘉兴 湖州 绍兴 金华 衢州 舟山 台州 丽水',
    江苏:'南京 无锡 徐州 常州 苏州 南通 连云港 淮安 盐城 扬州 镇江 泰州 宿迁',
    山东:'济南 青岛 淄博 枣庄 东营 烟台 潍坊 济宁 泰安 威海 日照 临沂 德州 聊城 滨州 菏泽',
    广东:'广州 韶关 深圳 珠海 汕头 佛山 江门 湛江 茂名 肇庆 惠州 梅州 汕尾 河源 阳江 清远 东莞 中山 潮州 揭阳 云浮',
    福建:'福州 厦门 莆田 三明 泉州 漳州 南平 龙岩 宁德',
    江西:'南昌 景德镇 萍乡 九江 新余 鹰潭 赣州 吉安 宜春 抚州 上饶',
    湖北:'武汉 黄石 十堰 宜昌 襄阳 鄂州 荆门 孝感 荆州 黄冈 咸宁 随州 恩施',
    湖南:'长沙 株洲 湘潭 衡阳 邵阳 岳阳 常德 张家界 益阳 郴州 永州 怀化 娄底 湘西',
    四川:'成都 自贡 攀枝花 泸州 德阳 绵阳 广元 遂宁 内江 乐山 南充 眉山 宜宾 广安 达州 雅安 巴中 资阳 阿坝 甘孜 凉山',
    河北:'石家庄 唐山 秦皇岛 邯郸 邢台 保定 张家口 承德 沧州 廊坊 衡水',
    山西:'太原 大同 阳泉 长治 晋城 朔州 晋中 运城 忻州 临汾 吕梁',
    辽宁:'沈阳 大连 鞍山 抚顺 本溪 丹东 锦州 营口 阜新 辽阳 盘锦 铁岭 朝阳 葫芦岛',
    吉林:'长春 吉林 四平 辽源 通化 白山 松原 白城 延边',
    黑龙江:'哈尔滨 齐齐哈尔 鸡西 鹤岗 双鸭山 大庆 伊春 佳木斯 七台河 牡丹江 黑河 绥化 大兴安岭',
    陕西:'西安 铜川 宝鸡 咸阳 渭南 延安 汉中 榆林 安康 商洛',
    甘肃:'兰州 嘉峪关 金昌 白银 天水 武威 张掖 平凉 酒泉 庆阳 定西 陇南 临夏 甘南',
    云南:'昆明 曲靖 玉溪 保山 昭通 丽江 普洱 临沧 楚雄 红河 文山 西双版纳 大理 德宏 怒江 迪庆',
    贵州:'贵阳 六盘水 遵义 安顺 毕节 铜仁 黔西南 黔东南 黔南',
    广西:'南宁 柳州 桂林 梧州 北海 防城港 钦州 贵港 玉林 百色 贺州 河池 来宾 崇左',
    海南:'海口 三亚 三沙 儋州',
    青海:'西宁 海东 海北 黄南 海南 果洛 玉树 海西',
    宁夏:'银川 石嘴山 吴忠 固原 中卫',
    内蒙古:'呼和浩特 包头 乌海 赤峰 通辽 鄂尔多斯 呼伦贝尔 巴彦淖尔 乌兰察布 兴安 锡林郭勒 阿拉善',
    新疆:'乌鲁木齐 克拉玛依 吐鲁番 哈密 昌吉 博尔塔拉 巴音郭楞 阿克苏 克孜勒苏 喀什 和田 伊犁 塔城 阿勒泰',
    西藏:'拉萨 日喀则 昌都 林芝 山南 那曲 阿里'
  };
  const scenic = {name:'黄山风景区', state:'安徽', lng:118+10/60, lat:30+11/60, osm_value:'attraction', approximate:true};
  const normalize = v => String(v||'').normalize('NFKC').replace(/[\s,，·]+/g,'');
  function localCandidates(query, places) {
    const q=normalize(query);
    const result=[];
    const make=(name,point,state='',type='city')=>({properties:{name,state,osm_value:type,local:true,approximate:true},geometry:{type:'Point',coordinates:[point.lng,point.lat]}});
    if (/^(安徽省?)?(黄山市?)?(黄山风景区|黄山景区|黄山风景名胜区)$/.test(q)||/^(安徽省?)?黄山$/.test(q)) result.push(make(scenic.name,scenic,scenic.state,'attraction'));
    for(const [name,p] of Object.entries(places||{})){
      if(!validPoint(p))continue;
      const state=Object.keys(provinces).find(k=>provinces[k].split(' ').includes(name))||'';
      const city=name+'市';
      if(q===name||q===city||state&&(q===state+name||q===state+'省'+name||q===state+city||q===state+'省'+city||q===state+'自治区'+name||q===state+'自治区'+city)){
        result.unshift(make(city,p,state));
      }
    }
    return result;
  }

  const validPoint = (p) => p && Number.isFinite(p.lng) && Number.isFinite(p.lat) && Math.abs(p.lng) <= 180 && Math.abs(p.lat) <= 90;
  async function loadPlaces() {
    if(placeIndex)return placeIndex;
    if(!placesPromise)placesPromise=fetch('album-places.json').then(async response=>{
      if(!response.ok)throw new Error('城市数据加载失败');
      return placeIndex=(await response.json()).places;
    }).catch(e=>{placesPromise=null;throw e;});
    return placesPromise;
  }
  async function cityPoint(name) {
    const places = await loadPlaces();
    const matches=localCandidates(name,places);
    if(matches.length!==1)return null;
    const match=matches[0], [lng,lat]=match.geometry.coordinates;
    return {lng,lat,place:match.properties.name.replace(/市$/,'') ,precision:match.properties.osm_value==='city'?'city':'area'};
  }

  // JPEG APP1 / TIFF GPS, read only the metadata from the original before compression.
  async function readGPS(file) {
    try {
      const view = new DataView(await file.slice(0, 512 * 1024).arrayBuffer());
      if (view.getUint16(0) !== 0xffd8) return null;
      let p = 2;
      while (p + 4 < view.byteLength) {
        if (view.getUint8(p) !== 255) break;
        const marker = view.getUint8(p + 1), length = view.getUint16(p + 2);
        if (marker === 0xda || marker === 0xd9 || length < 2 || p + 2 + length > view.byteLength) break;
        if (marker === 0xe1 && view.getUint32(p + 4) === 0x45786966 && view.getUint16(p + 8) === 0) {
          const base = p + 10, end = p + 2 + length;
          const endian = view.getUint16(base), le = endian === 0x4949;
          if (!le && endian !== 0x4d4d) return null;
          const check = (offset, size) => { if (offset < base || offset + size > end) throw new Error('invalid EXIF'); };
          const u16 = (o) => {check(o,2);return view.getUint16(o,le);};
          const u32 = (o) => {check(o,4);return view.getUint32(o,le);};
          if (u16(base+2) !== 42) return null;
          const tags = (relative) => {const start=base+relative, count=u16(start), result={}; if(count>512) throw new Error('invalid EXIF'); for(let i=0;i<count;i++){const e=start+2+i*12;check(e,12);result[u16(e)]={type:u16(e+2),count:u32(e+4),offset:e+8};} return result;};
          const main=tags(u32(base+4)); if(!main[0x8825]) return null;
          const gps=tags(u32(main[0x8825].offset));
          const ref=(tag)=>{const e=gps[tag];if(!e||e.type!==2||e.count<1||e.count>4) return '';return String.fromCharCode(view.getUint8(e.offset));};
          const degrees=(tag)=>{const e=gps[tag];if(!e||e.type!==5||e.count!==3) return NaN;const o=base+u32(e.offset);const v=[0,8,16].map(i=>{const d=u32(o+i+4);return d?u32(o+i)/d:NaN;});return v[0]+v[1]/60+v[2]/3600;};
          const ns=ref(1), ew=ref(3);if(!['N','S'].includes(ns)||!['E','W'].includes(ew)) return null;
          const point={lat:degrees(2)*(ns==='S'?-1:1),lng:degrees(4)*(ew==='W'?-1:1)};
          return validPoint(point)?point:null;
        }
        p += 2 + length;
      }
    } catch (_) {}
    return null;
  }

  function albumUrl(raw) {
    if (typeof raw !== 'string') return null;
    try {
      const url = new URL(raw);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
      return url.href;
    } catch { return null; }
  }

  function mapGroups(points, digits) {
    const groups = new Map();
    for (const point of points) {
      const city = String(point.place || '').trim().replace(/市$/, '');
      const key = point.albumUrl && city ? 'city:' + city :
        point.lng.toFixed(digits) + ',' + point.lat.toFixed(digits);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(point);
    }
    // Merge coincident pins so photo groups remain accessible under a cover.
    const pins = new Map();
    for (const group of groups.values()) {
      group.sort((a,b) => String(b.start || '').localeCompare(String(a.start || '')));
      const key = group[0].lng.toFixed(digits) + ',' + group[0].lat.toFixed(digits);
      if (!pins.has(key)) pins.set(key, []);
      pins.get(key).push(...group);
    }
    for (const group of pins.values()) group.sort((a,b)=>Number(!!b.albumUrl)-Number(!!a.albumUrl));
    return pins;
  }

  function renderOffline(center = null) {
    const node = document.querySelector('#album-map');
    if (!node || !offline) return;
    const points = photos.filter(validPoint);
    // A coordinate overview, not a political-boundary map; available without external services.
    if(center)offlineCenter=center;
    const all = [...points, ...(offlineCenter ? [offlineCenter] : [])];
    const bounds = all.length ? {minX:Math.min(73,...all.map(p=>p.lng)),maxX:Math.max(135,...all.map(p=>p.lng)),minY:Math.min(17,...all.map(p=>p.lat)),maxY:Math.max(54,...all.map(p=>p.lat))} : {minX:73,maxX:135,minY:17,maxY:54};
    if(offlineZoom>1){const c=offlineCenter||{lng:(bounds.minX+bounds.maxX)/2,lat:(bounds.minY+bounds.maxY)/2};const w=(bounds.maxX-bounds.minX)/offlineZoom,h=(bounds.maxY-bounds.minY)/offlineZoom;Object.assign(bounds,{minX:c.lng-w/2,maxX:c.lng+w/2,minY:c.lat-h/2,maxY:c.lat+h/2});}
    const xy = (p) => [5+90*(p.lng-bounds.minX)/(bounds.maxX-bounds.minX), 8+84*(bounds.maxY-p.lat)/(bounds.maxY-bounds.minY)];
    node.replaceChildren(); node.classList.add('offline-map');
    const caption=document.createElement('p');caption.className='offline-caption';caption.textContent='备用示意地图 · 仅供区域浏览，不能精确选点';node.append(caption);
    const plot=document.createElement('div');plot.className='offline-plot';node.append(plot);
    if(landRings.length){const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 1000 1000');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');svg.classList.add('offline-land');landRings.forEach(ring=>{const path=document.createElementNS(ns,'path');path.setAttribute('d',ring.map(([lng,lat],i)=>{const [x,y]=xy({lng,lat});return `${i?'L':'M'}${(x*10).toFixed(1)},${(y*10).toFixed(1)}`;}).join(' ')+'Z');svg.append(path);});plot.append(svg);}
    const put=(p,label,action,kind)=>{const [x,y]=xy(p);if(x<0||x>100||y<0||y>100)return;const b=document.createElement('button');b.type='button';b.className=`offline-pin ${kind}`;b.style.left=`${x}%`;b.style.top=`${y}%`;b.textContent=label;b.title=label;b.addEventListener('click',e=>{e.stopPropagation();if(choosingPoint) selectPoint(p);else action?.();});plot.append(b);return b;};
    for (const group of mapGroups(points,2).values()) {
      const first = group[0];
      const pin = put(first, (first.place || first.title) + ' · ' + group.length,
        () => renderSelected(first,group), 'has-photos');
      if (pin && first.albumUrl) {
        const cover = document.createElement('img');
        cover.alt = '';
        cover.src = first.image;
        pin.classList.add('trip-pin');
        pin.prepend(cover);
      }
    }
    for(const name of ['北京','哈尔滨','乌鲁木齐','拉萨','西安','郑州','上海','成都','武汉','广州','昆明','海口']){const p=placeIndex?.[name];if(validPoint(p))put(p,name,()=>renderOffline({...p,place:name}),'city');}
    if(offlineCenter)put(offlineCenter,offlineCenter.place||'选中地点',()=>{},'selected');
  }

  function selectPoint(point) {
    choosingPoint=false;chosenPoint={lng:Number(point.lng.toFixed(6)),lat:Number(point.lat.toFixed(6)),precision:point.precision||'coordinates'};
    if(point.place)document.querySelector('#album-place').value=point.place;
    document.querySelector('#album-coordinate-input').value=`${chosenPoint.lat}, ${chosenPoint.lng}`;
    document.querySelector('#album-coordinates').textContent=`${chosenPoint.lat.toFixed(6)}°, ${chosenPoint.lng.toFixed(6)}°${['city','area'].includes(chosenPoint.precision)?' · 区域中心':''}`;
    document.querySelector('#album-map-status').hidden=true;
    const dialog=document.querySelector('#album-editor');if(!dialog.open)dialog.showModal();
  }

  function placeName(feature) {
    const p = feature.properties || {};
    return [...new Set([p.name, p.city, p.county, p.state].filter(Boolean))].join(' · ') || '未命名地点';
  }

  function focusSearchResult(feature) {
    const [lng,lat]=feature.geometry.coordinates;
    const type=feature.properties?.osm_value;
    const zoom=['city','town','village','suburb'].includes(type)?11:type==='state'?6:15;
    if (offline) { const point={lng,lat,place:placeName(feature)};pendingSearchFeature=feature;offlineZoom= Math.max(4,offlineZoom);renderOffline(point);return; }
    if (!map) { pendingSearchFeature = feature; return; }
    pendingSearchFeature = null;
    offlineCenter={lng,lat,place:placeName(feature)};
    searchMarker?.remove();
    searchMarker = new window.albumMapLibre.Marker({ color: '#db805c' }).setLngLat([lng, lat]).addTo(map);
    map.easeTo({ center: [lng, lat], zoom, duration:450 });
    if(choosingPoint)selectPoint({lng,lat,place:placeName(feature),precision:feature.properties?.approximate?(type==='city'?'city':'area'):'search'});
  }

  async function searchPlace(event) {
    event.preventDefault();
    const input = document.querySelector('#album-search-input');
    const results = document.querySelector('#album-search-results');
    const query = input.value.trim();
    if (!query) return;
    searchRequest?.abort();
    searchRequest = new AbortController();
    const request = searchRequest;
    results.hidden = false;
    results.textContent = '正在查找地点…';
    try {
      if (!placeIndex) await loadPlaces().catch(()=>{});
      if (request !== searchRequest || !mountedNode) return;
      const localMatches = localCandidates(query,placeIndex);
      if (localMatches.length) { showSearchResults(localMatches, results); return; }
      results.textContent = '正在查询更详细的地点…';
      if(searchCache.has(query)){showSearchResults(searchCache.get(query),results);return;}
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '10');
      ['CN', 'HK', 'MO', 'TW'].forEach((code) => url.searchParams.append('countrycode', code));
      const timeout = setTimeout(() => request.abort(), 8000);
      let response;
      try { response = await fetch(url, { signal: request.signal }); }
      finally { clearTimeout(timeout); }
      if (!response.ok) throw new Error('search failed');
      const data = await response.json();
      if (request !== searchRequest || !mountedNode) return;
      const matches = (data.features || []).filter((feature) =>
        feature.geometry?.type === 'Point' &&
        Array.isArray(feature.geometry.coordinates) &&
        feature.geometry.coordinates.length >= 2 &&
        validPoint({lng:feature.geometry.coordinates[0],lat:feature.geometry.coordinates[1]}));
      const q=normalize(query);
      const ranked=matches.sort((a,b)=>{
        const score=f=>{const p=f.properties||{};const name=normalize(p.name);return (name===q?100:0)+(name&&q.includes(name)?30:0)+(normalize(placeName(f)).includes(q)?20:0)+(['city','town','village','attraction','peak'].includes(p.osm_value)?10:0);};
        return score(b)-score(a);
      });
      if(searchCache.size>80)searchCache.clear();
      searchCache.set(query,ranked);
      showSearchResults(ranked, results);
    } catch (error) {
      if (request === searchRequest && mountedNode) {
        results.textContent = error.name === 'AbortError' ? '查询超时，请试试城市名称，或在地图上手动查找。' : '地点搜索暂时不可用，请稍后重试，或在地图上手动查找。';
      }
    }
  }

  function showSearchResults(matches, results) {
      results.replaceChildren();
      if (!matches.length) { results.textContent = '没有找到匹配地点，试试更完整的地名，或直接在地图上放大查找。'; return; }
      const caption = document.createElement('span');
      caption.textContent = matches.length>1?'请选择正确地点（不会自动选第一条）：':'请选择地点：';
      results.append(caption);
      matches.forEach((feature, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = placeName(feature)+(feature.properties?.approximate?'（区域中心，非精确地址）':'');
        button.addEventListener('click', () => {
          focusSearchResult(feature);
          results.querySelectorAll('button').forEach((item) => item.classList.toggle('active', item === button));
        }, { signal: listeners.signal });
        results.append(button);
        if (matches.length===1 && feature.properties?.local) button.click();
      });
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function readDrafts() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readonly');
      const request = transaction.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => db.close();
    });
  }

  async function writeDraft(photo) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put(photo);
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
  }

  async function writeBatch(items) {
    const db=await openDatabase();
    return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');const store=tx.objectStore(STORE);items.forEach(item=>store.put(item));tx.oncomplete=()=>{db.close();resolve();};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error);};});
  }

  function renderBatch() {
    const list=document.querySelector('#batch-preview'),status=document.querySelector('#batch-status');if(!list||!status)return;
    const located=batch.filter(validPoint).length;
    status.textContent=`${batch.length} 张待导入 · ${located} 张已定位 · ${batch.length-located} 张待标记${batchBusy?' · 正在处理…':''}`;
    document.querySelector('#batch-save').disabled=batchBusy||!batch.length;
    for (const id of ['batch-files','batch-folder','batch-clear','batch-apply-all','batch-apply-missing','batch-close']) document.getElementById(id).disabled=batchBusy;
    list.replaceChildren();
    batch.forEach((p,i)=>{const row=document.createElement('div');row.className='batch-row';const img=document.createElement('img');img.src=p.image;img.alt='';img.loading='lazy';const detail=document.createElement('div');const title=document.createElement('input');title.value=p.title;title.setAttribute('aria-label','照片标题');title.maxLength=80;title.addEventListener('input',()=>p.title=title.value);const loc=document.createElement('small');loc.textContent=validPoint(p)?`${p.place||'GPS'} · ${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}`:'待标记地点';const city=document.createElement('input');city.placeholder='单张指定城市';city.setAttribute('list','album-city-options');city.setAttribute('aria-label','单张指定城市');const assign=document.createElement('button');assign.type='button';assign.textContent='定位';assign.addEventListener('click',async()=>{try{const pt=await cityPoint(city.value);if(!pt)throw new Error('未找到城市，请输入完整城市名');Object.assign(p,pt);renderBatch();}catch(e){status.textContent=e.message;}});const controls=document.createElement('div');controls.className='batch-row-controls';controls.append(city,assign);detail.append(title,loc,controls);const del=document.createElement('button');del.type='button';del.textContent='移除';del.disabled=batchBusy;del.addEventListener('click',()=>{batch.splice(i,1);renderBatch();});row.append(img,detail,del);list.append(row);});
  }
  async function addBatchFiles(files) {
    if(batchBusy)return;batchBusy=true;renderBatch();const g=generation;let failed=0,ignored=0;const known=new Set(batch.map(p=>p.sourceKey));
    for(const file of files){if(g!==generation) return;if(!/\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name)&&!file.type.startsWith('image/')){ignored++;continue;}const key=`${file.webkitRelativePath||file.name}:${file.size}:${file.lastModified}`;if(known.has(key)){ignored++;continue;}try{const gps=await readGPS(file);const image=await compressImage(file);if(g!==generation)return;batch.push({id:crypto.randomUUID(),sourceKey:key,title:file.name.replace(/\.[^.]+$/,''),place:gps?'GPS 拍摄地点':'',image,...(gps||{})});known.add(key);if(batch.length%10===0)renderBatch();}catch(_){failed++;}}
    batchBusy=false;renderBatch();const status=document.querySelector('#batch-status');status.textContent+=` · 跳过 ${ignored} 个重复/非图片文件 · ${failed} 个格式不支持或读取失败`;
  }
  async function assignBatch(all) {const status=document.querySelector('#batch-status');try{const pt=await cityPoint(document.querySelector('#batch-city').value);if(!pt)throw new Error('未找到城市，请从建议列表选择城市');batch.forEach(p=>{if(all||!validPoint(p))Object.assign(p,pt);});renderBatch();}catch(e){status.textContent=e.message;}}

  async function deleteDraft(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).delete(id);
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
  }

  function backup(items) {
    const file = new Blob([JSON.stringify({version:2,photos:items.map(({cloud,...p})=>p)})],{type:'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = '足迹拾光-'+new Date().toISOString().slice(0,10)+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  }

  async function loadPhotos() {
    const id = ++loadId;
    const currentGeneration=generation;
    let published = [];
    try {
      const response = await fetch('album-data.json');
      if (response.ok) published = (await response.json()).photos || [];
    } catch (_) {}
    let drafts = [];
    try { if(cloud?.owner())drafts = await readDrafts(); }
    catch (_) { const status=document.querySelector('#album-map-status');if(status)status.textContent = '浏览器未开放本地存储；地图仍可浏览。'; }
    if(currentGeneration!==generation)return;
    if (id!==loadId) return;
    const remote = cloud?.items() || [];
    const synced = new Set(remote.map(p=>p.id));
    draftIds = new Set(drafts.filter(p=>!synced.has(p.id)).map(p=>p.id));
    photos = [...new Map([...published, ...drafts, ...remote].map((photo) => [photo.id, photo])).values()]
      .filter(photo => photo.image && (!photo.albumUrl || albumUrl(photo.albumUrl)));
    renderPhotos();
    const selected = document.querySelector('#album-selected');
    if (selected.dataset.id) {
      const active = photos.find(p => p.id === selected.dataset.id);
      if (active) renderSelected(active);
      else {
        selected.textContent = '请选择地图上的照片或相册';
        delete selected.dataset.id;
      }
    }
  }

  function renderSelected(photo, pinGroup = []) {
    const box = document.querySelector('#album-selected');
    if (!box) return;
    box.replaceChildren();
    box.dataset.id = photo.id;
    const image = document.createElement('img');
    image.src = photo.image;
    image.alt = photo.title;
    const title = document.createElement('h3');
    title.textContent = photo.title;
    const place = document.createElement('p');
    place.textContent = photo.place || '地图上的一处风景';
    box.append(image, title, place);
    if (photo.description) {
      const description = document.createElement('p');
      description.textContent = photo.description;
      box.append(description);
    }
    if (photo.albumUrl) {
      const meta = document.createElement('p');
      meta.className = 'trip-meta';
      const period = [photo.start,photo.end].filter(Boolean).join(' — ');
      meta.textContent = [period,photo.count && photo.count+' 张照片',photo.tags].filter(Boolean).join(' · ');
      const open = document.createElement('a');
      open.href = albumUrl(photo.albumUrl);
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      open.className = 'trip-open';
      open.textContent = '打开完整相册 ↗';
      box.append(meta,open);
    }
    const city = p => String(p.place || '').trim().replace(/市$/, '');
    const related = photos.filter(p =>
      pinGroup.includes(p) || p === photo ||
      (photo.albumUrl && p.albumUrl && city(photo) && city(p) === city(photo)) ||
      (validPoint(photo) && validPoint(p) && Math.abs(p.lat-photo.lat)<.01 && Math.abs(p.lng-photo.lng)<.01)
    );
    if (related.length > 1) {
      const group = document.createElement('div');
      group.className = 'album-group';
      group.setAttribute('aria-label','同一地点的其他足迹');
      related.sort((a,b) => String(b.start || '').localeCompare(String(a.start || '')));
      for (const item of related) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = [item.start, item.title].filter(Boolean).join(' · ');
        button.setAttribute('aria-current',String(item === photo));
        button.onclick = () => renderSelected(item,related);
        group.append(button);
      }
      box.append(group);
      const active = group.querySelector('[aria-current=true]');
      if (active) group.scrollTop = active.offsetTop - group.firstChild.offsetTop;
    }
    if (photo.albumUrl && window.innerWidth < 900) box.scrollIntoView({block:'nearest'});
  }

  function focusPhoto(photo, group = []) {
    renderSelected(photo, group);
    if (!validPoint(photo)) return;
    if(offline){offlineZoom=Math.max(offlineZoom,4);renderOffline(photo);}else map?.easeTo({ center: [photo.lng, photo.lat], zoom: Math.max(map.getZoom(), ['city','area'].includes(photo.precision)?11:16), duration:450 });
  }

  function showChina() {
    pendingSearchFeature=null;
    if(offline){offlineCenter=null;offlineZoom=1;renderOffline();return;}
    map?.fitBounds(CHINA_BOUNDS, { padding: 28, maxZoom: 3.8, duration: 500 });
  }

  function renderPhotos() {
    const list = document.querySelector('#album-photo-list');
    const count = document.querySelector('#album-count');
    if (!list || !count) return;
    const trips = photos.filter(p=>p.albumUrl).length;
    count.textContent = trips ? trips+' 本相册 · '+(photos.length-trips)+' 张单照' :
      photos.length+' 张 · '+photos.filter(validPoint).length+' 已定位';
    list.replaceChildren();
    if (!photos.length) {
      const empty = document.createElement('p');
      empty.className = 'album-empty';
      empty.textContent = '暂时没有可展示的足迹。';
      list.append(empty);
    }
    const filter=document.querySelector('#album-filter')?.value||'all';
    photos.filter(p=>filter==='all'||(filter==='trips'&&p.albumUrl)||(filter==='single'&&!p.albumUrl)||(filter==='placed'&&validPoint(p))||(filter==='unplaced'&&!validPoint(p))||(filter==='draft'&&draftIds.has(p.id))).forEach((photo) => {
      const row = document.createElement('div');
      row.className = 'album-photo-row';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-photo-open';
      const image = document.createElement('img');
      image.src = photo.image;
      image.alt = '';
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = photo.title;
      const place = document.createElement('small');
      place.textContent = validPoint(photo) ? (photo.place || '查看地点') : '待标记地点';
      if (photo.albumUrl) place.textContent = '相册 · ' + place.textContent;
      if (photo.cloud) place.textContent += photo.cloud.visible?' · 公开':' · 私密';
      else if (draftIds.has(photo.id)) place.textContent += ' · 本机';
      text.append(title, place);
      button.append(image, text);
      button.addEventListener('click', () => focusPhoto(photo), { signal: listeners.signal });
      row.append(button);
      if (draftIds.has(photo.id) || (photo.cloud && cloud?.owner())) {
        const edit=document.createElement('button');edit.type='button';edit.className='album-photo-delete';edit.textContent='定位/编辑';edit.addEventListener('click',()=>prepareEditor(photo.image,photo.title,photo),{signal:listeners.signal});row.append(edit);
      }
      if (draftIds.has(photo.id)) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'album-photo-delete';
        remove.textContent = '删除';
        remove.setAttribute('aria-label', `删除 ${photo.title}`);
        remove.addEventListener('click', async () => {
          await deleteDraft(photo.id);
          await loadPhotos();
        }, { signal: listeners.signal });
        row.append(remove);
      }
      list.append(row);
    });
    markers.forEach((marker) => marker.remove());
    markers = [];
    if (offline) {renderOffline();return;}
    if (!map) return;
    const groups = mapGroups(photos.filter(validPoint),4);
    groups.forEach(group => {
      const photo=group[0];
      const pin = document.createElement('button');
      pin.className = 'album-map-pin';
      pin.type = 'button';
      pin.setAttribute('aria-label', `${photo.place || '地点'}：${photo.title}`);
      const thumbnail = document.createElement('img');
      thumbnail.src = photo.image;
      thumbnail.alt = '';
      pin.append(thumbnail);
      if (photo.albumUrl) pin.classList.add('trip-cover-pin');
      if(group.length>1){const badge=document.createElement('span');badge.className='album-pin-count';badge.textContent=group.length;pin.append(badge);}
      pin.addEventListener('click', (event) => { event.stopPropagation(); focusPhoto(photo,group); }, { signal: listeners.signal });
      markers.push(new window.albumMapLibre.Marker({ element: pin, anchor: 'bottom' }).setLngLat([photo.lng, photo.lat]).addTo(map));
    });
  }

  function prepareEditor(image = '', title = '', photo = null, trip = Boolean(photo?.albumUrl)) {
    const dialog = document.querySelector('#album-editor');
    const fields = dialog.querySelector('#trip-fields');
    fields.disabled = fields.hidden = !trip;
    dialog.querySelector('h3').textContent = (photo?'编辑':'添加') + (trip?'相册链接':'地图照片');
    dialog.querySelector('#title-label').textContent = trip?'相册名称':'照片标题';
    dialog.querySelector('#file-caption').textContent = trip?(image?'更换封面（选填）':'选择一张封面'):'选择照片';
    dialog.querySelector('[type=submit]').textContent = trip?'保存相册':'保存照片';
    dialog.querySelector('.album-pick-tip').textContent = trip ?
      '先按城市定位，也可手动指定坐标。填写相同城市名的相册会归在一起。' :
      '优先使用照片 GPS，也可按城市定位或在地图上选点。';
    for (const [id,key] of Object.entries({url:'albumUrl',start:'start',end:'end',count:'count',tags:'tags',note:'description'})) {
      dialog.querySelector(`#trip-${id}`).value = photo?.[key] || '';
    }
    editingPhoto = photo;
    const level = dialog.querySelector('#sync-level');
    if (level) {
      level.parentElement.hidden = !cloud?.owner();
      level.options[0].disabled = Boolean(photo?.cloud);
      level.value = photo?.cloud ? (photo.cloud.visible?'public':'private') : (!photo?'private':'local');
    }
    existingImage = image;
    editingId = photo?.id || null;
    choosingPoint = false;
    chosenPoint = validPoint(photo) ? {lng:photo.lng,lat:photo.lat,precision:photo.precision||'coordinates'} : null;
    previewMarker?.remove();
    previewMarker = null;
    document.querySelector('#album-title').value = title;
    document.querySelector('#album-place').value = photo?.place || '';
    document.querySelector('#album-coordinate-input').value = chosenPoint?`${chosenPoint.lat}, ${chosenPoint.lng}`:'';
    document.querySelector('#album-file').value = '';
    document.querySelector('#album-file-label').hidden = Boolean(image) && !trip;
    document.querySelector('#album-coordinates').textContent = chosenPoint ? `${chosenPoint.lat.toFixed(5)}°, ${chosenPoint.lng.toFixed(5)}°` : '尚未选择地点';
    document.querySelector('#album-editor-error').textContent = '';
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  async function compressImage(file, maxSide = 1600) {
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name)) throw new Error('请选择图片文件。');
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  }

  function loadMapLibrary() {
    if (!document.querySelector('#maplibre-album-css')) {
      const css = document.createElement('link');
      css.id = 'maplibre-album-css';
      css.rel = 'stylesheet';
      css.href = 'leaflet.css?v=1.9.4';
      document.head.append(css);
    }
    if(libraryPromise)return libraryPromise;
    libraryPromise=new Promise((resolve,reject)=>{
      if(window.L){resolve(window.L);return;}
      const script=document.createElement('script');
      const timer=setTimeout(()=>{script.remove();reject(new Error('地图组件加载超时'));},5000);
      script.src='leaflet.js?v=1.9.4';
      script.onload=()=>{clearTimeout(timer);window.L?resolve(window.L):reject(new Error('地图组件不可用'));};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(new Error('地图组件不可用'));};
      document.head.append(script);
    }).catch(e=>{libraryPromise=null;throw e;});
    return libraryPromise;
  }
  // Leaflet uses ordinary image tiles, not WebGL or a third-party script CDN.
  function leafletAdapter(L, container, initial, zoom) {
    const raw=L.map(container,{zoomControl:false,minZoom:2,maxZoom:19,zoomSnap:0.5,preferCanvas:true}).setView([initial[1],initial[0]],zoom);
    L.control.zoom({position:'topright'}).addTo(raw);
    const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
    const ready=new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer);tiles.off('tileload',onLoad);};
      const onLoad=()=>{cleanup();resolve();};
      const timer=setTimeout(()=>{cleanup();reject(new Error('地图瓦片加载超时'));},8500);
      tiles.on('tileload',onLoad);
    });
    tiles.addTo(raw);
    const center=o=>[o.center[1],o.center[0]];
    return {raw,ready,remove:()=>raw.remove(),getZoom:()=>raw.getZoom(),zoomIn:()=>raw.zoomIn(),zoomOut:()=>raw.zoomOut(),
      easeTo:o=>raw.setView(center(o),o.zoom??raw.getZoom(),{animate:true,duration:.35}),
      flyTo:o=>raw.setView(center(o),o.zoom??raw.getZoom(),{animate:true,duration:.35}),
      fitBounds:(b,o)=>raw.fitBounds(b.map(p=>[p[1],p[0]]),{padding:[28,28],maxZoom:o.maxZoom,animate:false}),
      on:(name,cb)=>raw.on(name,e=>cb({...e,lngLat:e.latlng}))};
  }
  function leafletMarker(L, options={}) {
    let marker, position;
    const element=options.element||document.createElement('span');
    if(!options.element){element.className='album-location-dot';element.style.background=options.color||'#db805c';}
    const icon=L.divIcon({html:element,className:'album-leaflet-marker',iconSize:options.element?[48,48]:[20,20],iconAnchor:options.element?[24,48]:[10,10]});
    return {setLngLat(p){position=[p[1],p[0]];return this;},addTo(adapter){marker=L.marker(position,{icon,keyboard:true}).addTo(adapter.raw);return this;},remove(){marker?.remove();}};
  }

  async function mount() {
    const container = document.querySelector('#album-map');
    if (!container || mountedNode === container) return;
    unmount();
    mountedNode = container;
    const currentGeneration = generation;
    listeners = new AbortController();
    const signal = listeners.signal;
    const status = document.querySelector('#album-map-status');
    const dialog = document.querySelector('#album-editor');
    if (document.querySelector('#forest-sync') && location.protocol !== 'file:') {
      import('./album-cloud.js?v=studio2').then(async module=>{
        if(signal.aborted)return;
        const connection = await module.connect({signal,reload:loadPhotos,drafts:readDrafts,compress:compressImage,backup});
        if(!signal.aborted){cloud=connection;await loadPhotos();}
      }).catch(()=>{
        if(signal.aborted)return;
        document.querySelector('#sync-status').textContent='相册同步暂不可用，请刷新重试。';
        document.querySelector('#forest-sync').hidden=false;

      });
    }
    document.querySelector('#album-place-search').addEventListener('submit', searchPlace, { signal });
    if(dialog){
    document.querySelector('#album-add').addEventListener('click', () => prepareEditor(), { signal });
    document.querySelector('#trip-add')?.addEventListener('click', () => prepareEditor('', '', null, true), {signal});
    const batchDialog=document.querySelector('#album-batch-editor');batch=[];batchBusy=false;
    document.querySelector('#album-batch').addEventListener('click',()=>{renderBatch();batchDialog.showModal();},{signal});
    document.querySelector('#batch-close').addEventListener('click',()=>batchDialog.close(),{signal});
    batchDialog.addEventListener('cancel',e=>{if(batchBusy)e.preventDefault();},{signal});
    for(const id of ['batch-files','batch-folder']) document.getElementById(id).addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';addBatchFiles(files);},{signal});
    const drop=document.querySelector('#batch-drop');drop.addEventListener('dragover',e=>e.preventDefault(),{signal});drop.addEventListener('drop',e=>{e.preventDefault();addBatchFiles([...e.dataTransfer.files]);},{signal});
    document.querySelector('#batch-clear').addEventListener('click',()=>{batch=[];renderBatch();},{signal});
    document.querySelector('#batch-apply-missing').addEventListener('click',()=>assignBatch(false),{signal});document.querySelector('#batch-apply-all').addEventListener('click',()=>assignBatch(true),{signal});
    document.querySelector('#batch-save').addEventListener('click',async()=>{if(batchBusy||!batch.length)return;batchBusy=true;renderBatch();try{const known=new Set((await readDrafts()).map(p=>p.sourceKey).filter(Boolean));const items=batch.filter(p=>!known.has(p.sourceKey));await writeBatch(items);batch=[];batchBusy=false;renderBatch();batchDialog.close();await loadPhotos();status.hidden=false;status.textContent=`已保存 ${items.length} 张草稿，重复文件未再次导入。`;}catch(e){batchBusy=false;renderBatch();document.querySelector('#batch-status').textContent='保存失败：存储空间可能不足，可分批导入。待导入照片仍保留。';}},{signal});
    }
    loadPlaces().then(places=>{if(generation!==currentGeneration)return;const list=document.querySelector('#album-city-options');if(!list){if(offline)renderOffline();return;}Object.keys(places).sort((a,b)=>a.localeCompare(b,'zh')).forEach(name=>{const option=document.createElement('option');option.value=name;list.append(option);});if(offline)renderOffline();}).catch(()=>{});
    if(dialog){
    document.querySelectorAll('.album-place-existing').forEach((button) => {
      button.addEventListener('click', () => {
        const caption = document.querySelector(`[data-editable="${button.dataset.caption}"]`);
        prepareEditor(button.dataset.image, caption?.textContent?.trim() || '一张照片');
      }, { signal });
    });
    document.querySelector('#album-editor-close').addEventListener('click', () => dialog.close(), { signal });
    document.querySelector('#album-pick-place').addEventListener('click', () => {
      if (!map || offline || onlineLoading) { document.querySelector('#album-editor-error').textContent = '详细地图尚未就绪，备用地图不能精确选点。请重试详细地图或直接输入经纬度。'; return; }
      choosingPoint = true;
      dialog.close();
      status.textContent = '请在地图上点击照片拍摄的位置';
      status.hidden = false;
    }, { signal });
    document.querySelector('#album-coordinate-place').addEventListener('click',()=>{
      const input=document.querySelector('#album-coordinate-input').value.trim();
      const parts=input.split(/[,，\s]+/);
      const p={lat:Number(parts[0]),lng:Number(parts[1])};
      if(parts.length!==2||!parts.every(x=>x!==''&&Number.isFinite(Number(x)))||!validPoint(p)){document.querySelector('#album-editor-error').textContent='请输入纬度、经度，例如 30.183333, 118.166667';return;}
      selectPoint(p);
      document.querySelector('#album-editor-error').textContent='';
    },{signal});
    document.querySelector('#album-city-place').addEventListener('click',async()=>{try{const pt=await cityPoint(document.querySelector('#album-place').value);if(!pt)throw new Error('未找到城市，请输入完整城市名称');selectPoint(pt);if(offline)renderOffline(pt);else map?.flyTo({center:[pt.lng,pt.lat],zoom:10});}catch(e){document.querySelector('#album-editor-error').textContent=e.message;}},{signal});
    document.querySelector('#album-import').addEventListener('click',()=>document.querySelector('#album-import-file').click(),{signal});
    document.querySelector('#album-import-file').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.photos))throw new Error('无效相册文件');const items=data.photos.filter(p=>p&&(!p.albumUrl||albumUrl(p.albumUrl))&&typeof p.id==='string'&&typeof p.title==='string'&&typeof p.image==='string'&&(/^(data:image\/(jpeg|png|webp);base64,)/i.test(p.image)||/^[\w-]+\.(jpe?g|png|webp)$/i.test(p.image))&&((p.lat==null&&p.lng==null)||validPoint(p)));const existing=new Set((await readDrafts()).map(p=>p.id));const fresh=items.filter(p=>!existing.has(p.id));await writeBatch(fresh.map(({cloud,...item})=>item));await loadPhotos();status.hidden=false;status.textContent=`已恢复 ${fresh.length} 张本地草稿，原有草稿未覆盖。`;}catch(_){status.hidden=false;status.textContent='恢复失败：请选择有效的相册 JSON 文件。';}},{signal});
    }
    document.querySelector('#album-reset-view').addEventListener('click', showChina, { signal });
    document.querySelector('#album-filter').addEventListener('change',renderPhotos,{signal});
    document.querySelector('#album-zoom-in').addEventListener('click',()=>{if(offline){offlineZoom=Math.min(8,offlineZoom*1.5);renderOffline();}else map?.zoomIn();},{signal});
    document.querySelector('#album-zoom-out').addEventListener('click',()=>{if(offline){offlineZoom=Math.max(1,offlineZoom/1.5);renderOffline();}else map?.zoomOut();},{signal});
    if(dialog){
    document.querySelector('#album-export').addEventListener('click', async () => {
      const drafts = await readDrafts();
      if(cloud?.owner() && !cloud.ready()) {
        alert('云端尚未完整载入，请先刷新云端再备份。');
        return;
      }
      const remote=cloud?.owner()?cloud.items():[];
      backup([...new Map([...drafts,...remote].map(p=>[p.id,p])).values()]);
    }, { signal });
    document.querySelector('#album-editor-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = document.querySelector('#album-title').value.trim();
      const place = document.querySelector('#album-place').value.trim();
      const file = document.querySelector('#album-file').files[0];
      const error = document.querySelector('#album-editor-error');
      const trip = !dialog.querySelector('#trip-fields').disabled;
      const value = name => dialog.querySelector(`#trip-${name}`).value.trim();
      const url = albumUrl(value('url'));
      const original = editingPhoto || {};
      if(!cloud?.owner()){error.textContent='请等待站主验证完成，或重新登录。';return;}
      const level = dialog.querySelector('#sync-level').value;
      if(level==='public' && !confirm('将公开封面、地点坐标、随笔和分享链接。确认让所有访客查看吗？'))return;
      if (!title) {error.textContent='请输入名称。';return;}
      if (!existingImage && !file) {error.textContent=trip?'请选择相册封面。':'请选择一张照片。';return;}
      if (trip && !url) {error.textContent='请填写完整的 HTTPS 或 HTTP 相册网址。';return;}
      if (trip && value('start') && value('end') && value('start')>value('end')) {
        error.textContent='结束日期须在出发日期当天或之后。';return;
      }
      const save = dialog.querySelector('[type=submit]');
      if (save.disabled) return;
      save.disabled = true;
      try {
        let automatic = chosenPoint;
        if (trip && place && (!automatic || (original.place !== place && automatic.lat === original.lat && automatic.lng === original.lng))) {
          automatic = await cityPoint(place).catch(()=>null);
        }
        if (trip && !automatic) {
          error.textContent='请填写可识别的城市名，或使用坐标、地图选点。';return;
        }
        if (!trip) automatic ||= (file ? await readGPS(file) : null) || (place ? await cityPoint(place).catch(()=>null) : null);
        const image = file ? await compressImage(file) : existingImage;
        const photo = { ...original, id: editingId || crypto.randomUUID(), title, place, image,
          lng: automatic?.lng ?? null, lat: automatic?.lat ?? null, precision:automatic?.precision|| (automatic?'coordinates':null) };
        if (trip) Object.assign(photo,{albumUrl:url,start:value('start'),end:value('end'),count:value('count'),
          tags:value('tags'),description:value('note')});
        if (!dialog.open || currentGeneration !== generation) return;
        if (level==='local') await writeDraft(photo);
        else {
          try {await cloud.save(photo,level,Boolean(file));}
          catch(problem) {error.textContent=problem.message;return;}
        }
        if (currentGeneration !== generation) return;
        dialog.close();
        previewMarker?.remove();
        previewMarker = null;
        await loadPhotos();
        focusPhoto(photo);
      } catch (_) { error.textContent = '保存失败，请检查图片或浏览器存储空间。'; }
      finally {save.disabled=false;}
    }, { signal });

    }
    offline=true;onlineLoading=false;offlineCenter=null;offlineZoom=1;status.hidden=true;renderOffline();loadPhotos();
    fetch('album-land.json').then(r=>{if(!r.ok)throw new Error('land');return r.json();}).then(data=>{if(currentGeneration===generation){landRings=data.rings||[];if(offline)renderOffline();}}).catch(()=>{});
    const activateOnline = async () => {
    if(!offline||onlineLoading)return;
    onlineLoading=true;
    const button=document.querySelector('#album-online-map');button.disabled=true;status.hidden=false;status.textContent='正在加载详细地图…';
    try {
      const L = await loadMapLibrary();
      if (currentGeneration !== generation || !container.isConnected) return;
      const library={Marker:function(options){return leafletMarker(L,options);}};
      window.albumMapLibre = library;
      container.replaceChildren();container.classList.remove('offline-map');offline=false;
      const savedSearch=pendingSearchFeature;
      const initial=offlineCenter?[offlineCenter.lng,offlineCenter.lat]:[104,35];
      map = leafletAdapter(L,container,initial,offlineCenter?10:3.2);
      if(!offlineCenter)map.fitBounds(CHINA_BOUNDS,{padding:28,maxZoom:3.8,duration:0});
      if(savedSearch)focusSearchResult(savedSearch);
      slowMapTimer = setTimeout(() => {
        if (!status.hidden) {
          status.textContent = '底图加载较慢；仍可搜索地名，稍后会自动显示。';
          status.classList.add('slow');
        }
      }, 5000);
      await map.ready;
      if(currentGeneration!==generation)return;
      clearTimeout(slowMapTimer);onlineLoading=false;status.hidden=true;renderPhotos();button.textContent='详细地图已加载';
      map.on('click', (event) => {
        if (choosingPoint) {
          selectPoint({lng:event.lngLat.lng,lat:event.lngLat.lat});
          previewMarker?.remove();
          previewMarker = new library.Marker({ color: '#7ca76d' }).setLngLat([chosenPoint.lng, chosenPoint.lat]).addTo(map);
          status.hidden = true;
        }
      });
      await loadPhotos();
    } catch (_) {
      if (currentGeneration !== generation) return;
      clearTimeout(slowMapTimer);map?.remove();map=null;offline=true;onlineLoading=false;renderOffline();button.disabled=false;button.textContent='重试详细地图';
      status.hidden = false;
      status.textContent = '详细地图未能加载，已保留离线地点示意；可继续搜索城市和浏览照片。';
    }
    };
    document.querySelector('#album-online-map').addEventListener('click',activateOnline,{signal});
    activateOnline();
  }

  function unmount() {
    generation += 1;
    clearTimeout(slowMapTimer);
    slowMapTimer = null;
    searchRequest?.abort();
    searchRequest = null;
    listeners?.abort();
    listeners = null;
    previewMarker?.remove();
    previewMarker = null;
    searchMarker?.remove();
    searchMarker = null;
    pendingSearchFeature = null;
    markers.forEach((marker) => marker.remove());
    markers = [];
    map?.remove();
    map = null;
    photos=[];draftIds.clear();batch=[];existingImage='';editingId=null;chosenPoint=null;
    mountedNode = null;
    cloud=null;
    editingPhoto=null;
    choosingPoint = false;
  }

  window.mountAlbumMap = mount;
  window.unmountAlbumMap = unmount;
  mount();
})();


