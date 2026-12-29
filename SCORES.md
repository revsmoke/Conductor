# Repertoire and sound

These are short conducting studies based on public-domain scores. The game uses its own reductions, accompaniment, repetitions, articulations and practice tempos. A featured orchestra selects a virtual instrument balance and room setting. No orchestra recordings, commercial sample libraries, sheet music scans or third-party MIDI files ship with the game.

## Editions

| Study | Source for the musical material | What the player conducts |
| --- | --- | --- |
| Ode to Joy | Ludwig van Beethoven, [Symphony No. 9, Op. 125, IV](https://imslp.org/wiki/Symphony_No.9,_Op.125_\(Beethoven,_Ludwig_van\)). Schott, Mainz, 1826, plate 2322, first edition, IMSLP 46254. | 16 bars of the D-major theme, with a handoff from strings to winds and a final statement with horns and timpani. |
| Eine kleine Nachtmusik | Wolfgang Amadeus Mozart, [Serenade in G, K. 525, I](https://imslp.org/wiki/Eine_kleine_Nachtmusik,_K.525_\(Mozart,_Wolfgang_Amadeus\)). Breitkopf & Härtel, Leipzig, 1883, plate W.A.M. 525. See also the [Violin I part](https://imslp.org/wiki/File:Mozart_EineKleineNachtmusik_ViolinI.pdf), C. F. Peters, Leipzig, circa 1890, plate 8285. | The first ten bars twice, adding winds, horn and a short closing accent to the string theme. |
| The Blue Danube | Johann Strauss II, [Beautiful Blue Danube, Op. 314](https://www.loc.gov/item/2023820034/), W. L. Hayden's guitar arrangement, M. Gray, San Francisco, 1874, pp. 2–3. | 32 bars of the first waltz in D, with the melody divided between strings and winds over a light three-beat accompaniment. |
| Spring | Antonio Vivaldi, [Il cimento dell'armonia e dell'inventione, Op. 8, No. 1, RV 269](https://imslp.org/wiki/File:PMLP126432-rv_269_violinos.pdf). Michel-Charles Le Cène, Amsterdam, 1725, plate 520, first edition, principal violin part. | Two passes through a ten-bar reduction of the opening ritornello. The pickup fits inside the first beat. Contrasting dynamics spotlight the echo phrases. |
| In the Hall of the Mountain King | Edvard Grieg, [Peer Gynt Suite No. 1, Op. 46, IV](https://imslp.org/wiki/Peer_Gynt_Suite_No.1,_Op.46_\(Grieg,_Edvard\)). Edition Peters, Leipzig, 1888, plates 7188 and 7189. The [piccolo part](https://imslp.org/wiki/Special:ImagefromIndex/40004) opens with the low theme in cue notes. | Three passes of eight bars, moving up through the ensemble, then one bar of closing chords. |

## Signal path

1. Each score in [scores.ts](src/audio/scores.ts) is a list of beats. A note contains a MIDI pitch, velocity, instrument, fractional beat offset and length. [types.ts](src/audio/types.ts) assigns General MIDI programs, channels, stereo positions and attack characteristics.
2. [engine.ts](src/audio/engine.ts) schedules a beat at a time against the browser's audio clock. Pitch interpolation, amplitude envelopes, release, hall convolution and limiting run in Web Audio. Changes to tempo affect the next scheduled beat. The player controls attack velocity through the dynamics setting. An already sounding note keeps its scheduled length.
3. [instruments.py](src/audio/instruments.py) synthesizes isolated tones using detuned partials, vibrato, body resonances and filtered noise. Eleven instrument types share one [FLAC bank](public/audio/desks.flac). When it is unavailable or still decoding, simple oscillators provide a fallback.
4. [midi.ts](src/audio/midi.ts) exports a Standard MIDI File, format 1, at 480 ticks per quarter note with a conductor tempo track and separate instrumental tracks. Exports reflect the conducted BPM and dynamics per beat. The tempo map preserves intervals between cues up to 16 seconds per beat. It omits count-ins and time spent explicitly paused. Room effects belong to the audio recording. Playback timbre depends on the receiving synthesizer.

## Reproduction

The app already includes the bank. To rebuild it after editing the synthesizer, install Python 3 with NumPy and put FFmpeg on the command path. Run these commands in the repository root.

```sh
python3 src/audio/instruments.py
npx tsx --test src/audio/audio.test.ts
```

The tests check sample layout and independently parse each exported MIDI file, including the tempo map, meter, notes, release events, expression changes and abbreviated takes.

To render all five studies in Chromium and check the peak level, stereo field and average power, run `node src/audio/render-check.mjs`. Install the browser with `npx playwright install chromium` if it is missing. The check repeats the run with a blocked sample-bank request to exercise the oscillator fallback.
