#!/usr/bin/env node
'use strict';
/* Builds the single self-contained index.html from src/template.html, src/engine.js and the four data files.
   No network, no dependencies. Run: node tools/build.js */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
const json = f => JSON.stringify(JSON.parse(read(f))).replace(/<\//g, '<\\/').replace(LS, '\\u2028').replace(PS, '\\u2029');

function build() {
  let html = read('src/template.html');
  const parts = {
    '/*__ENGINE__*/': read('src/engine.js').replace(/<\/script/gi, '<\\/script'),
    '/*__PLAN__*/': json('data/plan-503180.json'),
    '/*__REGS__*/': json('data/regulations.json'),
    '/*__VPP__*/': json('data/vpp.json'),
    '/*__XCHECK__*/': json('data/austlii-crosscheck.json')
  };
  for (const [k, v] of Object.entries(parts)) {
    if (!html.includes(k)) throw new Error('placeholder missing: ' + k);
    html = html.split(k).join(v);
  }
  return html;
}

module.exports = { build };

if (require.main === module) {
  const html = build();
  fs.writeFileSync(path.join(root, 'index.html'), html);
  console.log('index.html written, ' + Math.round(html.length / 1024) + ' KB');
}
