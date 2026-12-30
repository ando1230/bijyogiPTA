/* 美女木小学校PTAポータル：Supabase接続部分。
   元のページが使っていた claude.use('db' / 'user' / 'assets' / 'downloads') と同じ形で動くようにしてある。 */
(function(){
'use strict';
var URL_BASE='https://tamshexycamnnggdphol.supabase.co';
var KEY='sb_publishable_JQo9IHdEXgkB9-CP_7i1qA_QHKcl0wk';
var POLL_MS=10000;
window.ASSET_BASE=URL_BASE+'/storage/v1/object/public/assets/';

var store=null;try{store=window.localStorage;}catch(e){}
function getPass(){try{return store?store.getItem('pta_pass')||'':'';}catch(e){return '';}}
function setPass(v){try{if(store){if(v)store.setItem('pta_pass',v);else store.removeItem('pta_pass');}}catch(e){}}

function hdr(extra){var h={'apikey':KEY};for(var k in (extra||{}))h[k]=extra[k];return h;}
async function rest(path,opt){
  opt=opt||{};opt.headers=hdr(opt.headers);
  var r=await fetch(URL_BASE+path,opt);
  if(!r.ok){var t='';try{t=await r.text();}catch(e){}var err=new Error('http_'+r.status+' '+t);err.code=(t.indexOf('bad_pass')>=0)?'bad_pass':'http_'+r.status;throw err;}
  return r;
}
async function rpc(name,args){
  var r=await rest('/rest/v1/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});
  var t=await r.text();return t?JSON.parse(t):null;
}

/* ---- 手元のコピー（読み込んだデータ） ---- */
var cache={};            // path -> {id,collection,data}
var subs=[];             // {kind:'doc'|'col', key, cb, err, sig}
var loaded=false, lastErr=null, adminOK=false;

function rowsToCache(rows,keepContacts){
  var n={};
  rows.forEach(function(r){n[r.path]={id:r.id,collection:r.collection,data:r.data};});
  if(keepContacts){Object.keys(cache).forEach(function(p){if(cache[p].collection==='contacts'&&!n[p]&&!keepContacts.replaced)n[p]=cache[p];});}
  return n;
}
async function pull(){
  try{
    var r=await rest('/rest/v1/docs?select=path,collection,id,data&collection=neq.contacts&limit=5000');
    var rows=await r.json();
    var n={};rows.forEach(function(x){n[x.path]={id:x.id,collection:x.collection,data:x.data};});
    if(adminOK){
      try{var c=await rpc('contacts_read',{p:getPass()});(c||[]).forEach(function(x){n[x.path]={id:x.id,collection:x.collection,data:x.data};});}catch(e){}
    }
    cache=n;loaded=true;lastErr=null;notify();
  }catch(e){lastErr=e;subs.forEach(function(s){if(s.err)try{s.err(e);}catch(x){}});}
}
function mkDoc(path,p){var c=p||cache[path];var d=c?JSON.parse(JSON.stringify(c.data)):undefined;var id=path.split('/').pop();return {id:id,exists:!!c,data:function(){return d;}};}
function colDocs(name){
  return Object.keys(cache).filter(function(p){return cache[p].collection===name;}).sort().map(function(p){return mkDoc(p);});
}
function sigOf(s){
  if(s.kind==='doc'){var c=cache[s.key];return c?JSON.stringify(c.data):'∅';}
  return Object.keys(cache).filter(function(p){return cache[p].collection===s.key;}).sort().map(function(p){return p+JSON.stringify(cache[p].data);}).join('|');
}
function fire(s){
  var snap;
  if(s.kind==='doc'){snap=mkDoc(s.key);snap.metadata={fromCache:false};}
  else{snap={docs:colDocs(s.key),metadata:{fromCache:false}};}
  try{s.cb(snap);}catch(e){console.error(e);}
}
function notify(force){
  subs.forEach(function(s){var g=sigOf(s);if(force||g!==s.sig){s.sig=g;fire(s);}});
}
setInterval(function(){if(document.visibilityState!=='hidden')pull();},POLL_MS);
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')pull();});

function newId(){var a='abcdefghijklmnopqrstuvwxyz0123456789',s='';var r=new Uint8Array(20);crypto.getRandomValues(r);for(var i=0;i<20;i++)s+=a[r[i]%36];return s;}
function clone(o){return JSON.parse(JSON.stringify(o));}

async function write(path,data,mode){
  var pass=getPass();
  if(!pass){var e=new Error('bad_pass');e.code='invalid_argument';throw e;}
  try{await rpc('doc_write',{p:pass,_path:path,_data:data,_mode:mode});}
  catch(e){if(e.code==='bad_pass')e.code='invalid_argument';throw e;}
  var coll=path.replace(/\/[^\/]*$/,''),id=path.split('/').pop();
  var cur=cache[path];
  cache[path]={id:id,collection:coll,data:(mode==='set'||!cur)?clone(data):Object.assign({},cur.data,clone(data))};
  notify();
}
async function remove(path){
  var pass=getPass();
  if(!pass){var e=new Error('bad_pass');e.code='invalid_argument';throw e;}
  try{await rpc('doc_delete',{p:pass,_path:path});}
  catch(e){if(e.code==='bad_pass')e.code='invalid_argument';throw e;}
  delete cache[path];notify();
}
function docRef(path){
  return {id:path.split('/').pop(),path:path,
    set:function(d){return write(path,d,'set');},
    update:function(d){return write(path,d,'merge');},
    delete:function(){return remove(path);},
    onSnapshot:function(cb,err){var s={kind:'doc',key:path,cb:cb,err:err,sig:null};subs.push(s);if(loaded){s.sig=sigOf(s);fire(s);}return function(){subs=subs.filter(function(x){return x!==s;});};}
  };
}
function colRef(name){
  return {
    doc:function(id){return docRef(name+'/'+(id||newId()));},
    add:async function(d){var id=newId();await write(name+'/'+id,d,'set');return {id:id};},
    onSnapshot:function(cb,err){var s={kind:'col',key:name,cb:cb,err:err,sig:null};subs.push(s);if(loaded){s.sig=sigOf(s);fire(s);}return function(){subs=subs.filter(function(x){return x!==s;});};}
  };
}
var dbNs={doc:docRef,collection:colRef};

/* ---- 画像・PDF ---- */
var assetsNs={
  upload:async function(blob){
    if(!getPass()){var e=new Error('bad_pass');e.code='invalid_argument';throw e;}
    var id=newId()+newId();
    var r=await fetch(URL_BASE+'/storage/v1/object/assets/'+id,{method:'POST',headers:hdr({'Content-Type':blob.type||'application/octet-stream','x-upsert':'false'}),body:blob});
    if(!r.ok){var t='';try{t=await r.text();}catch(x){}var er=new Error('upload '+r.status+' '+t);er.code='upload_failed';throw er;}
    return {id:id,url:window.ASSET_BASE+id,sizeBytes:blob.size,contentType:blob.type};
  },
  delete:async function(){/* 保存先の仕組み上、ファイルの削除はしません（一覧から外れるだけです） */}
};
var downloadsNs={
  save:async function(o){
    var url=URL.createObjectURL(o.data),a=document.createElement('a');
    a.href=url;a.download=o.filename||'download';document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(url);a.remove();},4000);
  }
};

/* ---- 権限（合言葉） ---- */
var userNs={canEdit:async function(){return adminOK;},isOwner:async function(){return adminOK;}};

async function checkAdmin(){
  var p=getPass();if(!p){adminOK=false;return;}
  try{adminOK=(await rpc('check_pass',{p:p}))===true;if(!adminOK)setPass('');}
  catch(e){adminOK=false;}
}

window.claude={
  use:async function(name){
    if(name==='db'){await ready();return dbNs;}
    if(name==='user'){await ready();return userNs;}
    if(name==='assets'){await ready();return adminOK?assetsNs:null;}
    if(name==='downloads')return downloadsNs;
    return null;
  }
};
var readyP=null;
function ready(){if(!readyP)readyP=(async function(){await checkAdmin();await pull();})();return readyP;}

/* ---- 編集ログインの小さな画面 ---- */
window.ptaLoginUI=function(){
  var who=document.getElementById('whoLabel');if(!who)return;
  var box=document.createElement('span');box.style.cssText='display:inline-flex;gap:8px;align-items:center;margin-left:10px';
  who.parentNode.insertBefore(box,who.nextSibling);
  function draw(){
    box.innerHTML='';
    if(adminOK){
      var b=document.createElement('button');b.type='button';b.className='btn ghost sm';b.textContent='ログアウト';
      b.onclick=function(){setPass('');location.reload();};box.appendChild(b);
    }else{
      var f=document.createElement('form');f.style.cssText='display:inline-flex;gap:6px;align-items:center';
      var i=document.createElement('input');i.type='password';i.placeholder='編集用の合言葉';i.autocomplete='current-password';i.setAttribute('aria-label','編集用の合言葉');i.style.cssText='width:150px;min-height:32px;padding:3px 8px';
      var s=document.createElement('button');s.type='submit';s.className='btn ghost sm';s.textContent='編集する';
      var m=document.createElement('span');m.className='hint';
      f.appendChild(i);f.appendChild(s);f.appendChild(m);box.appendChild(f);
      f.onsubmit=async function(e){
        e.preventDefault();var v=i.value;if(!v)return;m.textContent='確認中…';
        try{var ok=(await rpc('check_pass',{p:v}))===true;
          if(ok){setPass(v);location.reload();}else{m.textContent='合言葉が違います';}
        }catch(x){m.textContent='確認できませんでした';}
      };
    }
  }
  draw();
};
document.addEventListener('DOMContentLoaded',function(){
  ready().then(function(){window.ptaLoginUI();});
});
if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){});});}
})();
