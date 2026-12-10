import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile, optimize } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';

const root = process.cwd();
const srcPath = path.join(root, 'src', 'planner-source.html');
const corePath = path.join(root, 'src', 'planner-core.js');
const appPath = path.join(root, 'src', 'planner-app.js');
const outPath = path.join(root, 'index.html');
const vendorDir = path.join(root, 'scripts', 'vendor');

const template = fs.readFileSync(srcPath, 'utf8');
const coreJs = fs.readFileSync(corePath, 'utf8');
const appJs = fs.readFileSync(appPath, 'utf8');

const iconNames = new Set([
  'sun', 'moon', 'chevron-right', 'chevron-left', 'chevron-down', 'chevron-up',
  'plus', 'pencil', 'check', 'trash-2', 'x', 'check-square', 'square',
  'play', 'pause', 'rotate-ccw', 'download-cloud', 'upload-cloud',
  'calendar', 'fast-forward', 'arrow-right-left', 'arrow-up-down',
  'search', 'folder', 'folder-open', 'star', 'bookmark', 'bell', 'volume-2',
  'volume-x', 'refresh-cw', 'github', 'table', 'git-branch', 'list',
  'eye', 'move', 'filter', 'corner-down-left', 'corner-up-right', 'save',
  'clock', 'target', 'alert-circle', 'check-circle', 'layers', 'sliders-horizontal',
  'book-open', 'external-link', 'copy'
]);

const nameMatches = (template + '\n' + appJs).matchAll(/name=["']([a-z0-9-]+)["']/g);
for (const m of nameMatches) iconNames.add(m[1]);

const iconsMap = {};
const pascal = (s) => s.replace(/(^\w|-\w)/g, (m) => m.replace('-', '').toUpperCase());
for (const iconName of iconNames) {
  const iconFile = path.join(root, 'node_modules', 'lucide-react', 'dist', 'esm', 'icons', `${iconName}.js`);
  if (!fs.existsSync(iconFile)) continue;
  const mod = await import(pathToFileURL(iconFile).href);
  if (mod.__iconNode) {
    iconsMap[pascal(iconName)] = mod.__iconNode.map(([tag, attrs]) => {
      const clean = { ...attrs };
      delete clean.key;
      return [tag, clean];
    });
  }
}

const tailwindInput = `
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));
@theme {
  --font-sans: "Nazanin", "B Nazanin", BNazanin, Tahoma, sans-serif;
  --font-mono: "Nazanin", "B Nazanin", BNazanin, ui-monospace, monospace;
}
`;

const scanner = new Scanner({
  sources: [
    { base: path.join(root, 'src'), pattern: 'planner-source.html', negated: false },
    { base: path.join(root, 'src'), pattern: 'planner-app.js', negated: false }
  ]
});
const candidates = scanner.scan();

const compiler = await compile(tailwindInput, { base: root, onDependency() {} });
const rawCss = compiler.build(candidates);
const optimizedCss = optimize(rawCss, { minify: true }).code;

const toDataUri = (filename) => {
  const buf = fs.readFileSync(path.join(vendorDir, filename));
  return `data:font/woff2;base64,${buf.toString('base64')}`;
};

const fontFaceCss = `
@font-face {
  font-family: 'Nazanin';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('${toDataUri('nazanin-ar-400.woff2')}') format('woff2');
  unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+200C-200D, U+FB50-FDFF, U+FE70-FEFF;
}
@font-face {
  font-family: 'Nazanin';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('${toDataUri('nazanin-lat-400.woff2')}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: 'Nazanin';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url('${toDataUri('nazanin-ar-700.woff2')}') format('woff2');
  unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+200C-200D, U+FB50-FDFF, U+FE70-FEFF;
}
@font-face {
  font-family: 'Nazanin';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url('${toDataUri('nazanin-lat-700.woff2')}') format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
`;

const vueJs = fs.readFileSync(path.join(vendorDir, 'vue.global.prod.js'), 'utf8');
const chartJs = fs.readFileSync(path.join(vendorDir, 'chart.umd.min.js'), 'utf8');
const lucideStub = `window.lucide = { icons: ${JSON.stringify(iconsMap)} };`;

let output = template
  .replace('<!-- INLINE_FONTS_AND_TAILWIND -->', `<style>${fontFaceCss}</style>\n    <style>${optimizedCss}</style>`)
  .replace('<!-- INLINE_VENDOR_SCRIPTS -->', `<script>${vueJs}</script>\n    <script>${chartJs}</script>\n    <script>${lucideStub}</script>`)
  .replace('<!-- INLINE_CORE_SCRIPT -->', `<!-- هسته منطق خالص و بهینه (قابل تست مستقل) -->\n    <script>\n${coreJs}\n    </script>`)
  .replace('<!-- INLINE_APP_SCRIPT -->', `<script>\n${appJs}\n    </script>`);

fs.writeFileSync(outPath, output, 'utf8');
const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
console.log(`Built offline standalone index.html (${sizeKb} KB, ${Object.keys(iconsMap).length} icons, ${candidates.length} Tailwind candidates)`);
