import fs from 'node:fs';
import path from 'node:path';

const dir = import.meta.dirname;
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

const appIcon = encodeURIComponent(read('app-icon.svg').trim());
const appIconUri = `data:image/svg+xml,${appIcon}`;

const html = read('src.html')
  .replaceAll('"app-icon.svg"', `"${appIconUri}"`)
  .replace(
    '<link rel="stylesheet" href="styles.css">',
    () => `<style>\n${read('styles.css')}\n</style>`
  )
  .replace(
    '<script src="icons-data.js"></script>',
    () => `<script>\n${read('icons-data.js')}\n</script>`
  )
  .replace(
    '<script src="app.js"></script>',
    () => `<script>\n${read('app.js')}\n</script>`
  );

if (html.includes('href="styles.css"') || html.includes('src="app.js"') || html.includes('src="icons-data.js"') || html.includes('"app-icon.svg"')) {
  throw new Error('inline failed: external reference remains');
}

fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log(`index.html built (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB, self-contained)`);
