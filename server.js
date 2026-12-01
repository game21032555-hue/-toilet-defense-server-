const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'users.json');
const DEV_NAME = 'gameGMTTD';
const DEV_PASSWORD = process.env.DEVELOPER_PASSWORD || '';
const rooms = new Map();
const clients = new Map();
let nextRoom = 1001, nextPid = 1;
function loadDb(){ try { const x=JSON.parse(fs.readFileSync(DATA_FILE,'utf8')); return x && x.users ? x : {users:{}}; } catch { return {users:{}}; } }
let db=loadDb();
function saveDb(){
  fs.mkdirSync(path.dirname(DATA_FILE),{recursive:true});
  const tmp=DATA_FILE+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(db)); fs.renameSync(tmp,DATA_FILE);
}
function norm(s){ return String(s||'').trim().toLowerCase(); }
function hash(p,salt){ return crypto.scryptSync(String(p),salt,64).toString('hex'); }
function validName(n){ return /^[A-Za-z0-9_]{3,14}$/.test(n); }
function validPass(p){ return /^\d{9,}$/.test(String(p||'')); }
function send(ws,o){ if(ws.readyState===1) ws.send(JSON.stringify(o)); }
function roomList(){ return [...rooms.values()].map(r=>({id:r.id,n:r.players.size,max:20})); }
function leave(ws){
 const c=clients.get(ws); if(!c||!c.room)return;
 const r=rooms.get(c.room); if(r){r.players.delete(c.pid); for(const p of r.players.values())send(p.ws,{t:'pl',pid:c.pid}); if(!r.players.size)rooms.delete(r.id);}
 c.room=null; c.pid=null;
}
function join(ws,msg){
 const c=clients.get(ws); if(!c||!c.auth){send(ws,{t:'err',m:'กรุณาเข้าสู่ระบบก่อน'});return;}
 leave(ws);
 let r=msg.s?rooms.get(Number(msg.s)):null;
 if(msg.s&&!r){send(ws,{t:'err',m:'ไม่พบหมายเลขเซิร์ฟเวอร์'});return;}
 if(!r){r=[...rooms.values()].find(x=>x.players.size<20);}
 if(!r){r={id:nextRoom++,players:new Map(),match:null};rooms.set(r.id,r);}
 if(r.players.size>=20){send(ws,{t:'err',m:'เซิร์ฟเวอร์เต็ม'});return;}
 const pid=nextPid++; c.room=r.id;c.pid=pid;c.name=c.name||'ผู้เยี่ยมชม';
 const others=[...r.players.values()].map(p=>({pid:p.pid,name:p.name,x:0,y:0,z:0,l:'L'}));
 r.players.set(pid,{ws,pid,name:c.name});
 send(ws,{t:'joined',s:r.id,pid,players:others});
 for(const p of r.players.values()) if(p.pid!==pid) send(p.ws,{t:'pj',pid,name:c.name,x:0,y:0,z:0,l:'L'});
}
function auth(ws,msg){
 const c=clients.get(ws);
 if(msg.action==='guest'){
   c.auth=true;c.role='guest';c.name='ผู้เยี่ยมชม-'+String(nextPid++);send(ws,{t:'auth_ok',name:c.name,role:'guest'});return;
 }
 const name=String(msg.name||'').trim(), password=String(msg.password||''), key=norm(name);
 if(!validName(name)){send(ws,{t:'auth_error',message:'ชื่อผู้เล่นต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ ความยาว 3-14 ตัว'});return;}
 if(!validPass(password)){send(ws,{t:'auth_error',message:'รหัสผ่านต้องเป็นตัวเลขอย่างน้อย 9 หลัก'});return;}
 if(key===norm(DEV_NAME)){
   if(!DEV_PASSWORD){send(ws,{t:'auth_error',message:'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า DEVELOPER_PASSWORD'});return;}
   const salt=process.env.DEVELOPER_SALT || 'toilet-defense-developer-v1';
   if(!crypto.timingSafeEqual(Buffer.from(hash(password,salt),'hex'),Buffer.from(hash(DEV_PASSWORD,salt),'hex'))){send(ws,{t:'auth_error',message:'รหัสผ่านผู้พัฒนาไม่ถูกต้อง'});return;}
   c.auth=true;c.role='developer';c.name=DEV_NAME;send(ws,{t:'auth_ok',name:DEV_NAME,role:'developer'});return;
 }
 const existing=db.users[key];
 if(existing){
   const a=Buffer.from(hash(password,existing.salt),'hex'), b=Buffer.from(existing.hash,'hex');
   if(a.length!==b.length||!crypto.timingSafeEqual(a,b)){send(ws,{t:'auth_error',message:'รหัสผ่านไม่ถูกต้อง'});return;}
 } else {
   const salt=crypto.randomBytes(16).toString('hex');
   db.users[key]={name,passwordHint:'numeric-9plus',salt,hash:hash(password,salt),createdAt:Date.now()};
   try{saveDb();}catch(e){delete db.users[key];send(ws,{t:'auth_error',message:'บันทึกบัญชีไม่ได้ กรุณาลองใหม่'});return;}
 }
 c.auth=true;c.role='player';c.name=name;send(ws,{t:'auth_ok',name,role:'player'});
}
const server=http.createServer((req,res)=>{
 if(req.url==='/health'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,users:Object.keys(db.users).length,rooms:rooms.size}));}
 res.writeHead(200,{'content-type':'text/plain; charset=utf-8'});res.end('Toilet Defense Multiplayer Server is running');
});
const wss=new WebSocketServer({server});
wss.on('connection',ws=>{
 clients.set(ws,{auth:false,role:null,name:null,room:null,pid:null});
 ws.on('message',raw=>{
  let m;try{m=JSON.parse(raw.toString())}catch{return;}
  const c=clients.get(ws); if(!c)return;
  if(m.t==='auth'){auth(ws,m);return;}
  if(m.t==='list'){send(ws,{t:'list',servers:roomList()});return;}
  if(m.t==='join'){join(ws,m);return;}
  if(m.t==='leave'){leave(ws);send(ws,{t:'list',servers:roomList()});return;}
  if(!c.auth){send(ws,{t:'err',m:'กรุณาเข้าสู่ระบบก่อน'});return;}
  const r=c.room&&rooms.get(c.room); if(!r)return;
  if(m.t==='pos'){const p=r.players.get(c.pid);if(!p)return;for(const q of r.players.values())if(q.pid!==c.pid)send(q.ws,{t:'p',pid:c.pid,x:m.x,y:m.y,z:m.z,ry:m.ry,l:m.l});}
  else if(m.t==='chat'){for(const p of r.players.values())send(p.ws,{t:'chat',n:c.name,m:String(m.m||'').slice(0,100)});}
  else if(m.t==='admin_event'){
    if(c.role!=='developer'){send(ws,{t:'err',m:'ไม่มีสิทธิ์ผู้พัฒนา'});return;}
    const event={title:String(m.title||'').slice(0,50),description:String(m.description||'').slice(0,240),createdAt:Date.now()};
    if(!event.title){send(ws,{t:'err',m:'กรอกชื่ออีเวนต์'});return;}
    for(const q of wss.clients)send(q,{t:'event',...event});
    send(ws,{t:'admin_ok',action:'event'});
  }
  else if(m.t==='mopen'){if(c.role!=='developer'&&m.admin){send(ws,{t:'err',m:'ไม่มีสิทธิ์'});return;} }
 });
 ws.on('close',()=>{leave(ws);clients.delete(ws);});
});
server.listen(PORT,()=>console.log('Toilet Defense auth server listening on '+PORT));
