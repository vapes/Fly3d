# Ночной овал

Ночная гонка по мокрому овалу со ставками. Игрок собирает машину в гараже, она выходит на старт против «Кометы» №33
и «Молнии» №88. Игра на виртуальные кредиты.

Адрес: https://vapes.github.io/Fly3d/night/

![Старт гонки](preview.jpg)

Ставки, вероятности и сценарии гонок общие с «Большим овалом» (`oval/src/game.js`, `oval/src/race.js`), RTP около 96%.
Гараж меняет только внешний вид: на темп, риск и коэффициенты он не влияет.

## Файлы

| Файл | Что внутри |
|---|---|
| `src/server.js` | сервер: круг «ставки → гонка → итог», исход, деньги; описание сообщений в начале файла |
| `src/net.js` | связь с сервером: сейчас он в странице, для внешнего задаётся `SERVER_URL` |
| `src/replay.js` | ссылка на повтор: код гонки ↔ сценарий |
| `src/screen.js` | экран не гаснет, полный экран по нажатию, копирование |
| `src/main.js` | проигрывает сценарий гонки, ставки, гараж, режиссёр камер |
| `src/config.js` | варианты гаража, проверка имени и настроек машины, постоянные машины заезда |
| `src/stage.js` | сцена и рендер: стадион, свет, машины; о ставках ничего не знает |
| `src/bodies.js` | кузов «Маслкар»: строится кодом при загрузке |
| `src/sound.js` | музыка, моторы (считаются при запуске), шины, удары, трибуны; записи в `src/snd` |
| `src/car.js` | модель, раскраски, обвес, помятый кузов |
| `src/road.js` | мокрый асфальт: лужи, отражения, тени под колёсами, подсветка днища |
| `src/fx.js` | водяная пыль, искры, ореолы ламп |
| `src/post.js` | смаз движения, глубина резкости, свечение, цвет |
| `src/safe.js` | защита от NaN и бесконечностей: без неё одна точка гасит пол-экрана |
| `tools/car.mjs` | готовит `model/car.glb` из исходной модели |
| `tools/goblin.mjs` | готовит `model/goblin.glb` из исходной модели |
| `tools/sound.py` | готовит `src/snd/*.mp3` из исходных записей |
| `tools/check.mjs` | проверка гаража и сервера (`npm run night:check`) |
| `tools/shot.mjs` | снимки: `node night/tools/shot.mjs . 1280 720 bet enter garage t=9:nose wreck done` |
| `tools/flicker.mjs` | мерцание: соседние кадры и карта дрожания, `node night/tools/flicker.mjs . имя t=9:front` |

## На что ставишь

На карточке ставок — снимок самой машины (`portrait` в `src/stage.js`, снимается один раз на облик). Над машинами на трассе висят номер и имя (`drawLabels` в `src/main.js`), у выбранных — «ваша ставка»; машину, закрытую другой, не подписываем.

## Сервер

Гонка — 2 круга, число задаёт `RACE_LAPS` в `src/config.js`. При смене увеличьте `VERSION` в `src/replay.js` и добавьте строку в `LAPS_OF`: так старые ссылки на повтор продолжат открываться.

Игра сама ничего не решает. Сервер открывает ставки на 20 секунд, затем выбирает исход и рассылает готовый сценарий гонки
(около 16 КБ JSON: путь машин, аварии, замедления). Игра проигрывает его по часам сервера, поэтому подключиться или перезагрузить
страницу можно и посреди гонки. Итог и выплаты приходят после финиша.

Чтобы вынести сервер, запустите в Node `createServer({ now: Date.now, storage })` из `src/server.js`, на каждое соединение WebSocket
вызовите `join(id игрока, отправка строки)`, раз в 100 мс — `tick()`, а в `src/net.js` укажите `SERVER_URL`.
Понадобятся ещё вход игроков (сейчас `id` задаёт сам сервер) и очередь машин: пока на старт выходит машина первого подключившегося.

Параметры адреса: `?stream` — эфир: без кнопок, заезды идут сами один за другим; `?low` — облегчённая графика
(на телефонах включается сама); `?scale=1` — чёткость; `?seed=5` — повторяемые заезды; `?replay=…` — повтор гонки (ссылку копирует кнопка «Поделиться»).

Если видеокарта не успевает, чёткость во время гонки снижается сама.

## Лицензии звуков

Все записи с OpenGameArt, обрезаны, выровнены по громкости и зациклены. Авторов нужно указывать, подписи есть в правилах игры.

- Музыка: [Loop Box #2](https://opengameart.org/content/huge-loop-box-2-heavy-bass-music-for-action-racing-fighting-rpg-adventure-and-cutscenes), Of Far Different Nature, CC BY 4.0. Треки: Gentle One (меню), EZDNB3, What We Do, Dark Ritual, EZDNB2 (гонка).
- Трибуны: [Free Crowd Cheering Sounds](https://opengameart.org/content/free-crowd-cheering-sounds), Gregor Quendel, CC BY 4.0.
- Шины: [Car Tire Squeal Skid Loop](https://opengameart.org/content/car-tire-squeal-skid-loop), audible-edge (Tom Haigh), qubodup, CC BY 3.0.
- Удары: [Impact](https://opengameart.org/content/impact), qubodup, CC0.

## Лицензии моделей

«Суперкар»: Car Concept, Eric Chadwick (Darmstadt Graphics Group GmbH), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
из [glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept).
Изменения: убраны логотипы Khronos, выпрямлены колёса, меши объединены и сжаты, материалы, раскраска и обвес свои.

«Гоблин V12»: Fictional supercar - V12 Goblin, [ollitei](https://sketchfab.com/ollitei), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
с [Sketchfab](https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786).
Изменения: кузов подогнан под колёса игры, свои колёса, тормоза и подвеска убраны, номерной знак закрашен, материалы пересобраны, раскраска и обвес свои.

Авторов нужно указывать и дальше; подписи есть в правилах игры.
