# CodeAlpha Task 4 — Real-Time Communication App

A beginner-friendly demo with video/audio calling, screen sharing, peer-to-peer file transfer, room chat, and a collaborative whiteboard.

## Requirements
- Node.js (LTS)
- VS Code
- A modern browser (Chrome or Edge recommended)
- Camera and microphone

## Run in VS Code
1. Extract the ZIP file.
2. Open the `CodeAlpha_Task4_RealTime_Communication` folder in VS Code.
3. Open **Terminal → New Terminal**.
4. Run `npm install`.
5. Run `npm start`.
6. Open `http://localhost:3000` in Chrome or Edge.
7. Enter your name and a room ID, then click **Join meeting**.
8. Open a second browser window/device, visit the same URL, and join using the same room ID.

## Features
- Multi-user video/audio calling using WebRTC.
- Microphone mute and camera toggle.
- Screen sharing.
- Peer-to-peer file sharing (demo limit: 10 MB).
- Room chat using Socket.IO.
- Collaborative whiteboard using Socket.IO.
- WebRTC media and data channels use browser-provided DTLS/SRTP encryption.

## Important notes
- Camera/microphone and screen sharing require a secure context. `localhost` is allowed for local testing. For other devices or deployment, use HTTPS.
- This demo uses a public STUN server. Networks behind strict firewalls may need a TURN server.
- Mesh WebRTC is intended for small rooms; large meetings need an SFU service.
- This is an internship demo, not production-ready authentication. Room IDs are not passwords, and there is no persistent user account system. Add real authentication, authorization, rate limits, and a TURN service before public deployment.
- File transfer is peer-to-peer and limited to 10 MB in this demo.
- Whiteboard/chat messages are relayed by the server; do not send sensitive content in a public test room.
