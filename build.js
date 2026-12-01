// Inlines src/engine.js into src/app.html -> index.html (single self-contained file)
const fs = require('fs'), path = require('path');
const root = __dirname;
const engine = fs.readFileSync(path.join(root, 'src/engine.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'src/app.html'), 'utf8').replace('/*ENGINE*/', () => engine);
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html written', html.length, 'bytes');
