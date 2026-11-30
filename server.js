const http = require('http');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
const MAX_PLAYERS = 20;
const rooms = new Map();
const clients = new Map();
const trades = new Map();
let nextServerId = 1001;
let nextPid = 1;

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, {'content-type':'application/json'});
    return res.end(JSON.stringify({ok:true, service:'Toilet Defense V26', servers:rooms.size}));
  }
  res.writeHead(200, {'content-type':'text/plain; charset=utf-8'});
  res.end('Toilet Defense V26 online server');
});
const wss = new WebSocketServer({server});

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function broadcast(room, obj, except=null) {
  for (const p of room.players.values()) if (p.ws !== except) send(p.ws, obj);
}
function publicServers() {
  return [...rooms.values()].filter(r=>r.players.size).map(r=>({id:r.id,n:r.players.size,max:MAX_PLAYERS}));
}
function sendLists() {
  const payload={t:'list',servers:publicServers()};
  for (const ws of clients.keys()) send(ws,payload);
}
function roomForJoin(id) {
  if (id != null) return rooms.get(Number(id));
  for (const r of rooms.values()) if (r.players.size < MAX_PLAYERS) return r;
  const r={id:nextServerId++,players:new Map(),nextUid:1,match:null,waiting:null};
  rooms.set(r.id,r); return r;
}
function leave(ws) {
  const p=clients.get(ws); if (!p) return;
  const r=p.room;
  if (r) {
    r.players.delete(p.pid);
    broadcast(r,{t:'pl',pid:p.pid});
    if (r.waiting && r.waiting.members.has(p.pid)) r.waiting.members.delete(p.pid);
    if (!r.players.size) rooms.delete(r.id);
  }
  clients.delete(ws);
  sendLists();
}
function fail(ws,msg){send(ws,{t:'err',m:msg});}
function join(ws,msg) {
  const p=clients.get(ws); if(!p)return;
  if(p.room) leaveRoomOnly(ws,p);
  const r=roomForJoin(msg.s);
  if(!r){return fail(ws,'ไม่พบเซิร์ฟเวอร์หมายเลขนี้');}
  if(r.players.size>=MAX_PLAYERS)return fail(ws,'เซิร์ฟเวอร์เต็มแล้ว (20/20)');
  p.room=r;p.name=String(msg.name||'Player').slice(0,20);p.pid=nextPid++;
  r.players.set(p.pid,p);
  send(ws,{t:'joined',s:r.id,pid:p.pid,players:[...r.players.values()].filter(x=>x!==p).map(x=>({pid:x.pid,name:x.name,x:x.x||0,y:x.y||0,z:x.z||0,l:x.l||'L'}))});
  broadcast(r,{t:'pj',pid:p.pid,name:p.name,x:0,y:0,z:0,l:'L'},ws);
  sendLists();
}
function leaveRoomOnly(ws,p) {
  const r=p.room;if(!r)return;
  r.players.delete(p.pid);broadcast(r,{t:'pl',pid:p.pid});
  p.room=null;p.pid=null;
  if(!r.players.size)rooms.delete(r.id);
}
function handle(ws,m) {
  const p=clients.get(ws); if(!p)return;
  if(m.t==='list'){send(ws,{t:'list',servers:publicServers()});return;}
  if(m.t==='join'){join(ws,m);return;}
  if(m.t==='leave'){if(p.room)leaveRoomOnly(ws,p);sendLists();return;}
  const r=p.room;if(!r){return fail(ws,'กรุณาเข้าร่วมเซิร์ฟเวอร์ก่อน');}
  if(m.t==='pos'){
    p.x=Number(m.x)||0;p.y=Number(m.y)||0;p.z=Number(m.z)||0;p.ry=Number(m.ry)||0;p.l=String(m.l||'L').slice(0,8);
    broadcast(r,{t:'p',pid:p.pid,x:p.x,y:p.y,z:p.z,ry:p.ry,l:p.l},ws);return;
  }
  if(m.t==='chat'){
    const msg=String(m.m||'').trim().slice(0,100);if(msg)broadcast(r,{t:'chat',n:p.name,m:msg},null);return;
  }
  if(m.t==='mopen'){
    if(r.waiting)return fail(ws,'มีห้องรอเล่นอยู่แล้ว');
    r.waiting={host:p.pid,map:Number(m.map)||0,df:Number(m.df)||0,members:new Map([[p.pid,{pid:p.pid,name:p.name}]])};
    broadcast(r,{t:'minv',host:p.pid,hn:p.name,map:r.waiting.map,df:r.waiting.df},ws);
    send(ws,{t:'mroom',host:p.pid,map:r.waiting.map,df:r.waiting.df,members:[...r.waiting.members.values()]});
    return;
  }
  if(m.t==='mjoin'){
    if(!r.waiting)return fail(ws,'ไม่มีห้องรอเล่น');
    r.waiting.members.set(p.pid,{pid:p.pid,name:p.name});
    const roomMsg={t:'mroom',host:r.waiting.host,map:r.waiting.map,df:r.waiting.df,members:[...r.waiting.members.values()]};
    broadcast(r,roomMsg);return;
  }
  if(m.t==='mleave'||m.t==='mcancel'){
    if(!r.waiting)return;
    if(m.t==='mcancel'&&r.waiting.host!==p.pid)return fail(ws,'เฉพาะเจ้าห้องเท่านั้น');
    r.waiting.members.delete(p.pid);
    if(m.t==='mcancel'||r.waiting.members.size===0){r.waiting=null;broadcast(r,{t:'mclose'});}
    else {if(r.waiting.host===p.pid)r.waiting.host=r.waiting.members.keys().next().value;broadcast(r,{t:'mroom',host:r.waiting.host,map:r.waiting.map,df:r.waiting.df,members:[...r.waiting.members.values()]});}
    return;
  }
  if(m.t==='mgo'){
    if(!r.waiting||r.waiting.host!==p.pid)return fail(ws,'เฉพาะเจ้าห้องเริ่มเกมได้');
    const q=r.waiting;r.waiting=null;
    const match={rid:crypto.randomUUID(),seed:crypto.randomInt(1,2147483647),map:q.map,df:q.df,host:q.host,members:[...q.members.values()]};
    r.match=match;
    broadcast(r,{t:'mgo',rid:match.rid,seed:match.seed,map:match.map,df:match.df,host:match.host,members:match.members});
    return;
  }
  if(m.t==='mm'){
    if(!r.match)return;
    const payload={t:'mm',...m};
    broadcast(r,payload,ws);return;
  }
  // Server-side unit trade handshake. The client UI can call these messages:
  // trade_offer {to,unit}, trade_accept {id}, trade_cancel {id}.
  if(m.t==='trade_offer'){
    const to=r.players.get(Number(m.to));
    if(!to||to===p)return fail(ws,'ไม่พบผู้เล่นที่ต้องการเทรด');
    const id=crypto.randomUUID();
    const offer={id,from:p.pid,to:to.pid,unit:m.unit,created:Date.now(),state:'pending'};
    trades.set(id,offer);
    send(to.ws,{t:'trade_offer',id,from:p.pid,name:p.name,unit:m.unit});
    send(ws,{t:'trade_pending',id,to:to.pid});return;
  }
  if(m.t==='trade_accept'||m.t==='trade_cancel'){
    const offer=trades.get(String(m.id));if(!offer)return fail(ws,'คำขอเทรดหมดอายุหรือไม่มีอยู่');
    if(m.t==='trade_cancel'){
      if(p.pid!==offer.from&&p.pid!==offer.to)return;
      trades.delete(offer.id);
      const other=r.players.get(p.pid===offer.from?offer.to:offer.from);
      if(other)send(other.ws,{t:'trade_cancelled',id:offer.id});
      return;
    }
    if(p.pid!==offer.to)return fail(ws,'เฉพาะผู้รับคำขอเท่านั้นที่ยืนยันได้');
    // This server intentionally does not mutate inventories: the game must validate
    // ownership and atomically exchange unit IDs against authenticated player saves.
    // Do not trust a client-supplied unit object as proof of ownership.
    return fail(ws,'ระบบแลกยูนิตต้องเชื่อมกับฐานข้อมูลบัญชีและคลังยูนิตก่อนเปิดใช้งาน');
  }
}
wss.on('connection',ws=>{
  clients.set(ws,{ws,pid:null,name:'Player',room:null});
  send(ws,{t:'hello',max:MAX_PLAYERS});
  ws.on('message',buf=>{try{const m=JSON.parse(buf.toString());if(m&&typeof m.t==='string')handle(ws,m);}catch{}});
  ws.on('close',()=>leave(ws));
  ws.on('error',()=>leave(ws));
});
server.listen(PORT,'0.0.0.0',()=>console.log(`Toilet Defense V26 listening on ${PORT}`));
