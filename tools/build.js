// Builds the single-file tool: node tools/build.js  ->  index.html
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
// '</script' inside inlined code would end the tag early
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
let html = rd('src/template.html');
const sub = (key, val) => { if (!html.includes(key)) throw new Error('missing placeholder ' + key); html = html.split(key).join(val); };
sub('/*__THREE__*/', safe(rd('vendor/three.min.js')));
sub('/*__ORBIT__*/', safe(rd('vendor/OrbitControls.js')));
sub('/*__SCENE__*/', JSON.stringify(JSON.parse(rd('data/scene.json'))));
sub('/*__ENGINE__*/', safe(rd('src/engine.js')));
sub('/*__APP__*/', safe(rd('src/app.js')));
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html', (html.length / 1024).toFixed(0), 'KB');
