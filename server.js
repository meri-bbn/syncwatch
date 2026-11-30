const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');

const app = express();
app.use(express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// rooms: id -> { clients:Set, state:{videoId, playing, time, at} }
const rooms = new Map();

function getRoom(id) {
  if (!rooms.has(id)) {
    rooms.set(id, { clients: new Set(), state: { videoId: null, playing: false, time: 0, at: Date.now() } });
  }
  return rooms.get(id);
}
function nowTime(s) {
  return s.playing ? s.time + (Date.now() - s.at) / 1000 : s.time;
}
function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}
function broadcast(room, msg, except) {
  for (const c of room.clients) if (c !== except) send(c, msg);
}

wss.on('connection', (ws, req) => {
  const roomId = (new URL(req.url, 'http://x').searchParams.get('room') || '').slice(0, 40);
  if (!roomId) return ws.close();
  const room = getRoom(roomId);
  room.clients.add(ws);

  send(ws, { type: 'state', ...room.state, time: nowTime(room.state) });
  broadcast(room, { type: 'users', count: room.clients.size });
  send(ws, { type: 'users', count: room.clients.size });

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const s = room.state;
    if (m.type === 'load' && typeof m.videoId === 'string') {
      s.videoId = m.videoId.slice(0, 60);
      s.playing = false; s.time = 0; s.at = Date.now();
    } else if (m.type === 'play' || m.type === 'pause') {
      s.playing = m.type === 'play';
      s.time = Number(m.time) || 0;
      s.at = Date.now();
    } else return;
    broadcast(room, { type: 'state', ...s, time: nowTime(s) }, ws);
  });

  ws.on('close', () => {
    room.clients.delete(ws);
    if (room.clients.size === 0) rooms.delete(roomId);
    else broadcast(room, { type: 'users', count: room.clients.size });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Открой http://localhost:' + PORT));