const socket = io();
const $ = (id) => document.getElementById(id);
let localStream = null;
let username = "";
let room = "";
let peers = {};
let screenStream = null;
let drawing = false;
let lastPoint = null;

const rtcConfig = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
};

function notify(message) { $("notice").textContent = message; }

$("joinForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  username = $("username").value.trim();
  room = $("room").value.trim();
  if (!username || !room) return;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  } catch (error) {
    alert("Camera/microphone permission is needed. Allow access and try again.");
    return;
  }
  $("localVideo").srcObject = localStream;
  $("joinScreen").classList.add("hidden");
  $("meeting").classList.remove("hidden");
  $("roomLabel").textContent = `Room: ${room}`;
  socket.emit("join-room", { room, username });
  updateCount();
});

function updateCount() {
  $("participantCount").textContent = `${Object.keys(peers).length + 1} participant${Object.keys(peers).length === 0 ? "" : "s"}`;
}

function addVideo(id, name, stream) {
  let tile = document.getElementById(`tile-${id}`);
  if (!tile) {
    tile = document.createElement("div");
    tile.className = "video-tile";
    tile.id = `tile-${id}`;
    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    tile.appendChild(video);
    const label = document.createElement("span");
    label.className = "video-name";
    label.textContent = name || "Participant";
    tile.appendChild(label);
    $("videoGrid").appendChild(tile);
  }
  tile.querySelector("video").srcObject = stream;
}
function removePeer(id) {
  if (peers[id]) {
    peers[id].close();
    delete peers[id];
  }
  document.getElementById(`tile-${id}`)?.remove();
  updateCount();
}

function createPeer(id, name, initiator) {
  if (peers[id]) return peers[id];
  const pc = new RTCPeerConnection(rtcConfig);
  peers[id] = pc;
  (screenStream || localStream).getTracks().forEach(track => {
    const source = screenStream || localStream;
    pc.addTrack(track, source);
  });
  if (initiator) {
    const channel = pc.createDataChannel("files");
    setupDataChannel(channel, id);
  } else {
    pc.ondatachannel = (event) => setupDataChannel(event.channel, id);
  }
  pc.ontrack = (event) => {
    const stream = event.streams[0];
    addVideo(id, name, stream);
  };
  pc.onicecandidate = (event) => {
    if (event.candidate) socket.emit("ice-candidate", { to: id, candidate: event.candidate });
  };
  pc.onconnectionstatechange = () => {
    if (["failed", "closed", "disconnected"].includes(pc.connectionState)) removePeer(id);
  };
  return pc;
}

socket.on("existing-users", async (users) => {
  for (const user of users) {
    const pc = createPeer(user.id, user.username, true);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("offer", { to: user.id, offer });
  }
  updateCount();
});
socket.on("user-joined", ({ id, username: name }) => {
  notify(`${name} joined the room.`);
  // The new participant creates the offer to existing participants.
});
socket.on("offer", async ({ from, offer, username: name }) => {
  const pc = createPeer(from, name, false);
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit("answer", { to: from, answer });
});
socket.on("answer", async ({ from, answer }) => {
  if (peers[from]) await peers[from].setRemoteDescription(new RTCSessionDescription(answer));
});
socket.on("ice-candidate", async ({ from, candidate }) => {
  try { if (peers[from]) await peers[from].addIceCandidate(new RTCIceCandidate(candidate)); } catch (e) { console.warn(e); }
});
socket.on("user-left", (id) => {
  removePeer(id);
  notify("A participant left the room.");
});

$("micBtn").onclick = () => {
  if (!localStream) return;
  const track = localStream.getAudioTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  $("micBtn").textContent = track.enabled ? "🎙️ Mute" : "🔇 Unmute";
};
$("cameraBtn").onclick = () => {
  if (!localStream) return;
  const track = localStream.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  $("cameraBtn").textContent = track.enabled ? "📷 Camera off" : "📷 Camera on";
};

$("screenBtn").onclick = async () => {
  try {
    if (screenStream) {
      await stopScreenShare();
      return;
    }
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    const screenTrack = screenStream.getVideoTracks()[0];
    for (const pc of Object.values(peers)) {
      if (!pc) continue;
      const sender = pc.getSenders().find(s => s.track && s.track.kind === "video");
      if (sender) await sender.replaceTrack(screenTrack);
    }
    $("localVideo").srcObject = screenStream;
    $("screenBtn").textContent = "Stop sharing";
    screenTrack.onended = stopScreenShare;
  } catch (error) { notify("Screen sharing was cancelled or unavailable."); }
};
async function stopScreenShare() {
  if (!screenStream) return;
  const cameraTrack = localStream.getVideoTracks()[0];
  for (const pc of Object.values(peers)) {
    if (!pc) continue;
    const sender = pc.getSenders().find(s => s.track && s.track.kind === "video");
    if (sender && cameraTrack) await sender.replaceTrack(cameraTrack);
  }
  screenStream.getTracks().forEach(t => t.stop());
  screenStream = null;
  $("localVideo").srcObject = localStream;
  $("screenBtn").textContent = "🖥️ Share screen";
}

