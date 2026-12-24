(() => {
  const MAPLIBRE_URL = 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.19.0/dist/maplibre-gl.mjs';
  const MAPLIBRE_CSS = 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.19.0/dist/maplibre-gl.css';
  const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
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
  let slowMapTimer = null;
  let photos = [];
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

  const validPoint = (p) => p && Number.isFinite(p.lng) && Number.isFinite(p.lat) && Math.abs(p.lng) <= 180 && Math.abs(p.lat) <= 90;
  async function loadPlaces() {
    if (!placeIndex) {
      const response = await fetch('album-places.json');
      if (!response.ok) throw new Error('城市数据加载失败');
      placeIndex = (await response.json()).places;
    }
    return placeIndex;
  }
  async function cityPoint(name) {
    const places = await loadPlaces();
    const key = name.trim().replace(/(省|市|自治区|自治州|特别行政区)$/u, '');
    return validPoint(places[key]) ? { ...places[key], place: key } : null;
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
    const caption=document.createElement('p');caption.className='offline-caption';caption.textContent='离线地理总览 · Natural Earth 地形轮廓（无行政边界）';node.append(caption);
    const plot=document.createElement('div');plot.className='offline-plot';node.append(plot);
    if(landRings.length){const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 1000 1000');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');svg.classList.add('offline-land');landRings.forEach(ring=>{const path=document.createElementNS(ns,'path');path.setAttribute('d',ring.map(([lng,lat],i)=>{const [x,y]=xy({lng,lat});return `${i?'L':'M'}${(x*10).toFixed(1)},${(y*10).toFixed(1)}`;}).join(' ')+'Z');svg.append(path);});plot.append(svg);}
    const put=(p,label,action,kind)=>{const [x,y]=xy(p);const b=document.createElement('button');b.type='button';b.className=`offline-pin ${kind}`;b.style.left=`${x}%`;b.style.top=`${y}%`;b.textContent=label;b.title=label;b.addEventListener('click',e=>{e.stopPropagation();if(choosingPoint) selectPoint(p);else action?.();});plot.append(b);};
    const groups=new Map();points.forEach(p=>{const key=`${p.lng.toFixed(2)},${p.lat.toFixed(2)}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);});
    groups.forEach(group=>put(group[0],`${group[0].place||'照片'} · ${group.length}`,()=>renderSelected(group[0]),'has-photos'));
    for(const name of ['北京','哈尔滨','乌鲁木齐','拉萨','西安','郑州','上海','成都','武汉','广州','昆明','海口']){const p=placeIndex?.[name];if(validPoint(p))put(p,name,()=>renderOffline({...p,place:name}),'city');}
    if(offlineCenter)put(offlineCenter,offlineCenter.place||'选中地点',()=>{},'selected');
    plot.addEventListener('click',e=>{if(!choosingPoint)return;const r=plot.getBoundingClientRect();const x=(e.clientX-r.left)/r.width*100;const y=(e.clientY-r.top)/r.height*100;const p={lng:bounds.minX+(x-5)/90*(bounds.maxX-bounds.minX),lat:bounds.maxY-(y-8)/84*(bounds.maxY-bounds.minY)};if(validPoint(p))selectPoint(p);});
  }

  function selectPoint(point) {
    choosingPoint=false;chosenPoint={lng:Number(point.lng.toFixed(6)),lat:Number(point.lat.toFixed(6))};
    document.querySelector('#album-coordinates').textContent=`${chosenPoint.lat.toFixed(5)}°, ${chosenPoint.lng.toFixed(5)}°`;
    document.querySelector('#album-map-status').hidden=true;
    const dialog=document.querySelector('#album-editor');if(!dialog.open)dialog.showModal();
  }

  function placeName(feature) {
    const p = feature.properties || {};
    return [...new Set([p.name, p.city, p.county, p.state].filter(Boolean))].join(' · ') || '未命名地点';
  }

  function focusSearchResult(feature) {
    if (offline) { const [lng,lat]=feature.geometry.coordinates;const point={lng,lat,place:placeName(feature)};renderOffline(point);if(choosingPoint)selectPoint(point);return; }
    if (!map) { pendingSearchFeature = feature; return; }
    pendingSearchFeature = null;
    const [lng, lat] = feature.geometry.coordinates;
    const type = feature.properties?.osm_value;
    const zoom = ['city', 'town', 'village', 'suburb'].includes(type) ? 11 : type === 'state' ? 6 : 14;
    searchMarker?.remove();
    searchMarker = new window.albumMapLibre.Marker({ color: '#db805c' }).setLngLat([lng, lat]).addTo(map);
    map.flyTo({ center: [lng, lat], zoom, essential: true });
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
      if (!placeIndex) {
        const localResponse = await fetch('album-places.json', { signal: request.signal });
        if (localResponse.ok) placeIndex = (await localResponse.json()).places;
      }
      if (request !== searchRequest || !mountedNode) return;
      const normalized = query.replace(/(省|市|自治区|自治州|特别行政区)$/u, '');
      const localMatches = Object.entries(placeIndex || {})
        .filter(([name]) => name === normalized || name === query || name.includes(normalized))
        .sort(([a], [b]) => Number(b === normalized || b === query) - Number(a === normalized || a === query))
        .slice(0, 6)
        .map(([name, point]) => ({ properties: { name, osm_value: 'city' }, geometry: { type: 'Point', coordinates: [point.lng, point.lat] } }));
      if (localMatches.length) { showSearchResults(localMatches, results); return; }
      results.textContent = '正在查询更详细的地点…';
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '6');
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
        feature.geometry.coordinates.every(Number.isFinite));
      showSearchResults(matches, results);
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
      caption.textContent = map ? '选择地点：' : '已找到地点，地图加载后自动定位：';
      results.append(caption);
      matches.forEach((feature, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = placeName(feature);
        button.addEventListener('click', () => {
          focusSearchResult(feature);
          results.querySelectorAll('button').forEach((item) => item.classList.toggle('active', item === button));
        }, { signal: listeners.signal });
        results.append(button);
        if (index === 0) button.click();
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

  async function loadPhotos() {
    const currentGeneration=generation;
    let published = [];
    try {
      const response = await fetch('album-data.json');
      if (response.ok) published = (await response.json()).photos || [];
    } catch (_) {}
    let drafts = [];
    try { drafts = await readDrafts(); }
    catch (_) { const status=document.querySelector('#album-map-status');if(status)status.textContent = '浏览器未开放本地存储；地图仍可浏览。'; }
    if(currentGeneration!==generation)return;
    draftIds = new Set(drafts.map((photo) => photo.id));
    photos = [...new Map([...published, ...drafts].map((photo) => [photo.id, photo])).values()]
      .filter((photo) => photo.image);
    renderPhotos();
  }

  function renderSelected(photo) {
    const box = document.querySelector('#album-selected');
    if (!box) return;
    box.replaceChildren();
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
    if(validPoint(photo)){const same=photos.filter(p=>validPoint(p)&&Math.abs(p.lat-photo.lat)<.01&&Math.abs(p.lng-photo.lng)<.01);if(same.length>1){const group=document.createElement('div');group.className='album-group';same.forEach(p=>{const b=document.createElement('button');b.type='button';b.textContent=p.title;b.addEventListener('click',()=>renderSelected(p));group.append(b);});box.append(group);}}
  }

  function focusPhoto(photo) {
    renderSelected(photo);
    if (!validPoint(photo)) return;
    if(offline)renderOffline(photo);else map?.flyTo({ center: [photo.lng, photo.lat], zoom: Math.max(map.getZoom(), 9), essential: true });
  }

  function showChina() {
    if(offline){offlineCenter=null;offlineZoom=1;renderOffline();return;}
    map?.fitBounds(CHINA_BOUNDS, { padding: 28, maxZoom: 3.8, duration: 500 });
  }

  function renderPhotos() {
    const list = document.querySelector('#album-photo-list');
    const count = document.querySelector('#album-count');
    if (!list || !count) return;
    count.textContent = `${photos.length} 张 · ${photos.filter(validPoint).length} 已定位`;
    list.replaceChildren();
    if (!photos.length) {
      const empty = document.createElement('p');
      empty.className = 'album-empty';
      empty.textContent = '还没有标记照片。你可以先添加一张。';
      list.append(empty);
    }
    const filter=document.querySelector('#album-filter')?.value||'all';
    photos.filter(p=>filter==='all'||(filter==='placed'&&validPoint(p))||(filter==='unplaced'&&!validPoint(p))||(filter==='draft'&&draftIds.has(p.id))).forEach((photo) => {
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
      text.append(title, place);
      button.append(image, text);
      button.addEventListener('click', () => focusPhoto(photo), { signal: listeners.signal });
      row.append(button);
      if (draftIds.has(photo.id)) {
        const edit=document.createElement('button');edit.type='button';edit.className='album-photo-delete';edit.textContent='定位/编辑';edit.addEventListener('click',()=>prepareEditor(photo.image,photo.title,photo),{signal:listeners.signal});row.append(edit);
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
    photos.filter(validPoint).forEach((photo) => {
      const pin = document.createElement('button');
      pin.className = 'album-map-pin';
      pin.type = 'button';
      pin.setAttribute('aria-label', `${photo.place || '地点'}：${photo.title}`);
      const thumbnail = document.createElement('img');
      thumbnail.src = photo.image;
      thumbnail.alt = '';
      pin.append(thumbnail);
      pin.addEventListener('click', (event) => { event.stopPropagation(); focusPhoto(photo); }, { signal: listeners.signal });
      markers.push(new window.albumMapLibre.Marker({ element: pin, anchor: 'bottom' }).setLngLat([photo.lng, photo.lat]).addTo(map));
    });
  }

  function prepareEditor(image = '', title = '', photo = null) {
    const dialog = document.querySelector('#album-editor');
    existingImage = image;
    editingId = photo?.id || null;
    choosingPoint = false;
    chosenPoint = validPoint(photo) ? {lng:photo.lng,lat:photo.lat} : null;
    previewMarker?.remove();
    previewMarker = null;
    document.querySelector('#album-title').value = title;
    document.querySelector('#album-place').value = photo?.place || '';
    document.querySelector('#album-file').value = '';
    document.querySelector('#album-file-label').hidden = Boolean(image);
    document.querySelector('#album-coordinates').textContent = chosenPoint ? `${chosenPoint.lat.toFixed(5)}°, ${chosenPoint.lng.toFixed(5)}°` : '尚未选择地点';
    document.querySelector('#album-editor-error').textContent = '';
    dialog.showModal();
  }

  async function compressImage(file) {
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name)) throw new Error('请选择图片文件。');
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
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
    document.querySelector('#album-place-search').addEventListener('submit', searchPlace, { signal });
    document.querySelector('#album-add').addEventListener('click', () => prepareEditor(), { signal });
    const batchDialog=document.querySelector('#album-batch-editor');batch=[];batchBusy=false;
    document.querySelector('#album-batch').addEventListener('click',()=>{renderBatch();batchDialog.showModal();},{signal});
    document.querySelector('#batch-close').addEventListener('click',()=>batchDialog.close(),{signal});
    batchDialog.addEventListener('cancel',e=>{if(batchBusy)e.preventDefault();},{signal});
    for(const id of ['batch-files','batch-folder']) document.getElementById(id).addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';addBatchFiles(files);},{signal});
    const drop=document.querySelector('#batch-drop');drop.addEventListener('dragover',e=>e.preventDefault(),{signal});drop.addEventListener('drop',e=>{e.preventDefault();addBatchFiles([...e.dataTransfer.files]);},{signal});
    document.querySelector('#batch-clear').addEventListener('click',()=>{batch=[];renderBatch();},{signal});
    document.querySelector('#batch-apply-missing').addEventListener('click',()=>assignBatch(false),{signal});document.querySelector('#batch-apply-all').addEventListener('click',()=>assignBatch(true),{signal});
    document.querySelector('#batch-save').addEventListener('click',async()=>{if(batchBusy||!batch.length)return;batchBusy=true;renderBatch();try{const known=new Set((await readDrafts()).map(p=>p.sourceKey).filter(Boolean));const items=batch.filter(p=>!known.has(p.sourceKey));await writeBatch(items);batch=[];batchBusy=false;renderBatch();batchDialog.close();await loadPhotos();status.hidden=false;status.textContent=`已保存 ${items.length} 张草稿，重复文件未再次导入。`;}catch(e){batchBusy=false;renderBatch();document.querySelector('#batch-status').textContent='保存失败：存储空间可能不足，可分批导入。待导入照片仍保留。';}},{signal});
    loadPlaces().then(places=>{if(generation!==currentGeneration)return;const list=document.querySelector('#album-city-options');Object.keys(places).sort((a,b)=>a.localeCompare(b,'zh')).forEach(name=>{const option=document.createElement('option');option.value=name;list.append(option);});if(offline)renderOffline();}).catch(()=>{});
    document.querySelectorAll('.album-place-existing').forEach((button) => {
      button.addEventListener('click', () => {
        const caption = document.querySelector(`[data-editable="${button.dataset.caption}"]`);
        prepareEditor(button.dataset.image, caption?.textContent?.trim() || '一张照片');
      }, { signal });
    });
    document.querySelector('#album-editor-close').addEventListener('click', () => dialog.close(), { signal });
    document.querySelector('#album-pick-place').addEventListener('click', () => {
      if (!map && !offline) { document.querySelector('#album-editor-error').textContent = '地图仍在加载，请稍后再选点。'; return; }
      choosingPoint = true;
      dialog.close();
      status.textContent = '请在地图上点击照片拍摄的位置';
      status.hidden = false;
    }, { signal });
    document.querySelector('#album-city-place').addEventListener('click',async()=>{try{const pt=await cityPoint(document.querySelector('#album-place').value);if(!pt)throw new Error('未找到城市，请输入完整城市名称');selectPoint(pt);if(offline)renderOffline(pt);else map?.flyTo({center:[pt.lng,pt.lat],zoom:10});}catch(e){document.querySelector('#album-editor-error').textContent=e.message;}},{signal});
    document.querySelector('#album-import').addEventListener('click',()=>document.querySelector('#album-import-file').click(),{signal});
    document.querySelector('#album-import-file').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.photos))throw new Error('无效相册文件');const items=data.photos.filter(p=>p&&typeof p.id==='string'&&typeof p.title==='string'&&typeof p.image==='string'&&(/^(data:image\/(jpeg|png|webp);base64,)/i.test(p.image)||/^[\w-]+\.(jpe?g|png|webp)$/i.test(p.image))&&((p.lat==null&&p.lng==null)||validPoint(p)));const existing=new Set((await readDrafts()).map(p=>p.id));const fresh=items.filter(p=>!existing.has(p.id));await writeBatch(fresh);await loadPhotos();status.hidden=false;status.textContent=`已恢复 ${fresh.length} 张本地草稿，原有草稿未覆盖。`;}catch(_){status.hidden=false;status.textContent='恢复失败：请选择有效的相册 JSON 文件。';}},{signal});
    document.querySelector('#album-reset-view').addEventListener('click', showChina, { signal });
    document.querySelector('#album-filter').addEventListener('change',renderPhotos,{signal});
    document.querySelector('#album-zoom-in').addEventListener('click',()=>{if(offline){offlineZoom=Math.min(8,offlineZoom*1.5);renderOffline();}else map?.zoomIn();},{signal});
    document.querySelector('#album-zoom-out').addEventListener('click',()=>{if(offline){offlineZoom=Math.max(1,offlineZoom/1.5);renderOffline();}else map?.zoomOut();},{signal});
    document.querySelector('#album-export').addEventListener('click', async () => {
      const drafts = await readDrafts();
      const file = new Blob([JSON.stringify({ version: 1, photos: drafts }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = '地图相册-待发布.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, { signal });
    document.querySelector('#album-editor-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = document.querySelector('#album-title').value.trim();
      const place = document.querySelector('#album-place').value.trim();
      const file = document.querySelector('#album-file').files[0];
      const error = document.querySelector('#album-editor-error');
      if (!existingImage && !file) { error.textContent = '请选择一张照片。'; return; }
      try {
        const image = existingImage || await compressImage(file);
        const automatic = chosenPoint || (place ? await cityPoint(place).catch(()=>null) : null) || (file ? await readGPS(file) : null);
        const original=photos.find(p=>p.id===editingId)||{};
        const photo = { ...original, id: editingId || crypto.randomUUID(), title, place, image, lng: automatic?.lng ?? null, lat: automatic?.lat ?? null };
        await writeDraft(photo);
        dialog.close();
        previewMarker?.remove();
        previewMarker = null;
        await loadPhotos();
        focusPhoto(photo);
      } catch (_) { error.textContent = '保存失败，请检查图片或浏览器存储空间。'; }
    }, { signal });

    offline=true;offlineCenter=null;offlineZoom=1;status.hidden=true;renderOffline();await loadPhotos();if(currentGeneration!==generation)return;
    fetch('album-land.json').then(r=>{if(!r.ok)throw new Error('land');return r.json();}).then(data=>{if(currentGeneration===generation){landRings=data.rings||[];if(offline)renderOffline();}}).catch(()=>{});
    document.querySelector('#album-online-map').addEventListener('click', async () => {
    if(!offline)return;
    const button=document.querySelector('#album-online-map');button.disabled=true;status.hidden=false;status.textContent='正在加载详细地图…';
    try {
      if (!document.querySelector('#maplibre-album-css')) {
        const css = document.createElement('link');
        css.id = 'maplibre-album-css';
        css.rel = 'stylesheet';
        css.href = MAPLIBRE_CSS;
        document.head.append(css);
      }
      const library = await Promise.race([import(MAPLIBRE_URL),new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),10000))]);
      if (currentGeneration !== generation || !container.isConnected) return;
      window.albumMapLibre = library;
      container.replaceChildren();container.classList.remove('offline-map');offline=false;
      map = new library.Map({ container, style: MAP_STYLE, center: [104, 35], zoom: 3.2, minZoom: 2, maxZoom: 18, attributionControl: true });
      showChina();
      if (pendingSearchFeature) focusSearchResult(pendingSearchFeature);
      map.addControl(new library.NavigationControl({ showCompass: false }), 'top-right');
      slowMapTimer = setTimeout(() => {
        if (!status.hidden) {
          status.textContent = '底图加载较慢；仍可搜索地名，稍后会自动显示。';
          status.classList.add('slow');
        }
      }, 5000);
      const loaded=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('map timeout')),12000);map.once('load',()=>{clearTimeout(timer);resolve(true);});});
      if(currentGeneration!==generation)return;
      clearTimeout(slowMapTimer);status.hidden=true;renderPhotos();button.textContent='详细地图已加载';
      map.on('click', (event) => {
        if (choosingPoint) {
          choosingPoint = false;
          chosenPoint = { lng: Number(event.lngLat.lng.toFixed(6)), lat: Number(event.lngLat.lat.toFixed(6)) };
          document.querySelector('#album-coordinates').textContent = `${chosenPoint.lat.toFixed(5)}° N, ${chosenPoint.lng.toFixed(5)}° E`;
          previewMarker?.remove();
          previewMarker = new library.Marker({ color: '#7ca76d' }).setLngLat([chosenPoint.lng, chosenPoint.lat]).addTo(map);
          status.hidden = true;
          dialog.showModal();
        } else {
          map.easeTo({ center: event.lngLat, zoom: Math.min(map.getZoom() + 0.7, 15) });
        }
      });
      await loadPhotos();
    } catch (_) {
      if (currentGeneration !== generation) return;
      map?.remove();map=null;offline=true;renderOffline();button.disabled=false;
      status.hidden = false;
      status.textContent = '详细地图未能加载，已保留离线地点示意；导入、搜索城市和编辑照片不受影响。';
    }
    },{signal});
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
    mountedNode = null;
    choosingPoint = false;
  }

  window.mountAlbumMap = mount;
  window.unmountAlbumMap = unmount;
  mount();
})();


