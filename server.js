const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

io.on("connection", (socket) => {
  socket.on("join-room", ({ room, username }) => {
    if (!room || !username) return;
    socket.data.room = String(room).trim().slice(0, 40);
    socket.data.username = String(username).trim().slice(0, 30);
    socket.join(socket.data.room);

    const existing = [...(io.sockets.adapter.rooms.get(socket.data.room) || [])]
      .filter(id => id !== socket.id)
      .map(id => ({
        id,
        username: io.sockets.sockets.get(id)?.data.username || "Guest"
      }));

    socket.emit("existing-users", existing);
    socket.to(socket.data.room).emit("user-joined", {
      id: socket.id,
      username: socket.data.username
    });
  });

  socket.on("offer", ({ to, offer }) => io.to(to).emit("offer", {
    from: socket.id, offer, username: socket.data.username
  }));
  socket.on("answer", ({ to, answer }) => io.to(to).emit("answer", {
    from: socket.id, answer
  }));
  socket.on("ice-candidate", ({ to, candidate }) => io.to(to).emit("ice-candidate", {
    from: socket.id, candidate
  }));

  socket.on("whiteboard-draw", (data) => {
    if (socket.data.room) socket.to(socket.data.room).emit("whiteboard-draw", data);
  });
  socket.on("whiteboard-clear", () => {
    if (socket.data.room) socket.to(socket.data.room).emit("whiteboard-clear");
  });

  socket.on("chat-message", (message) => {
    if (!socket.data.room) return;
    const clean = String(message || "").trim().slice(0, 500);
    if (clean) io.to(socket.data.room).emit("chat-message", {
      username: socket.data.username,
      message: clean,
      time: new Date().toLocaleTimeString()
    });
  });

  socket.on("disconnect", () => {
    if (socket.data.room) socket.to(socket.data.room).emit("user-left", socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
