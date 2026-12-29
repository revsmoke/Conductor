"""Build a mono sample bank using additive synthesis. Requires NumPy and FFmpeg.

Run from the repository root: python3 src/audio/instruments.py
The bank contains only individual tones. A browser plays and spatializes them.
"""
from pathlib import Path
import subprocess
import numpy as np

# Each slot is exactly 2.4 seconds, including a 25 ms guard interval.
rate = 24000
t = np.arange(round(rate * 2.4)) / rate
rng = np.random.default_rng(1841)
random = rng.random
tau = 2 * np.pi
pitches = {
    'violin': [57, 62, 67, 72, 77, 82, 87],
    'viola': [48, 53, 58, 63, 68, 73],
    'cello': [36, 41, 46, 51, 56, 61, 66],
    'bass': [28, 33, 38, 43, 48],
    'pizz': [31, 36, 41, 46, 51, 56, 61, 66],
    'flute': [60, 65, 70, 75, 80, 85, 90],
    'clarinet': [52, 57, 62, 67, 72, 77, 82],
    'bassoon': [36, 41, 46, 51, 56, 61],
    'horn': [39, 44, 49, 54, 59, 64, 69, 74],
    'timpani': [33, 38, 43, 48, 53],
    'cymbal': [49],
}
# Broad resonances, in Hz, for the bodies of the bowed strings.
bodies = {
    'violin': (14, 0.79, [285, 490, 655, 1130, 2490, 3040]),
    'viola': (10, 0.86, [210, 380, 535, 930, 1910, 2670]),
    'cello': (8, 0.92, [102, 195, 320, 555, 845, 1760]),
    'bass': (6, 1.05, [62, 115, 190, 280, 516, 1180]),
    'pizz': (3, 1.04, [110, 210, 360, 560, 900, 1640]),
}


def colored_noise(lo, hi):
    f = np.fft.rfftfreq(len(t), 1/rate)
    spectrum = np.fft.rfft(rng.normal(size=len(t)))
    spectrum *= (1 - np.exp(-(f / lo)**4)) * np.exp(-(f / hi)**2)
    y = np.fft.irfft(spectrum)
    return y / np.std(y)


