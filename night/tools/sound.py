# Готовит night/src/snd/*.mp3 из исходных записей (список и лицензии — в README). Нужны ffmpeg и numpy.
# python3 sound.py <папка с исходниками> <night/src/snd>
# Петли пишутся с запасом: [0.2 с конца][петля][0.2 с начала]. Игра крутит кусок ровно в длину петли, поэтому задержка mp3 не слышна.
import glob, json, os, subprocess, sys
import numpy as np
SRC, OUT = sys.argv[1:3]; SR = 44100; PAD = 0.2; os.makedirs(OUT, exist_ok=True); info = {}

def load(name, ch=2, af='anull'):
    f = [x for x in glob.glob(SRC + '/**/*', recursive=True) if x.endswith(name)][0]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', af, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, ch).copy()
def level(x, db): return x * 10 ** (db / 20) / np.sqrt((x ** 2).mean())
def loop(x, fade):                       # хвост плавно вливается в начало
    n = int(fade * SR); k = np.sqrt(np.linspace(0, 1, n))[:, None]; y = x[:-n].copy(); y[:n] = y[:n] * k + x[-n:] * k[::-1]; return y
def save(name, x, rate, looped=False):
    if looped: info[name] = round(len(x) / SR, 5); p = int(PAD * SR); x = np.concatenate([x[-p:], x, x[:p]])
    x = np.tanh(x / 0.9) * 0.9 if np.abs(x).max() > 0.95 else x
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(x.shape[1]), '-i', '-', '-b:a', rate, '-map_metadata', '-1', f'{OUT}/{name}.mp3'], input=x.astype('<f4').tobytes(), check=True)

# музыка: одинаковая громкость, меньше гула внизу и больше середины, чтобы её было слышно и на телефоне
EQ = 'bass=g=-5:f=110,treble=g=4:f=2500,equalizer=f=1200:t=q:w=0.8:g=2'
for name, f in dict(menu='Gentle One (CC-BY).ogg', race1='EZDNB3 (CC-BY).ogg', race2='What We Do (CC-BY).ogg', race3='Dark Ritual (CC-BY).ogg', race4='EZDNB2 (CC-BY).ogg').items(): save(name, level(load(f, af=EQ), -15), '112k', True)
# трибуны, шины, удар
c = load('10 - Ambience.mp3'); save('crowd', level(loop(c[int(6 * SR):int(20 * SR)], 2), -20), '80k', True)
c = load('03 - Strong cheering - I.mp3')[int(3 * SR):int(16 * SR)]; k = np.ones(len(c)); k[:SR // 2] = np.linspace(0, 1, SR // 2); k[-6 * SR:] = np.linspace(1, 0, 6 * SR) ** 2; save('cheer', level(c * k[:, None], -17), '80k')
c = load('tires_squal_loop.wav', 1); save('skid', level(loop(c, 0.3), -17), '80k', True)
c = load('qubodupImpactMetal.flac', 1); save('hit', c / np.abs(c).max() * 0.9, '80k')
print(json.dumps(info)); print({f: os.path.getsize(f'{OUT}/{f}') // 1024 for f in sorted(os.listdir(OUT))})
