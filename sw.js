const C='cm-v55';
try{importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js','https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
 firebase.initializeApp({apiKey:"AIzaSyDHHJLDM89nYmvF4rJlNRt5dPAOnbqWnY4",authDomain:"cinematch-634ce.firebaseapp.com",projectId:"cinematch-634ce",storageBucket:"cinematch-634ce.firebasestorage.app",messagingSenderId:"611751049355",appId:"1:611751049355:web:8929ec4deadad259fbfc8e"});
 firebase.messaging().onBackgroundMessage(p=>{if(p.notification)return;const d=p.data||{};return self.registration.showNotification(d.title||'Ciné-match',{body:d.body||'',icon:d.icon||'icon-192.png',badge:d.icon||'icon-192.png',tag:d.tag||undefined,renotify:!!d.tag,data:{url:d.url||'./#swiper'}})});
}catch(e){}
self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'./#swiper';e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c){if('navigate' in c&&u.includes('ohana'))c.navigate(u).catch(()=>{});return c.focus()}}return clients.openWindow(u)}))});
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 if(u.pathname.match(/\.(jpg|png)$/)){e.respondWith(caches.open(C).then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(n=>{c.put(e.request,n.clone());return n}))));return}
 const fresh=e.request.mode==='navigate'||/\.(html|js|json|ics)$|\/$/.test(u.pathname);
 e.respondWith(fetch(fresh?new Request(e.request.url,{cache:'no-cache',credentials:'same-origin'}):e.request).catch(()=>caches.match(e.request,{ignoreSearch:true})))});