def partials(inst, fundamental):
    bow = inst in bodies
    out = 0 * t
    count, slope, modes = bodies.get(inst, (2, 1, []))
    for player in range(count):
        phase = random() * tau
        # Independent entrances, intonation, vibrato depth and rate per desk.
        delay = random() * (0.009 if inst == 'pizz' else 0.021)
        time = np.maximum(t - delay, 0)
        vibrato = 0 if inst == 'pizz' else (0.007 if bow else 0.0022)
        detune = 1 + (random() - .5)*(.011 if bow else .003)
        rate_var = 4.8 + 1.3 * random()
        freq = fundamental * (detune +
            vibrato * (1 - np.exp(-t * 5)) * np.sin(
                phase + tau * rate_var * t + .45 * np.sin(phase + 9.1 * t)) +
            .0015 * np.sin(phase + t * 6.25) -
            .008 * np.exp(-time * 24))
        pitch = np.cumsum(freq) * (tau / rate)
        voice = 0 * t
        for h in range(1, min(52, int(10100 / fundamental)) + 1):
            f = h * fundamental
            if bow:
                formant = sum(np.exp(-19 * np.log(f / center)**2) for center in modes)
                color = (.28 + .78 * formant) * h**(-slope)
                color *= (.3 + random() * .9) * np.exp(-(f / 5300)**2)
                if inst == 'pizz':
                    color *= abs(np.sin(h * (.32 + .4 * random())))
            elif inst == 'flute':
                color = (1, .3, .115, .078, .032, .021, .028, .012)[h-1] if h < 9 else 0
            elif inst == 'clarinet':
                color = (.13 if h % 2 == 0 else 1) * h**(-.71) * np.exp(-(f / 3500)**2)
            elif inst == 'bassoon':
                color = (.32 + 1.7*np.exp(-((f-520) / 290)**2)) * h**(-.8) * np.exp(-(f/2750)**2)
            else:
                color = (1 + np.exp(-((f-520)/315)**2)) * h**(-.8) * np.exp(-(f/1620)**2)
            if color < .001:
                continue
            wave = np.sin(pitch * (h + (.000015 if bow else 0) * h**2) + tau * random())
            if inst == 'pizz':
                wave *= np.exp(-time * (3.6 + h * .72))
            else:
                # Higher partials take longer to bloom. Slight independent bow pressure changes.
                wave *= 1 - np.exp(-time / (.003 + .023 * min(1, h/6)))
                wave *= 1 + .12 * np.sin(tau * random() + time * (4 + 18 * random()))
            voice += color * wave
        out += voice * (1-np.exp(-time * 950))
    out /= np.std(out[:rate // 8])
    if inst == 'pizz':
        out += colored_noise(300, 4800) * .17 * np.exp(-80 * t)
    else:
        air = .083 if inst == 'flute' else .064 if bow else .023
        out += colored_noise(550 if bow else 720, 4800) * air * (1 + 2.6 * np.exp(-23*t))
        if bow:
            # Bow friction spreads broadband energy around body resonances.
            friction = colored_noise(250, 5800)
            response = np.zeros(len(t)//2 + 1)
            bins = np.fft.rfftfreq(len(t), 1/rate)
            for resonance in modes:
                response += np.exp(-((bins - resonance)/(.14*resonance))**2)
            noise = np.fft.irfft(np.fft.rfft(friction)*response)
            out += noise / np.std(noise) * (.057 + .25 * np.exp(-27*t))
        # Crossfade after the end of the loop into its beginning. The loop
        # plays from .65s to 2.20s, so the attack only happens once per note.
        end = int(2.20*rate)
        start = int(.65*rate)
        length = int(.34*rate)
        blend = np.linspace(0, np.pi/2, length)
        out[end-length:end] = (out[end-length:end] * np.cos(blend) +
                               out[start-length:start] * np.sin(blend))
    return out


def make_sample(inst, midi):
    fundamental = 440 * 2**((midi - 69)/12)
    short = inst in ('cymbal', 'timpani', 'pizz')
    if inst == 'cymbal':
        y = colored_noise(2900, 9000) * (.7*np.exp(-2.6*t) + .3*np.exp(-13*t))
        for _ in range(65):
            y += .04 * np.sin(tau*(600 + random()*8900)*t) * np.exp(-(2 + 9*random())*t)
    elif inst == 'timpani':
        y = .25 * colored_noise(60, 820) * np.exp(-42*t)
        for ratio, amp in zip([.78, 1, 1.506, 2.014, 2.55, 2.93, 3.67, 4.13],
                              [.28, 1, .69, .53, .24, .17, .13, .08]):
            y += amp * np.sin(tau*fundamental*ratio*(t - .0018*np.exp(-35*t))) * np.exp(-t*(ratio*2.45))
    else:
        y = partials(inst, fundamental)
    y /= np.std(y[:rate//8] if short else y[rate//8:])
    y *= min(.131, .94/np.max(np.abs(y)))
    y *= np.clip(950*t, 0, 1) * np.clip((2.365-t) * 18, 0, 1)
    return np.int16(np.round(y * 32767)).tobytes()


if __name__ == '__main__':
    path = Path('public/audio')
    path.mkdir(exist_ok=True, parents=True)
    with subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ac', '1',
                           '-ar', str(rate), '-i', '-', '-c:a', 'flac', '-compression_level', '8',
                           str(path / 'desks.flac')], stdin=subprocess.PIPE) as encoder:
        for instrument, anchors in pitches.items():
            print(instrument, flush=True)
            for anchor in anchors:
                encoder.stdin.write(make_sample(instrument, anchor))
    if encoder.returncode:
        raise RuntimeError('FFmpeg failed')
    Path('src/audio/bank.ts').write_text(
        '// Generated by instruments.py alongside public/audio/desks.flac\n'
        + 'export const anchors = {\n' + ''.join(
            f'  {name}: {values},\n' for name, values in pitches.items()
        ) + '} as const\n'
    )
