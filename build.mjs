// src/ içindekileri tek dosyada birleştirir: node build.mjs → index.html
import {readFileSync as r, writeFileSync as w} from 'node:fs';
const f = p => r(new URL('src/' + p, import.meta.url), 'utf8');
const js = ['vendor/mqtt.min.js', 'vendor/qrcode.js', 'questions.js', 'net.js', 'game.js'].map(p => '<script>' + f(p).replace(/<\/script/gi, '<\\/script') + '</script>').join('\n');
w(new URL('index.html', import.meta.url), f('index.html').replace('/*STYLE*/', () => f('style.css')).replace('<!--SCRIPTS-->', () => js));
