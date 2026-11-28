// Seamedu Admission Calling Hub — builds a single-file demo (no server) → demo/Calling_Hub_Demo.html
const fs = require('fs'), p = (f) => fs.readFileSync(__dirname + '/public/' + f, 'utf8');
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Seamedu Admission Calling Hub — Demo</title><meta name="description" content="Seamedu Admission Calling Hub demo">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700&display=swap">
<style>${p('style.css')}</style></head><body><div id="app"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
<script>${safe(p('core.js'))}</script><script>${safe(p('demo.js'))}</script><script>${safe(p('app.js'))}</script></body></html>`;
fs.mkdirSync(__dirname + '/demo', { recursive: true });
fs.writeFileSync(__dirname + '/demo/Calling_Hub_Demo.html', html);
console.log('demo built', html.length);