function setupDataChannel(channel, peerId) {
  if (peers[peerId]) peers[peerId]._fileChannel = channel;
  channel.binaryType = "arraybuffer";
  let incoming = null;
  let chunks = [];
  let received = 0;
  channel.onmessage = (event) => {
    if (typeof event.data === "string") {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "file-start") {
          incoming = data;
          chunks = [];
          received = 0;
        } else if (data.type === "file-end" && incoming) {
          const blob = new Blob(chunks, { type: incoming.mime });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = incoming.name; a.textContent = `Download ${incoming.name}`;
          const p = document.createElement("p");
          p.className = "message"; p.appendChild(a);
          $("messages").appendChild(p);
          incoming = null; chunks = [];
        }
      } catch (_) {}
    } else if (incoming) {
      chunks.push(event.data);
      received += event.data.byteLength;
    }
  };
  channel.onopen = () => console.log("File channel ready for", peerId);
}
$("fileBtn").onclick = () => $("fileInput").click();
$("fileInput").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    alert("For this demo, choose a file smaller than 10 MB.");
    event.target.value = "";
    return;
  }
  let sent = 0;
  for (const pc of Object.values(peers)) {
    if (!pc) continue;
    // The negotiated peer data channel is stored on the peer.
    const dc = pc._fileChannel;
    if (dc && dc.readyState === "open") {
      dc.send(JSON.stringify({ type: "file-start", name: file.name, mime: file.type || "application/octet-stream" }));
      const buffer = await file.arrayBuffer();
      const chunkSize = 16 * 1024;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        while (dc.bufferedAmount > 1024 * 1024) await new Promise(r => setTimeout(r, 50));
        dc.send(buffer.slice(offset, offset + chunkSize));
      }
      dc.send(JSON.stringify({ type: "file-end" }));
      sent++;
    }
  }
  notify(sent ? `File sent to ${sent} participant(s).` : "No file-sharing connection is ready yet.");
  event.target.value = "";
};
$("leaveBtn").onclick = async () => {
  if (screenStream) await stopScreenShare();
  Object.keys(peers).forEach(removePeer);
  if (localStream) localStream.getTracks().forEach(track => track.stop());
  socket.disconnect();
  location.reload();
};

// Room chat
$("chatForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("chatInput");
  if (input.value.trim()) socket.emit("chat-message", input.value.trim());
  input.value = "";
});
socket.on("chat-message", ({ username: name, message, time }) => {
  const p = document.createElement("p");
  p.className = "message";
  const strong = document.createElement("strong");
  strong.textContent = name;
  const content = document.createTextNode(`: ${message}`);
  const stamp = document.createElement("time");
  stamp.textContent = time;
  p.append(strong, content, stamp);
  $("messages").appendChild(p);
  $("messages").scrollTop = $("messages").scrollHeight;
});

// Collaborative whiteboard
const canvas = $("board");
const ctx = canvas.getContext("2d");
ctx.lineWidth = 3;
ctx.lineCap = "round";
ctx.strokeStyle = "#315ed1";
function pointFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * canvas.width / rect.width,
           y: (event.clientY - rect.top) * canvas.height / rect.height };
}
function drawSegment(from, to, broadcast = true) {
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
  if (broadcast) socket.emit("whiteboard-draw", { from, to });
}
canvas.addEventListener("pointerdown", (event) => {
  drawing = true; lastPoint = pointFromEvent(event); canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (!drawing) return;
  const next = pointFromEvent(event);
  drawSegment(lastPoint, next);
  lastPoint = next;
});
function endDrawing() { drawing = false; lastPoint = null; }
canvas.addEventListener("pointerup", endDrawing);
canvas.addEventListener("pointercancel", endDrawing);
socket.on("whiteboard-draw", ({ from, to }) => drawSegment(from, to, false));
$("clearBoard").onclick = () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  socket.emit("whiteboard-clear");
};
socket.on("whiteboard-clear", () => ctx.clearRect(0, 0, canvas.width, canvas.height));
