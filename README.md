# The Podium

[Play The Podium](https://thepodium.fun/) · [Start a lesson](https://thepodium.fun/#academy)

Conduct an orchestra with your webcam, mouse, keyboard or touchscreen. Practice one beat at a time, then lead the entire ensemble in concert mode.

![The Podium key art](public/art/joy.webp)

## Play

- **Academy** offers four short lessons. Aim for 65% accuracy to pass. The moving dot demonstrates the stroke and each numbered target marks a beat.
- **Conduct** opens Beethoven's *Ode to Joy*. Choose a virtual ensemble, then select *Start conducting*. The Repertoire also contains studies drawn from Mozart, Strauss, Vivaldi and Grieg.
- **Guided practice** continues between gestures and follows gradual changes in tempo. **Concert mode** waits for each cue. A silent conductor can leave a phrase suspended. Each cue schedules the next beat and its subdivisions.
- In four, go down, left, right, up. In three, go down, right, up. [More on basic patterns](https://music-theory-practice.com/guides/conducting-patterns).
- Choose **Webcam** to enable local hand and arm tracking. Give clear right-hand strokes. Raise your left hand for a crescendo. Close your right fist to withhold cues. Use a well-lit room and open the standalone HTTPS site if an embedded browser blocks the camera.
- In **Manual**, use arrow keys or swipe. You can tap the numbered arrows. Space marks rhythm without a direction. W and S adjust volume shaping. Escape pauses.
- On the results screen you can listen back and download the conducted MIDI file. Browsers with AudioWorklet support also produce a mono 24 kHz WAV of the audible mix, including any metronome, capped at two minutes. Progress and musical event histories are local to this browser. Replays from Progress resynthesize the performance.

## Run from source

Requires Node.js 22.13+ or 24 and npm. No external services are required for local play.

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000. Set PORT to change the production listener. For frontend development use `npm run dev` with the Node service on port 3000 for coaching. With the server running, use `node tools/playthrough.mjs` for a full browser playthrough with Playwright. Run `npm test` for gameplay, vision, score, MIDI, server and coaching tests. A Playwright installation with Chrome or Chromium supports the optional rendering and camera checks below.

## Architecture and source notes

- [Scores, historical editions and synthesis](SCORES.md). The five studies use excerpts and original practice reductions. The four ensemble names describe simulated hall and mix presets. There are no recordings of, or affiliations with, those organizations.
- [Webcam pipeline and test instructions](VISION.md). MediaPipe Gesture Recognizer and Pose Landmarker use a browser worker with local WASM and drop frames under load. Camera images stay on device. The app never requests a microphone.
- [Blender models and stage rendering](STAGE.md). Three.js renders section motion from the audio meters. WebGL 2 is recommended. A static stage is available on unsupported hardware.
- [Gameplay clock](src/engine.ts) uses the audio clock and compensates for gesture delivery latency. View settings, bookmarks and player history are kept in local storage. The public server provides static assets and optional coaching. No database is needed.
- [Astra listening](coach.mjs) uses [native audio understanding](https://developers.openai.com/api/docs/guides/audio-understanding) with GPT-6.3 Astra. Place OPENAI_API_KEY in the server environment, in a local ignored .env.local, or in Replit deployment secrets. Never use a client-side VITE_ variable for it. If available, **Ask Astra to listen** sends the generated performance WAV, piece ID and score summary only when pressed. The server uses store=false and does not save the audio. Without a key, local timing and dynamics coaching remains available.
- API usage incurs charges. The public demo limits coaching per running server process to two simultaneous requests, four per minute and 24 per hour. Scaling or restarting creates fresh counters. These are not a spending cap. For larger audiences use shared quotas and access controls.
- [.replit](.replit) includes autoscale build, start and port configuration. Build with development dependencies present, then serve the dist directory through server.mjs. The server intentionally serves only browser assets.
- Third-party notices for bundled libraries and fonts are in [licenses](licenses) and [public/vision](public/vision). The concert artwork was generated for this project.
