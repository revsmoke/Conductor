# The Podium performance scorecard

The reference build is [cc7b0f2](https://github.com/revsmoke/Conductor/commit/cc7b0f29886e94e7f130762d91aa66fb8fba97f5). A production rebuild from its Git archive matched the frozen browser files byte for byte. The integrated test used [75bcfc9](https://github.com/revsmoke/Conductor/commit/75bcfc9ee3a92934c9faa983534550cacbe080cd) as the updated build. We chose these budgets and test paths before optimizing. A target passes when the new value is within budget **and** at least 25% lower than the baseline. Compute each reduction as 100 × (1 − new / old), before rounding.

## Results

**All 13 measurements met their budgets. Twelve improved by at least 25%.** Combined rendering and GPU readback improved by 13.3%. Two additional diagnostics, first contentful paint and main-thread use during playback, increased. The integrated test below reports both.

| Measure | Budget | Before | After | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Home transfer by 3 s | 2,000,000 B | 5,846,559 B | 938,860 B | 83.9% |
| Start conducting to setup controls | 350 ms | 303.7 ms | 19.7 ms | 93.5% |
| Start concert to count-in | 350 ms | 20.7 ms | 1.7 ms | 91.8% |
| Key press to scheduled sample, p95 | 15 ms | 13.598 ms | 6.83 ms | 49.8% |
| WebGL draw calls per frame | 100 | 20 | 15 | 25.0% |
| Submitted triangles per frame | 250,000 | 271,678 | 187,620 | 30.9% |
| Stage render through readback | 16.7 ms | 3.0 ms | 2.6 ms | **13.3%** |
| Enable webcam to first tracked palm | 3,000 ms | 1,201.6 ms | 896.7 ms | 25.4% |
| Camera sample to overlay callback, p95 | 45 ms | 43 ms | 29 ms | 32.6% |
| Turn to cue, p95 | 100 ms | 158.5 ms | 81.9 ms | 48.3% |
| Ask Astra to first three words | 6,000 ms | 5,066 ms | 2,654 ms | 47.6% |
| Ask Astra to complete answer | 12,000 ms | 5,066 ms | 3,407 ms | 32.7% |
| Coach upload | 500,000 B | 630,828 B | 406,313 B | 35.6% |

These are engineering budgets for the profiles below. At 20 Mbps, two decimal megabytes take about 0.8 seconds of line time. A 60 Hz display has 16.7 ms per frame. A 30 Hz webcam delivers a new frame every 33.3 ms. The gesture target allows roughly three such frames for a turn to register. Stage work budgets limit scene complexity even when the display caps FPS. The coach budgets allow seconds because the remote service only runs on request after a performance.

**The measurements cover different intervals.** Turn-to-cue already includes camera processing. Manual scheduling measures the Web Audio timeline from a browser event to the earliest requested sampled voice. Hardware camera exposure, audio mix processing, sound-card output, wireless buffering and physical speaker onset can add delay. An external synchronized motion and microphone test would be needed for true gesture-to-speaker latency.

## Integrated browser test

Five fresh browser contexts per build in headless Chrome 161.0.8219.4, macOS arm64, Apple M4 Pro, ANGLE Metal, 1366 × 820 CSS pixels at DPR 1, 48 kHz Web Audio. Chrome DevTools Protocol (CDP) applied 20 Mbps down, 10 Mbps up and 40 ms latency to page requests on loopback. CDP throttling may exclude worker traffic. A pilot found software rendering in default headless mode, so both GPU test series explicitly enable hardware acceleration. Check the reported renderer on other machines.

Each fresh context idles on the home screen for three seconds. The benchmark opens *Start conducting*, selects *Concert mode*, clicks *Manual*, then starts the concert. It measures DOM readiness when the enabled mode control and count-in appear. The musical count-in itself stays intact. CDP records encoded transfers within the home window. The test counts WebGL draw submissions on frames during eight keyboard cues at 84 BPM. It checks that every cue triggers at least one sampled source. The audio clock includes scheduling headroom and randomized instrumental attacks. Results are the median across contexts, except the nearest-rank p95 over all 40 cue delays.

| Build | Setup, ms | Count-in, ms | First contentful paint, ms | Stage FPS | Correct cues |
| --- | --- | --- | ---: | ---: | ---: |
| Before | 303.7, 303.6, 303.5, 307.1, 309.0 | 144.0, 18.3, 19.4, 21.7, 20.7 | 244 | 60.0 | 40/40 |
| After | 133.4, 18.7, 19.7, 20.4, 13.2 | 1.7, 1.5, 1.6, 1.8, 1.8 | 312 | 60.0 | 40/40 |

Two diagnostics worsened. Median first contentful paint took 68 ms longer. The CDP task-duration measurement put main-thread work at 5.05% of the active interval before and 6.38% after. This measure is sensitive to scheduling and load.

An intermediate two-run test reduced the initial transfer to 886,831 B, yet setup took 406.2 and 318.2 ms. A diagnostic trace showed all three setup resources had arrived within 57 ms while the controls only appeared at 436 ms. Loading the small setup component with the main app while keeping Three.js separate brought the next two trials to 120.5 and 13.3 ms. The reference warmed the large audio bank at home and opened an AudioContext on the final button press. The revised game starts those preparations as players open setup. This moves some work between phases. The count-in measurement includes the remaining initialization only.

An early 3 ms audio scheduling lead let the orchestra respond quickly in ordinary playback. In a separate 6× CPU slowdown test, 9 of 2,685 sampled voices were scheduled after their deadline, by up to 2.22 ms. The updated game allows 6 ms of lead time to give slower devices more headroom. At 6 ms all 2,685 voices across 420 beats were scheduled in time, with 0.671 ms to spare at the tightest point. Reproduce the stress test with `node tools/audio-stress.mjs`. The reference used 8 ms plus a wider spread between instruments.

Guardrails require first contentful paint within 1.5 seconds, at least 30 rendered frames per second and all eight cues in sequence on each run. Each browser process is shared across its five contexts. The first setup or count-in can include additional process initialization.

To repeat the comparison, install the dependencies with `npm ci` and have Chrome or Playwright Chromium available. Run each revision from a separate checkout with its own production build. Use the same benchmark script from the updated checkout for both URLs.

```sh
# Run in the reference checkout, then use a second terminal for the updated checkout.
npm run build && PORT=4311 npm start
# Run in the updated checkout.
npm run build && PORT=4312 npm start
# Run these in another terminal from the updated checkout.
mkdir -p .tmp
node tools/perf.mjs http://127.0.0.1:4311/ 5 .tmp/before.json
node tools/perf.mjs http://127.0.0.1:4312/ 5 .tmp/after.json
node tools/perf-compare.mjs .tmp/before.json .tmp/after.json
```

The same checks can be run offline on the saved numeric trials with `node tools/perf-compare.mjs tools/perf-before.json tools/perf-after.json`. The comparison recomputes the summary from the individual trials and exits with a nonzero status when a browser target misses or the test environments differ. These local checks use generated orchestral sound, with no webcam or paid coach call.

## Isolated stage

The stage test in Chrome 159.0.8154.113 renders at 1280 × 800 using ANGLE Metal. Each run skips 20 frames and measures the following 80. A one-pixel synchronous WebGL readback forces completion for the combined CPU and GPU timing. That introduces overhead. The game itself keeps rendering asynchronous. The GPU-only timer covers rendering commands independently of readback.

The first three reference runs measured 2.4 ms median and 3.8 ms p95. Results varied with load. To reduce the effect of drift, the table uses three alternating pairs of full builds on the same machine, reporting the median across runs. Repeat `node tools/stage-perf.mjs http://127.0.0.1:4311/`, then the same command with port 4312, three times.

| Timing | Reference runs, ms | Updated runs, ms | Reduction of medians |
| --- | --- | --- | ---: |
| Render through readback, median | 3.0, 2.8, 3.0 | 2.4, 2.6, 2.6 | 13.3% |
| Render through readback, p95 | 5.2, 6.1, 5.5 | 4.9, 3.7, 4.2 | 23.6% |
| GPU only, median | 1.44, 1.44, 1.41 | 1.01, 1.02, 1.05 | 29.2% |
| GPU only, p95 | 1.62, 2.15, 1.69 | 1.12, 1.15, 1.15 | 32.0% |

The stage submits fewer triangles and draw calls per frame. Combined render and readback stayed within the frame budget but missed the 25% improvement goal.

## Camera

Five fresh Chrome contexts use a 640 × 480 synthetic moving hand at 30 FPS and 100 Mbps with 40 ms latency. Each makes ten timed turns, 520 ms apart. Camera permission dwell is zero. Both versions registered 50/50 cues in the correct direction. The median tracking update rate increased from 26.1 to approximately 30 per second. The median turn-to-cue interval fell from 112 to 66.3 ms. The p95 absolute error of the timestamp used for scoring fell from 94 to 39.3 ms.

The first tracked palm took 897, 903, 903, 889 and 890 ms in the updated build, rounded to the nearest millisecond. Its median of 896.7 ms just cleared the 901.2 ms improvement threshold. Browser load and connection quality can shift this result. The hand worker's JavaScript is bundled with the app to remove one request from camera startup. This shifts some bytes into the initial page load, which the home transfer test includes. The worker still needs its model and WebAssembly files. Camera access requires an explicit player action.

An additional run with 750 ms spent choosing controls allowed setup to prepare the worker. The median wait **after** enabling video was then 143.8 ms, plus the earlier 750 ms. This illustrates the timing of background work. Only the zero-dwell measurements count in the comparison. Run `node tools/vision-perf.mjs 5 750 10` to repeat the setup example.

Copy only `tools/vision-perf.mjs` from this checkout into the reference checkout to measure the earlier build. The command `node tools/vision-perf.mjs 5 0 10` builds the production tracking code in isolation and fetches the [MediaPipe hand fixture](https://storage.googleapis.com/mediapipe-assets/thumb_up.jpg). The second argument sets setup dwell in milliseconds, so zero tests a cold start. This fixture exercises real MediaPipe inference. A physical webcam, challenging lighting and occluded gestures can produce different results.

### Published camera checks

On the live domain, `node tools/camera-policy.mjs https://thepodium.fun/` used full Chromium with a virtual camera and browser-level permission controls. Denying the camera left manual input available. Retrying after a grant opened a video-only stream, and switching to manual stopped the video track. The production permissions policy blocked microphones. Playwright's lightweight headless shell could not open the virtual device, so this test selects the full browser.

In separate live runs of `node tools/camera-setup.mjs https://thepodium.fun/`, all three engines scored gestures from a synthetic video source. The browser's own estimates from the detected turn frame to the scheduled concert beat ranged from 67 to 73 ms for seven cues in Chromium, 69 to 88 ms for six in WebKit and 98 to 111 ms for six in Firefox. Each check includes only a few seconds of play. It uses a warm model and a different timing origin from the controlled motion benchmark. It verifies that the deployed gesture, scoring and audio systems work together.

## Astra

Each version received three live requests through [The Podium](https://thepodium.fun/). All six returned HTTP 200. The benchmark supplied the same 16-beat *Ode to Joy* WAV each time, before upload compression. The player performed the lesson for each trial, so the accompanying score varied. We timed the first three words and the completed answer in the UI from the click on *Ask Astra to listen*. CDP verified the HTTP response and the browser reported request-body sizes.

| Trial | Game accuracy | First three words, ms | Full answer, ms | Upload, bytes |
| --- | ---: | ---: | ---: | ---: |
| Before 1 | 96% | 7,330 | 7,330 | 630,828 |
| Before 2 | 97% | 5,066 | 5,066 | 630,828 |
| Before 3 | 100% | 4,564 | 4,564 | 630,828 |
| After 1 | 87% | 3,355 | 4,032 | 406,313 |
| After 2 | 97% | 2,476 | 2,815 | 406,313 |
| After 3 | 89% | 2,654 | 3,407 | 406,313 |

The revised coach streams feedback and asks for up to 24 words instead of 65. The server reconstructs the original WAV from a lossless upload. All three updated answers linked a timed observation to the score and suggested a gesture. Specificity varied. One singled out sustained strings during seconds 9–12, while the third covered almost the entire take. This is a small timing sample, sensitive to service load, network conditions and response length.

This optional check sends a recording for paid model processing. Only run it with a game export you intend to submit, against an authorized deployment.

```sh
node tools/astra-perf.mjs https://thepodium.fun/ path/to/the-podium-joy.wav 3 --send-to-coach
```
