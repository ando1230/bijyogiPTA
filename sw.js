/* 最新の内容を優先して読み込み、つながらないときだけ手元のコピーを使います。 */
var C='pta-shell-v1';
self.addEventListener('install',function(e){self.skipWaiting();});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',function(e){
  var r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==self.location.origin)return;
  e.respondWith(fetch(r).then(function(res){
    var c=res.clone();caches.open(C).then(function(ca){ca.put(r,c);});return res;
  }).catch(function(){return caches.match(r);}));
});
