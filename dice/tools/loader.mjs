// Подменяет голые импорты на файлы из vendor/, как importmap в браузере (для проверок в Node).
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
register('data:text/javascript,' + encodeURIComponent(`
const map = { 'three': ${JSON.stringify(pathToFileURL(process.cwd() + '/vendor/three.module.js').href)}, 'cannon-es': ${JSON.stringify(pathToFileURL(process.cwd() + '/vendor/cannon-es.js').href)} };
export async function resolve(spec, ctx, next) { return map[spec] ? { url: map[spec], shortCircuit: true } : next(spec, ctx); }
`));
