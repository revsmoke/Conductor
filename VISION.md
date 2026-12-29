# Webcam conducting

Open the app on HTTPS or localhost in a modern browser with WebGL enabled. If an embedded preview blocks webcam access, open the deployment directly. Sit far enough back to keep both hands and elbows in view. Face a diffuse light and keep the background uncluttered.

* Mark each beat with the right palm. The beat lands at a change of direction or a distinct stop. Use strokes wider than a hand and avoid tiny finger taps. The display mirrors the camera.
* In four, trace down, left, right and up. In three, trace down, right and up. In the pulse exercise, allow a gentle upward rebound between downbeats.
* Raise the left palm for louder playing and lower it to soften the ensemble. A closed conducting fist suppresses beat detection. Open the palm to cue again.
* If the palm disappears, a visible right shoulder, elbow and wrist can supply the beat. This fallback has no finger or fist recognition. Occlusion, dim light, a busy background, very rapid movement or motion blur can affect accuracy.

## Runtime and privacy

The app asks for video only. It never uploads or records camera images. Both models and the WebAssembly runtime are served by the app. Once loaded, recognition runs locally without a network connection. A cold load still needs access to the app server. No GPU inference server, API key or third-party model CDN is required. The MediaPipe runtime can attempt operational metrics requests, as described in [Google's SDK notice](https://goo.gle/mediapipe-privacy). A production host can restrict `connect-src` to `'self'` on both document and worker responses.

Opening setup can start the hand worker and fetch its model while the player chooses controls. This does not request camera access. The warmup skips hidden pages, data saver and connections reported as 2G. An unused worker is released on leaving setup or after 30 seconds. The arm model loads only during camera use.

Browsers with a main-thread MediaStreamTrackProcessor send VideoFrames straight to a hand worker. A second worker can read the same pixels for arm tracking, so pose estimation does not block hand cues. Each detector processes one image at a time. Newer frames replace stale ones on slow devices. Browsers without that path use the video preview and an ImageBitmap worker, then rate-limited main-thread inference if workers are unavailable. Camera stop terminates both workers, releases camera tracks and detaches the preview, including late permission responses.

The gesture recognizer tracks up to two sets of 21 landmarks. Palm centers, handedness, proximity and the right wrist determine which hand leads. Arm tracking runs at reduced frequency when a palm is visible. Cached wrist samples can help distinguish hands but never advance the stroke clock twice. Palm and volume smoothing adapt to the time between samples.

Scoring uses the sampled turn time, before confirmation and inference delay. The track processor aligns frame timestamps to the browser clock using the earliest delivery offset. The fallback uses animation frame timestamps. `TrackingFrame.latency` estimates sample-to-callback time. It excludes sensor exposure, display refresh, the extra sample often needed to confirm a turn, and audio output. See [the performance scorecard](PERFORMANCE.md) for separate turn-to-cue results.

## Checks

* `node --import tsx --test src/vision/motion.test.ts` tests patterns, stale exposures, arm fallback timestamps, frame-rate-independent dynamics, fist suppression and tracking gaps.
* `node src/vision/smoke.mjs` builds a temporary production entry, launches Chromium or Chrome and tests the parallel worker, bitmap worker and main-thread fallback paths, with one and two hands. This optional test needs network access to Google's MediaPipe test images [thumb up](https://storage.googleapis.com/mediapipe-assets/thumb_up.jpg), [fist](https://storage.googleapis.com/mediapipe-assets/fist.jpg) and [pose](https://storage.googleapis.com/mediapipe-assets/pose.jpg). A synthetic stream exercises the actual models and permission lifecycle without touching a physical camera. These images are never bundled into the game.

* `node tools/vision-perf.mjs 5 0 10` runs five cold Chrome contexts with ten simulated turns apiece. Pass `750` instead of `0` to let setup prepare the camera worker for 750 ms before enabling. This benchmark uses the thumb-up fixture above. Its local HTTP limiter shares 100 Mbps and 40 ms latency across page and worker requests. CDP collects browser task time. No camera, recording or paid service is needed.

## Model provenance

The unmodified Google model files in `public/vision` match the SHA-256 digests in the linked model cards. Both use Apache 2.0. The directory also includes the [license](public/vision/LICENSE) and [notices](public/vision/NOTICE) from the pinned MediaPipe Tasks Vision package. Vite bundles its WASM binary and ES module loader as local assets.

| Model and official documentation | Source and model card | SHA-256 |
| --- | --- | --- |
| [Gesture Recognizer](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer/web_js) | [Float16 v1](https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task) · [Model card](https://huggingface.co/litert-community/MediaPipe-GestureRecognizer) | `97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482` |
| [Pose Landmarker Lite](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) | [Float16 v1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) · [Model card](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |
