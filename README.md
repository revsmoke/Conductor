# The Podium

[Play The Podium](https://thepodium.fun/) · [Start a lesson](https://thepodium.fun/#academy)

Conduct an orchestra with your webcam, mouse, keyboard or touchscreen. Practice one beat at a time, then lead the entire ensemble in concert mode.

![The Podium key art](public/art/joy.webp)

Browse the [six concert portraits](PORTRAITS.md) with the dots on the home page. Pause the crossfade to stay with a favorite. Changing the artwork leaves the music and orchestra settings alone.

## Play

- [Tutorial](https://thepodium.fun/#tutorial) teaches the downbeat, keyboard and touch input, webcam technique, game modes and scoring. Choose any chapter from the main navigation or open it from setup. The camera demonstration works without permission. The live exercise requests video only when you select **Enable webcam**. Tutorial exercises save chapter checks separately from XP, scores and performance history.
- [Tour the controls](https://thepodium.fun/#tutorial/rehearsal) to explore the display and conduct a two-bar rehearsal. [Read your score](https://thepodium.fun/#tutorial/score) lets you adjust eight example beats to compare timing, direction, dynamics and streak bonuses. You can also open it from your results screen.
- **Academy** offers four short lessons. Aim for 65% accuracy to pass. The moving dot demonstrates the stroke and each numbered target marks a beat.
- The home page features four beginner pieces in rotation. Use the arrows beside **Featured piece** to choose Beethoven’s *Ode to Joy*, Mozart’s *Twinkle, Twinkle*, Petzold’s *Minuet in G* or Dvořák’s *Largo*. Choose a virtual ensemble, then select **Start conducting**. The [Repertoire](https://thepodium.fun/#repertoire) has eight studies in all.
- Open **Sheet music** on the home page, in a piece’s details or during setup. The staff shows the melody of the arrangement you hear. **Listen** highlights each beat as the orchestra plays. Jump to any bar, slow the playback, switch note names and Astra’s rehearsal cues on or off, or use **Print** for a paper copy or PDF.
- Turn on **Follow score** in setup, or choose **Conduct** from the sheet. Use the book icon to show or hide the live staff. The highlight follows the performance, so in Concert mode it waits for your gesture. Each Academy lesson shows only the bars you play.
- **Guided practice** continues between gestures and follows gradual changes in tempo. **Concert mode** waits for each cue. A silent conductor can leave a phrase suspended. Each cue schedules the next beat and its subdivisions.
- In four, go down, left, right, up. In three, go down, right, up. [More on basic patterns](https://music-theory-practice.com/guides/conducting-patterns).
- Each piece and lesson opens with **Enable webcam** as the main choice. The game prepares tracking software in the background on supported connections. It waits for your click to request video and shows a mirrored preview before the count-in. **See the gestures** opens a practice demo without requesting camera access. Use **Switch to manual** to turn the camera off. Give clear right-hand strokes. Raise your left hand for a crescendo. Close your right fist to withhold cues. Use a well-lit room and open the standalone HTTPS site if an embedded browser blocks the camera.
- If you prefer **Manual**, choose it at setup, then press the start button. Use arrow keys or swipe. You can tap the numbered arrows. Space marks rhythm without a direction. W and S adjust volume shaping. Escape pauses.
- On the results screen you can listen back and download the conducted MIDI file. Browsers with AudioWorklet support also produce a mono 24 kHz WAV of the audible mix, including any metronome, capped at two minutes. Progress and musical event histories are local to this browser. Replays from Progress resynthesize the performance.

## Run from source

Requires Node.js 22.13+ or 24 and npm. No external services are required for local play.

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000. Set PORT to change the production listener. For frontend development use `npm run dev` with the Node service on port 3000 for coaching. With the server running, use `node tools/playthrough.mjs` for a full browser playthrough with Playwright. Run `npm test` for gameplay, vision, score, MIDI, server and coaching tests. A Playwright installation with Chrome or Chromium supports the optional rendering and camera checks below.

## Responsiveness

[Performance scorecard and test commands](PERFORMANCE.md) covers the production browser benchmarks for the 3D stage, gestures, audio scheduling and Astra. Use a well-lit camera and built-in speakers or wired headphones when timing matters. Wireless audio adds device-specific delay. For a gesture-driven performance, choose **Concert mode**, then **Enable webcam**.

- Open Chrome DevTools Performance, record a run and filter User Timing for `podium.`. From setup, `camera.first-hand` includes permission time. During play, `camera.turn-to-cue` measures from the detected turn frame to the game receiving a scored cue. In Concert mode, `concert.turn-to-scheduled-beat` also includes the audio scheduling lead. The live preview shows frame processing time. Physical motion, speaker output and perceived latency need separate measurements.
- On the results screen, `astra.first-words` and `astra.complete` mark feedback from the listening request. The Network panel shows the upload size, server upload and decode time, and upstream response header delay. These diagnostics stay in the browser.
- Run `node tools/camera-setup.mjs http://localhost:3000/` to test the webcam choice, simulated movement, permission failures, cancellation, switching inputs and cleanup. It downloads a MediaPipe hand fixture and uses a simulated video source. For WebKit or Firefox, install the matching Playwright browsers with `npx playwright install webkit firefox` and prefix the camera, tutorial or playthrough command with `PODIUM_BROWSER=webkit` or `PODIUM_BROWSER=firefox`.
- The build creates Brotli copies of frequently used files. Browsers can also request gzip or the original assets. The featured and detail screens retain the full-size artwork. Smaller cards use 800-pixel WebP derivatives when available.

## Architecture and source notes

Run `node tools/tutorial.mjs` against the local server to check all five chapters, manual inputs, the camera demo, denied permission, a simulated video stream, scoring and chapter progress. Pass an HTTPS origin as the first argument to test a deployed copy.

- [Scores, historical editions and synthesis](SCORES.md). The eight studies use excerpts and original practice reductions. Run `node tools/repertoire.mjs` to check the rotation, score displays and live beat highlights. The four ensemble names describe simulated hall and mix presets. There are no recordings of, or affiliations with, those organizations.
- [Webcam pipeline and test instructions](VISION.md). MediaPipe Gesture Recognizer and Pose Landmarker use a browser worker with local WASM and drop frames under load. Camera images stay on device. The app never requests a microphone.
- [Blender models and stage rendering](STAGE.md). Three.js renders section motion from the audio meters. WebGL 2 is recommended. A static stage is available on unsupported hardware.
- [Gameplay clock](src/engine.ts) uses the audio clock and compensates for gesture delivery latency. View settings, bookmarks and player history are kept in local storage. The public server provides static assets and optional coaching. No database is needed.
- [Astra listening](coach.mjs) uses [native audio understanding](https://developers.openai.com/api/docs/guides/audio-understanding) with GPT-6.3 Astra. Place OPENAI_API_KEY in the server environment, in a local ignored .env.local, or in Replit deployment secrets. Never use a client-side VITE_ variable for it. If available, **Ask Astra to listen** sends the generated performance WAV, piece ID and score summary only when pressed. The browser compresses the mix losslessly where supported. The server reconstructs the original WAV, uses store=false and does not save the audio. Feedback streams back as a short observation and a gesture tip. Leaving the results screen cancels an outstanding request. Without a key, local timing and dynamics coaching remains available.
- API usage incurs charges. The public demo limits coaching per running server process to two simultaneous requests, four per minute and 24 per hour. Scaling or restarting creates fresh counters. These are not a spending cap. For larger audiences use shared quotas and access controls.
- [.replit](.replit) includes autoscale build, start and port configuration. Build with development dependencies present, then serve the dist directory through server.mjs. The server intentionally serves only browser assets.
- Third-party notices for bundled libraries and fonts are in [licenses](licenses) and [public/vision](public/vision). The concert artwork was generated for this project.
