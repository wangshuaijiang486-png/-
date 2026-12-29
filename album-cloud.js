const endpoint = 'https://ndwtpdmezqtzxsdibobn.supabase.co';
const publicKey = 'sb_publishable_sk1UelV8N_gGQRSHsWxoYA_oHuVUean';
const bucket = '/storage/v1/object/forest-covers/';
const table = '/rest/v1/forest_albums';
let session;
const fields = ['title','place','lat','lng','precision','albumUrl','start','end','count','tags','description'];

async function request(path, options = {}, token = session?.access_token) {
  const headers = new Headers(options.headers);
  headers.set('apikey',publicKey);
  if (token) headers.set('Authorization','Bearer '+token);
  const response = await fetch(endpoint+path,{...options,headers,cache:'no-store',referrerPolicy:'no-referrer'});
  if (!response.ok) {
    const error = new Error('云端请求失败，请检查网络后重试。');
    error.status=response.status;
    if (response.status===401) error.message='登录已过期，请重新登录。';
    if (response.status===409) error.message='记录已存在，请刷新并核对原记录。';
    throw error;
  }
  return response;
}
function json(method,body) {
  return {method,headers:{'Content-Type':'application/json','Prefer':'return=representation'},body:JSON.stringify(body)};
}
export {request,json};
export function isOwner() {
  return !!session && session.until>Date.now();
}
export async function loginOwner(credentials,signal) {
  const result=await (await request('/auth/v1/token?grant_type=password',{...json('POST',credentials),signal},null)).json();
  const owner=await (await request('/rest/v1/rpc/forest_is_owner',{...json('POST',{}),signal},result.access_token)).json();
  if(owner!==true||signal.aborted)throw Error();
  session={access_token:result.access_token,until:Date.now()+result.expires_in*1000};
}
export function logoutOwner() {
  const token=session?.access_token;
  session=null;
  if(token)request('/auth/v1/logout?scope=local',{method:'POST'},token).catch(()=>{});
}
function metadata(record) {
  return Object.fromEntries(fields.filter(k=>record[k]!=null).map(k=>[k,record[k]]));
}
async function encode(blob) {
  const reader=new FileReader();
  return new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export async function connect({signal,reload,drafts,compress,backup}) {
  if (!endpoint || !publicKey) return null;
  const byId=id=>document.getElementById(id);
  const panel=byId('forest-sync');
  const status=byId('sync-status');
  const login=byId('sync-login');
  const migration=byId('sync-migrate');
  const selector=byId('sync-level');
  let records=[];
  let epoch=0;
  let busy=false;
  let currentRequest;
  let lastSync=0;
  let ready=false;
  const notify=text=>{if(!signal.aborted)status.textContent=text;};
  function showAccount() {
    for(const element of panel.querySelectorAll('[data-owner]')) element.hidden=!session;
    byId('login-open').hidden=!!session;
    selector.parentElement.hidden=!session;
  }
  async function fetchCover(path) {
    if(!/^[a-f0-9-]{36}\.jpg$/.test(path)) throw Error('封面路径无效');
    const response=await request('/storage/v1/object/authenticated/forest-covers/'+path,{signal});
    return encode(await response.blob());
  }
  async function sync() {
    const version=++epoch;
    const cached=new Map(records.map(r=>[r.cloud.cover,r.image]));
    const next=[];
    let missing=0;
    try {
      let cursor='';
      while(true) {
        const params=new URLSearchParams({select:'id,details,cover,visible,revision',order:'id',limit:'100'});
        if(cursor)params.set('id','gt.'+cursor);
        const rows=await (await request(table+'?'+params,{signal})).json();
        for(let i=0;i<rows.length;i+=5) {
          if(signal.aborted||epoch!==version)return;
          const page=await Promise.all(rows.slice(i,i+5).map(async row=>{
            try {
              const image=cached.get(row.cover)||await fetchCover(row.cover);
              return {id:row.id,...metadata(row.details),image,cloud:{cover:row.cover,visible:row.visible,revision:row.revision}};
            } catch {missing++;return null;}
          }));
          next.push(...page.filter(Boolean));
        }
        if(rows.length<100)break;
        cursor=rows.at(-1).id;
      }
      if(signal.aborted||epoch!==version)return;
      records=next;
      ready=!missing;
      lastSync=Date.now();
      await reload();
      notify((session?'站主 · ':'访客 · ')+records.length+' 条云端足迹'+(missing?'，另有 '+missing+' 张封面加载失败，请刷新。':''));
    } catch(error) {
      if(version!==epoch||signal.aborted)return;
      ready=false;
      if(error.status===401 && session) {
        session=null;
        records=[];
        showAccount();
        await reload();
      }
      notify(error.message);
    }
  }
  function refresh() {
    if(!currentRequest) currentRequest=sync().finally(()=>{currentRequest=null;});
    return currentRequest;
  }
  async function save(photo,level,replaceCover) {
    if(!session)throw Error('请先登录站主账号。');
    if (busy)throw Error('正在保存，请稍候。');
    busy=true;
    const user=session;
    try {
      const previous=photo.cloud;
      let cover=previous?.cover;
      if (!cover || replaceCover) {
        const bundled=['avatar-sunset.jpg','forest-home.jpg','forest.jpeg'].includes(photo.image);
        if(!bundled && !/^data:image\/(jpeg|png|webp);base64,/i.test(photo.image)) throw Error('请重新选择本机封面。');
        const image=await (await fetch(photo.image)).blob();
        const compressed=await compress(image,960);
        const blob=await (await fetch(compressed)).blob();
        cover=crypto.randomUUID()+'.jpg';
        await request(bucket+cover,{method:'POST',body:blob,headers:{'Content-Type':'image/jpeg','cache-control':'0'}});
      }
      if(user!==session||signal.aborted)throw Error('请重新登录后保存。');
      const details=metadata(photo);
      const body={cover,visible:level==='public',details};
      const match=new URLSearchParams({id:'eq.'+photo.id,revision:'eq.'+previous?.revision});
      const response=previous
        ? await request(table+'?'+match,json('PATCH',body))
        : await request(table,json('POST',{...body,id:photo.id}));
      const [saved]=await response.json();
      if(!saved)throw Error('另一台设备已更新这条记录。请保留修改内容，刷新后重新编辑。');
      if(user!==session||signal.aborted)return;
      epoch++;
      photo.cloud={cover,visible:body.visible,revision:saved.revision};
      records=[photo,...records.filter(r=>r.id!==photo.id)];
      notify(body.visible?'已公开，访客可以查看。':'已同步，仅站主可见。');
    } finally {busy=false;}
  }
  panel.hidden=false;
  for(const button of panel.querySelectorAll('[data-close]')) button.onclick=()=>button.closest('dialog').close();
  showAccount();
  byId('login-open').onclick=()=>login.showModal();
  byId('sync-refresh').onclick=refresh;
  login.querySelector('form').onsubmit=async e=>{
    e.preventDefault();
    const button=e.target.querySelector('[type=submit]');
    button.disabled=true;
    try {
      const credentials={email:byId('sync-email').value.trim(),password:byId('sync-pass').value};
      await loginOwner(credentials,signal);
      ready=false;
      login.close();
      showAccount();
      await sync();
    } catch {byId('login-error').textContent='无法验证站主，请检查账号、密码和网络。';}
    finally {button.disabled=false;byId('sync-pass').value='';}
  };
  login.onclose=()=>{byId('sync-pass').value='';byId('login-error').textContent='';};
  async function logout() {
    logoutOwner();
    epoch++;
    records=[];
    ready=false;
    showAccount();
    migration.close();
    byId('album-editor').close();
    byId('album-editor-form').reset();
    await reload();
    await sync();
  }
  byId('sync-out').onclick=logout;
  const timer=setInterval(()=>{
    if(session && session.until<=Date.now())logout();
    else if(!document.hidden&&!busy&&Date.now()-lastSync>59000)refresh();
  },30000);
  signal.addEventListener('abort',()=>{clearInterval(timer);epoch++;},{once:true});
  window.addEventListener('focus',()=>{if(!busy&&Date.now()-lastSync>5000)refresh();},{signal});
  byId('migrate-open').onclick=async()=>{
    if (!ready) {
      notify('请先刷新云端并等待所有封面载入后再迁移。');
      return;
    }
    const list=byId('sync-list');
    list.replaceChildren();
    const items=(await drafts()).filter(r=>!records.some(other=>other.id===r.id));
    const checks=items.map(item=>{
      const label=document.createElement('label');
      const check=document.createElement('input');
      check.type='checkbox';
      label.append(check,document.createTextNode(item.title+' · '+(item.place||'待定位')));
      list.append(label);
      return check;
    });
    byId('sync-result').textContent=items.length?'勾选要备份并同步的项目。':'没有待迁移的本机记录。';
    const submit=byId('migrate-save');
    submit.disabled=!items.length;
    submit.onclick=async()=>{
      const selected=items.filter((_,i)=>checks[i].checked&&!checks[i].disabled);
      if(!selected.length)return;
      submit.disabled=true;
      backup(items);
      let done=0;
      try {
        for(const item of selected) {
          if(!migration.open||signal.aborted)break;
          await save({...item,cloud:null},'private',true);
          const check=checks[items.indexOf(item)];
          check.disabled=true;
          check.checked=false;
          done++;
          byId('sync-result').textContent='已同步 '+done+' / '+selected.length;
        }
        await reload();
      } catch(error) {
        byId('sync-result').textContent='已完成 '+done+' 条。'+error.message;
        await reload();
      } finally {submit.disabled=false;}
    };
    migration.showModal();
  };
  if(session && session.until<=Date.now()){session=null;showAccount();}
  setTimeout(()=>{if(!signal.aborted)refresh();},0);
  return {save,items:()=>records,owner:()=>!!session,ready:()=>ready};
}
