# The concert stage

The Podium seats 90 stylized players in three string arcs and four raised rows. The venues are original interpretations of four concert settings. The Vienna setting has a pipe organ, Berlin uses folded reflectors, London has coffered panels and New York has a rippled wood wall. The visuals depict fictional musicians and make no claim of affiliation with a performing group.

## Building the assets

The app ships with the finished mesh library and fallback image. To change the models, run the following from the project root with Blender 5.3 installed.

```sh
blender -b -t 3 --factory-startup -P tools/stage/build.py
node tools/stage/check.mjs --capture
```

On macOS the Blender executable is usually `/Applications/Blender.app/Contents/MacOS/Blender`. The Python script creates original mesh primitives in an empty Blender scene and exports `public/stage/ensemble.glb`. It uses no downloaded model or texture packs. The UV coordinates encode a surface code and signed motion weight for the shader. The renderer combines the body, head, chair, stand and instrument parts in shared geometry batches. Players use four head designs, two costumes and seven instrument models. The tiny markings on the stands are decorative.

The capture step saves a rendered frame to `public/stage/house.webp`. It also runs the browser checks. To run just the checks, use `node tools/stage/check.mjs`. Chrome is the default. Set `STAGE_BROWSER=chromium` to use a Playwright Chromium installation.

## Runtime

`createStage(canvas, venue)` returns immediately. Supply a canvas with an explicit CSS size. After the cue, call `setPlaying(true)` and pass each beat to `beat(strength)`. The section meters feed `setLevels`, and the conductor's dynamics feed `setDynamics`. Both use values from zero to one. Pause with `setPlaying(false)` and call `dispose()` when leaving the performance.

The vertex shader animates bow strokes, mallets and posture. Section loudness determines how much each group moves. Motion is coordinated by section rather than by individual written part. Procedural wood grain and contact shadows are baked once into a shared texture. Balcony lights, stage haze and stand lamps use one instanced pass. The visual clock follows the beat independently of playback scheduling.

The renderer limits drawing resolution to 2.35 megapixels, reduces resolution during sustained slow frames, limits idle drawing to about 30 fps and disables camera drift for reduced motion. Devices without WebGL 2 show the still Vienna stage. If the GPU context is lost, animation resumes after the browser restores it. The browser check exercises all four venue variants, portrait resizing, context restoration, disposal and the static fallback.

## Rendering cost

The camera stays within 0.36 m of the podium. At load time the renderer removes faces turned away from all relevant seat positions, keeping a margin for camera drift, posture and bow strokes. Revisit those bounds before adding an orbit camera. The balcony and organ share a single geometry. Four instanced seat layouts and seven instrument batches share one material. A uniform table supplies each musician's motion once per frame. Cone-shaped beams use trapezoids to reduce transparent overdraw. The four venues keep the same 90 musicians, screen resolution limits and antialiasing.

To profile a production build locally, run `npm run build && PORT=4321 npm start`, then run `node tools/stage-perf.mjs http://127.0.0.1:4321/` in another terminal with Chrome installed. The test uses Chrome DevTools Protocol on the default Vienna stage in Guided practice. It discards 20 warmup frames after the count-in and measures the next 80 at 1280 × 800. It rejects runs with resolution scaling or WebGL errors. Repeat three times per build on an idle machine and compare the median of the three runs.

The `ms` reading spans the stage frame callback through a synchronous one-pixel WebGL readback. The readback forces GPU completion and includes browser synchronization overhead. It runs only in the benchmark. Where available, `gpu` reports elapsed GPU time in milliseconds from the WebGL timer query extension. The last few GPU queries may still be pending at the end of a run, so check `gpuSamples`. Both timings vary with system load and GPU power state. Neither measures sound latency or the time until the display refreshes.
