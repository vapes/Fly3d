// Экран телефона: не гаснет, пока игра открыта, и разворачивается на весь экран по нажатию.
export function keepAwake() {
  if (!navigator.wakeLock) return;
  let lock = null, busy = false;
  const ask = async () => {                              // браузер снимает блокировку, когда вкладку прячут: берём её снова
    if (lock || busy || document.visibilityState !== 'visible') return;
    busy = true;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { /* режим экономии: попробуем при следующем нажатии */ }
    busy = false;
  };
  document.addEventListener('visibilitychange', ask); addEventListener('click', ask); ask();
}

// На телефоне разворачивает первое же нажатие, дальше — нажатие на сцену. На компьютере — щелчок по сцене.
// Кто вышел из полного экрана сам, того кнопки обратно не вернут. На iPhone браузер этого не умеет: там игру добавляют на экран «Домой»
export function fullscreenOnTap() {
  const el = document.documentElement, go = el.requestFullscreen || el.webkitRequestFullscreen; if (!go) return;
  let done = false;
  addEventListener('click', (e) => {
    if (document.fullscreenElement || document.webkitFullscreenElement || !(e.target instanceof Element) || e.target.closest('input, a, #share')) return;
    const touch = e.pointerType ? e.pointerType === 'touch' : matchMedia('(pointer: coarse)').matches;
    if (e.target.closest('button, .card, #garage-panel') && (!touch || done)) return;
    done = true; try { go.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); } catch { /* запрещено страницей */ }
  });
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* старый браузер или нет разрешения */ }
  const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* ниже скажем об этом */ } a.remove(); return ok;
}
