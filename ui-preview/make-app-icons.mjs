// Generates the 8 app-icon candidates (SVG) and a self-contained preview page.
// Run: node ui-preview/make-app-icons.mjs
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const outDir = path.join(here, 'app-icons');
fs.mkdirSync(outDir, { recursive: true });

const spiralPath = ({ cx, cy, r0, r1, turns, start = -0.15, steps = 96 }) => {
  let d = '';
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2 + start * Math.PI;
    const r = r0 + (r1 - r0) * t;
    const x = cx + r * Math.cos(ang);
    const y = cy + r * Math.sin(ang);
    d += `${i ? ' L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
};

const defs = (id, c1, c2, extra = '') => `
  <defs>
    <linearGradient id="bg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
    <filter id="sh-${id}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000" flood-opacity=".28"/></filter>
    <clipPath id="clip-${id}"><rect x="6" y="6" width="180" height="180" rx="40"/></clipPath>
    ${extra}
  </defs>`;

const frame = (id) => `<rect x="6" y="6" width="180" height="180" rx="40" fill="url(#bg-${id})"/>
  <rect x="7" y="7" width="178" height="178" rx="39" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.5"/>`;

/* 01 红汤卷 — bright coral tile, cream beef-roll spiral + steam */
const icon01 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('01', '#FF6A55', '#C8281F')}
  ${frame('01')}
  <ellipse cx="96" cy="122" rx="70" ry="60" fill="#000" opacity=".13"/>
  <circle cx="96" cy="122" r="58" fill="#FFE9D2" opacity=".14"/>
  <path d="${spiralPath({ cx: 96, cy: 122, r0: 8, r1: 52, turns: 2.6, start: -0.12 })}" fill="none" stroke="#FFE9D2" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${spiralPath({ cx: 96, cy: 122, r0: 8, r1: 52, turns: 2.6, start: -0.12 })}" fill="none" stroke="#C8281F" stroke-opacity=".25" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 3)" clip-path="url(#clip-01)"/>
  <g fill="none" stroke="#FFE9D2" stroke-width="8" stroke-linecap="round" opacity=".9">
    <path d="M70 52c-6-7 6-11 0-19"/>
    <path d="M96 46c-6-7 6-11 0-19"/>
    <path d="M122 52c-6-7 6-11 0-19"/>
  </g>
</svg>`;

/* 02 汤碗与笔 — warm orange tile, bowl with pencil dipping in */
const icon02 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('02', '#FF8A4C', '#E03E22', `<linearGradient id="soup-02" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD9A8"/><stop offset="1" stop-color="#F2A35C"/></linearGradient>`) }
  ${frame('02')}
  <ellipse cx="96" cy="156" rx="64" ry="12" fill="#000" opacity=".16"/>
  <g filter="url(#sh-02)">
    <path d="M34 102h124c0 34-24 56-62 56s-62-22-62-56z" fill="#33130E"/>
    <path d="M44 108c8 22 26 36 52 36s44-14 52-36" fill="none" stroke="#FFE3CC" stroke-opacity=".22" stroke-width="6" stroke-linecap="round"/>
    <ellipse cx="96" cy="102" rx="62" ry="15" fill="#FFE3CC"/>
    <ellipse cx="96" cy="103" rx="52" ry="10.5" fill="url(#soup-02)"/>
    <ellipse cx="78" cy="101" rx="12" ry="3" fill="#fff" opacity=".35"/>
  </g>
  <g transform="rotate(32 122 70)" filter="url(#sh-02)">
    <rect x="112" y="18" width="20" height="78" rx="6" fill="#FFE9D2"/>
    <rect x="112" y="18" width="20" height="13" rx="6" fill="#FFB199"/>
    <rect x="112" y="86" width="20" height="14" fill="#FFD9A8"/>
    <path d="M112 100h20l-10 20z" fill="#FFC857"/>
    <path d="M119 112h6l-3 8z" fill="#33130E"/>
  </g>
  <g fill="none" stroke="#FFE9D2" stroke-width="7" stroke-linecap="round" opacity=".85">
    <path d="M62 58c-6-7 6-11 0-19"/>
    <path d="M84 50c-6-7 6-11 0-19"/>
  </g>
</svg>`;

/* 03 牛角括号 — deep night tile, coral { } braces + cream text caret */
const icon03 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('03', '#2B2F48', '#121421', `<linearGradient id="br-03" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF8A6B"/><stop offset="1" stop-color="#FF5A3C"/></linearGradient>`) }
  ${frame('03')}
  <ellipse cx="96" cy="100" rx="66" ry="66" fill="#FF6B4A" opacity=".1"/>
  <g fill="none" stroke="url(#br-03)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" filter="url(#sh-03)">
    <path d="M70 48c-16 0-24 10-24 24v10c0 10-5 16-12 18 7 2 12 8 12 18v10c0 14 8 24 24 24"/>
    <path d="M122 48c16 0 24 10 24 24v10c0 10 5 16 12 18-7 2-12 8-12 18v10c0 14-8 24-24 24"/>
  </g>
  <rect x="90" y="66" width="12" height="60" rx="6" fill="#FFE9D2" filter="url(#sh-03)"/>
  <rect x="86" y="66" width="20" height="60" rx="10" fill="none" stroke="#FFE9D2" stroke-opacity=".28" stroke-width="2"/>
  <g fill="#FFE9D2" opacity=".8">
    <circle cx="96" cy="52" r="3"/>
  </g>
</svg>`;

/* 04 折角纸与牛耳 — cream/amber tile, folded page with horns peeking over the top */
const icon04 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('04', '#FFC66B', '#F2841C', `<linearGradient id="pg-04" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFF4E6"/></linearGradient>`) }
  ${frame('04')}
  <g filter="url(#sh-04)">
    <path d="M50 54h68l30 30v56a8 8 0 0 1-8 8H50a8 8 0 0 1-8-8V62a8 8 0 0 1 8-8z" fill="url(#pg-04)"/>
    <path d="M118 54v22a8 8 0 0 0 8 8h22z" fill="#FFD9A8"/>
    <path d="M118 54l30 30h-22a8 8 0 0 1-8-8z" fill="#F2841C" opacity=".9"/>
  </g>
  <g fill="#7A3A0C" filter="url(#sh-04)">
    <path d="M70 60C58 46 44 34 24 24c4 20 18 38 40 44z"/>
    <path d="M122 60c12-14 26-26 46-36-4 20-18 38-40 44z"/>
  </g>
  <g fill="none" stroke="#B86A22" stroke-width="3" stroke-linecap="round" opacity=".7">
    <path d="M60 54c-8-8-16-14-26-20"/>
    <path d="M132 54c8-8 16-14 26-20"/>
  </g>
  <g fill="#7A3A0C">
    <rect x="58" y="86" width="62" height="8" rx="4"/>
    <rect x="58" y="102" width="78" height="8" rx="4" opacity=".72"/>
    <rect x="58" y="118" width="46" height="8" rx="4" opacity=".72"/>
  </g>
  <rect x="110" y="115" width="9" height="14" rx="3" fill="#F2841C"/>
</svg>`;

/* 05 牛字铅笔 — coral tile, cream 牛 whose vertical stroke is a pencil */
const icon05 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('05', '#FF7A4D', '#D42F1E', `<linearGradient id="pn-05" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF1DE"/><stop offset="1" stop-color="#FFD9A8"/></linearGradient>`) }
  ${frame('05')}
  <circle cx="96" cy="98" r="66" fill="#fff" opacity=".1"/>
  <g fill="none" stroke="#FFF1DE" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" filter="url(#sh-05)">
    <path d="M76 40c-5 9-10 15-17 20"/>
    <path d="M56 78c22-2 46-4 70-8"/>
    <path d="M40 104h112"/>
  </g>
  <g filter="url(#sh-05)">
    <rect x="89" y="40" width="14" height="92" rx="4" fill="url(#pn-05)"/>
    <rect x="89" y="40" width="14" height="16" rx="4" fill="#FFB199"/>
    <rect x="89" y="130" width="14" height="8" fill="#FFD9A8"/>
    <path d="M89 138h14l-7 20z" fill="#FFC857"/>
    <path d="M93.5 151h5l-2.5 7z" fill="#33130E"/>
  </g>
</svg>`;

/* 06 红章文档 — cream tile, paper with a red seal 牛 */
const icon06 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('06', '#FFE9C7', '#FFC27A', `<linearGradient id="pg-06" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFF6EA"/></linearGradient>`) }
  ${frame('06')}
  <g filter="url(#sh-06)">
    <rect x="40" y="34" width="112" height="126" rx="10" fill="url(#pg-06)"/>
  </g>
  <g fill="#7A3A0C">
    <rect x="56" y="54" width="52" height="8" rx="4"/>
    <rect x="56" y="71" width="80" height="8" rx="4" opacity=".7"/>
    <rect x="56" y="88" width="66" height="8" rx="4" opacity=".7"/>
    <rect x="56" y="105" width="38" height="8" rx="4" opacity=".7"/>
  </g>
  <g filter="url(#sh-06)">
    <circle cx="124" cy="124" r="30" fill="#D9372B"/>
    <circle cx="124" cy="124" r="23.5" fill="none" stroke="#FFE9D2" stroke-width="2" opacity=".85"/>
  </g>
  <g fill="none" stroke="#FFE9D2" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M115 108c-2 6-4 10-8 12"/>
    <path d="M108 119c9-1 18-2 27-4"/>
    <path d="M107 132h34"/>
    <path d="M124 106v36"/>
  </g>
</svg>`;

/* 07 肥牛吃纸 — coral tile, chunky cream cow head chewing a sheet of paper */
const icon07 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('07', '#FF7A55', '#D23A22', `<clipPath id="head-07"><rect x="22" y="44" width="116" height="112" rx="50"/></clipPath>`) }
  ${frame('07')}
  <ellipse cx="98" cy="166" rx="72" ry="11" fill="#000" opacity=".17"/>
  <!-- ears -->
  <g fill="#FFF1E2" filter="url(#sh-07)">
    <ellipse cx="20" cy="94" rx="16" ry="10" transform="rotate(-26 20 94)"/>
    <ellipse cx="140" cy="80" rx="15" ry="9.5" transform="rotate(20 140 80)"/>
  </g>
  <ellipse cx="20" cy="94" rx="8" ry="4.4" transform="rotate(-26 20 94)" fill="#FFB3AE"/>
  <ellipse cx="140" cy="80" rx="7.5" ry="4.2" transform="rotate(20 140 80)" fill="#FFB3AE"/>
  <!-- horns -->
  <g fill="#FFD98A" filter="url(#sh-07)">
    <path d="M50 58C38 48 32 30 38 12c14 8 24 24 26 42z"/>
    <path d="M110 58c12-10 18-28 12-46-14 8-24 24-26 42z"/>
  </g>
  <!-- chunky head -->
  <g filter="url(#sh-07)">
    <rect x="22" y="44" width="116" height="112" rx="50" fill="#FFF6EA"/>
  </g>
  <g clip-path="url(#head-07)">
    <ellipse cx="42" cy="74" rx="26" ry="19" fill="#B5653A" opacity=".92"/>
    <ellipse cx="124" cy="132" rx="20" ry="14" fill="#B5653A" opacity=".8"/>
  </g>
  <!-- eyes -->
  <g fill="#2A1410">
    <circle cx="58" cy="96" r="7.2"/>
    <circle cx="104" cy="96" r="7.2"/>
  </g>
  <g fill="#fff">
    <circle cx="60.6" cy="93.4" r="2.6"/>
    <circle cx="106.6" cy="93.4" r="2.6"/>
  </g>
  <g fill="#FF8F8F" opacity=".5">
    <circle cx="40" cy="120" r="6.5"/>
    <circle cx="118" cy="116" r="5.5"/>
  </g>
  <!-- paper being chewed (drawn before the muzzle so it pokes out of the mouth) -->
  <g transform="rotate(-8 134 130)" filter="url(#sh-07)">
    <path d="M98 94a6 6 0 0 1 6-6h48l20 20v58a6 6 0 0 1-6 6H104a6 6 0 0 1-6-6z" fill="#FFFDF7"/>
  </g>
  <g transform="rotate(-8 134 130)">
    <path d="M152 88l20 20h-14a6 6 0 0 1-6-6z" fill="#E8DCC8"/>
    <g fill="#B9AE9C">
      <rect x="118" y="112" width="42" height="6" rx="3"/>
      <rect x="118" y="126" width="50" height="6" rx="3" opacity=".8"/>
      <rect x="118" y="140" width="34" height="6" rx="3" opacity=".8"/>
    </g>
    <rect x="118" y="154" width="24" height="6" rx="3" fill="#F2841C" opacity=".8"/>
  </g>
  <!-- crumbs -->
  <g fill="#FFF6EA">
    <circle cx="150" cy="184" r="2.6"/>
    <circle cx="168" cy="176" r="2.2"/>
    <circle cx="176" cy="154" r="1.8"/>
    <circle cx="60" cy="182" r="2"/>
  </g>
  <!-- muzzle on top, biting the paper -->
  <g filter="url(#sh-07)">
    <ellipse cx="86" cy="132" rx="34" ry="23" fill="#FFB3AE"/>
  </g>
  <g fill="#6B2B2B">
    <ellipse cx="71" cy="127" rx="4.8" ry="6.2"/>
    <ellipse cx="99" cy="127" rx="4.8" ry="6.2"/>
  </g>
  <path d="M74 139c6 7 16 8 24 2" fill="none" stroke="#6B2B2B" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M84 144c2 5 9 5 11 0z" fill="#FF8F8F" opacity=".8"/>
</svg>`;

/* 08 代码肥牛 — deep indigo tile, bull-head outline filled with colourful code snippets */
const icon08 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
${defs('08', '#2E3352', '#131524', `<linearGradient id="cow-08" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2C3253"/><stop offset="1" stop-color="#191C30"/></linearGradient>
  <clipPath id="cowclip-08">
    <path d="M44 74C30 62 24 44 28 26c15 8 26 22 28 40z"/>
    <path d="M148 74c14-12 20-30 16-48-15 8-26 22-28 40z"/>
    <ellipse cx="30" cy="100" rx="16" ry="10" transform="rotate(-24 30 100)"/>
    <ellipse cx="162" cy="100" rx="16" ry="10" transform="rotate(24 162 100)"/>
    <rect x="32" y="58" width="128" height="108" rx="52"/>
  </clipPath>`) }
  ${frame('08')}
  <circle cx="96" cy="112" r="74" fill="#FF7A5C" opacity=".08"/>
  <g clip-path="url(#cowclip-08)">
    <rect x="16" y="16" width="160" height="164" fill="url(#cow-08)"/>
    <g font-family="ui-monospace, Consolas, 'Courier New', monospace" font-weight="700" font-size="13" text-anchor="middle" letter-spacing=".2">
      <text x="96" y="90" fill="#FF7A5C">&lt;/&gt;</text>
      <text x="96" y="108" fill="#FFE9D2">{ "k": 1 }</text>
      <text x="96" y="126" fill="#6FD3C7">fn(x) =&gt; x</text>
      <text x="96" y="144" fill="#FFC66B"># 肥牛</text>
      <text x="96" y="162" fill="#FF9FB2">return;</text>
    </g>
    <rect x="16" y="16" width="160" height="164" fill="none" stroke="#FF7A5C" stroke-opacity=".14" stroke-width="10"/>
  </g>
  <g fill="none" stroke="#FFE9D2" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" filter="url(#sh-08)">
    <path d="M44 74C30 62 24 44 28 26c15 8 26 22 28 40"/>
    <path d="M148 74c14-12 20-30 16-48-15 8-26 22-28 40"/>
    <ellipse cx="30" cy="100" rx="16" ry="10" transform="rotate(-24 30 100)"/>
    <ellipse cx="162" cy="100" rx="16" ry="10" transform="rotate(24 162 100)"/>
    <rect x="32" y="58" width="128" height="108" rx="52"/>
  </g>
</svg>`;

const icons = [
  { id: 'icon-01-roll', name: '红汤卷', tag: '明亮珊瑚红 · 奶油牛卷螺旋 + 热气，最像“肥牛”本身', svg: icon01 },
  { id: 'icon-02-bowl', name: '汤碗与笔', tag: '暖橙 · 汤碗里斜插一支铅笔，肥牛汤 + 写文本', svg: icon02 },
  { id: 'icon-03-horns', name: '牛角括号', tag: '深夜蓝 · 珊瑚色 { } 像一对牛角，中间是文本光标', svg: icon03 },
  { id: 'icon-04-page', name: '折角纸与牛角', tag: '琥珀黄 · 折角文档上方探出一对牛角，正文末尾是文本光标 <strong>（已选定）</strong>', svg: icon04, selected: true },
  { id: 'icon-05-niu', name: '牛字铅笔', tag: '珊瑚红 · 笔画组成“牛”字，竖笔就是铅笔与光标', svg: icon05 },
  { id: 'icon-06-seal', name: '红章文档', tag: '奶油底 · 文档右下角盖一枚“牛”字红章，像手稿与印记', svg: icon06 },
  { id: 'icon-07-chew', name: '肥牛吃纸', tag: '珊瑚红 · 圆滚滚的奶油肥牛脑袋正嚼着一张带字的纸（灵感来自你的提议）', svg: icon07 },
  { id: 'icon-08-codecow', name: '代码肥牛', tag: '深夜蓝 · 牛头轮廓里填满彩色代码片段 </> { } fn(x) # 肥牛（灵感来自你的提议）', svg: icon08 },
];

for (const ic of icons) fs.writeFileSync(path.join(outDir, `${ic.id}.svg`), ic.svg.trim() + '\n');
// chosen app icon (04 折角纸与牛角) — single source of truth used by the preview brand mark / favicon
const chosen = icons.find((ic) => ic.selected) || icons[3];
fs.writeFileSync(path.join(here, 'app-icon.svg'), chosen.svg.trim() + '\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>肥牛文本 · 应用图标候选</title>
<link rel="icon" href="app-icon.svg">
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; background: #14161a; color: #d7dae0; }
  .wrap { max-width: 1180px; margin: 0 auto; padding: 28px 24px 56px; }
  h1 { font-size: 22px; margin: 0 0 6px; font-weight: 650; letter-spacing: .5px; }
  h1 small { font-size: 13px; color: #8b909a; font-weight: 400; margin-left: 8px; }
  .sub { color: #8b909a; font-size: 13px; margin: 0 0 22px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  @media (max-width: 820px) { .grid { grid-template-columns: 1fr; } }
  .card { background: #1b1e24; border: 1px solid #2a2f3a; border-radius: 14px; padding: 18px; display: flex; gap: 18px; align-items: center; }
  .card.selected { border-color: #ffb347; box-shadow: 0 0 0 1px #ffb347, 0 10px 30px rgba(242,132,28,.22); }
  .badge { display: inline-block; margin-left: 7px; padding: 2px 7px; border-radius: 999px; background: #ffb347; color: #2a1a05; font-size: 11px; font-weight: 700; letter-spacing: .5px; vertical-align: 2px; }
  .big { width: 128px; height: 128px; flex: none; border-radius: 28px; overflow: hidden; box-shadow: 0 10px 26px rgba(0,0,0,.45); }
  .big img { width: 100%; height: 100%; display: block; }
  .meta { min-width: 0; flex: 1; }
  .num { font-size: 11px; letter-spacing: 1.5px; color: #ff7a5c; font-weight: 700; }
  .name { font-size: 19px; font-weight: 650; color: #fff; margin: 2px 0 4px; }
  .tag { font-size: 12.5px; color: #9aa0ab; line-height: 1.6; }
  .sizes { display: flex; align-items: flex-end; gap: 14px; margin-top: 14px; }
  .sizes .s { display: flex; flex-direction: column; align-items: center; gap: 5px; font-size: 10px; color: #6f7680; }
  .sizes img { display: block; border-radius: 22%; }
  .desktop { margin-top: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  @media (max-width: 820px) { .desktop { grid-template-columns: 1fr; } }
  .dock { border-radius: 14px; padding: 18px; border: 1px solid #2a2f3a; }
  .dock.dark { background: linear-gradient(160deg, #1d2433, #10141f); }
  .dock.light { background: linear-gradient(160deg, #e9eef6, #cfd8e6); border-color: #c3ccda; }
  .dock h3 { font-size: 12px; margin: 0 0 12px; color: #8b909a; font-weight: 500; }
  .dock.light h3 { color: #5a6473; }
  .row { display: flex; gap: 14px; flex-wrap: wrap; }
  .app { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 11px; color: #c9ced8; width: 64px; }
  .dock.light .app { color: #2c3442; }
  .app img { width: 52px; height: 52px; border-radius: 13px; box-shadow: 0 6px 14px rgba(0,0,0,.35); }
  .app span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 64px; }
  .note { margin-top: 24px; font-size: 12px; color: #7a808b; line-height: 1.7; }
  .note code { background: #22262e; padding: 1px 6px; border-radius: 5px; color: #c9ced8; }
</style>
</head>
<body>
<div class="wrap">
  <h1>肥牛文本 <small>应用图标候选 · 8 款 · 已选定 04 折角纸与牛角</small></h1>
  <p class="sub">192×192 圆角方形（fnOS 卡片 / 应用中心 / 手机桌面 / 标签页 favicon 通用的单一图形）。已选定 <strong>04 · 折角纸与牛角</strong>（琥珀黄底、折角文档 + 牛角 + 光标）；其余 7 款保留作备选。</p>
  <div class="grid">
    ${icons.map((ic, i) => `
    <div class="card${ic.selected ? ' selected' : ''}">
      <div class="big"><img src="app-icons/${ic.id}.svg" alt="${ic.name}"></div>
      <div class="meta">
        <div class="num">0${i + 1}${ic.selected ? '<span class="badge">已选定</span>' : ''}</div>
        <div class="name">${ic.name}</div>
        <div class="tag">${ic.tag}</div>
        <div class="tag" style="color:#6f7680;margin-top:4px">对应文件：<code>app-icons/${ic.id}.svg</code></div>
        <div class="sizes">
          <div class="s"><img src="app-icons/${ic.id}.svg" width="64" height="64" alt=""><span>64</span></div>
          <div class="s"><img src="app-icons/${ic.id}.svg" width="40" height="40" alt=""><span>40</span></div>
          <div class="s"><img src="app-icons/${ic.id}.svg" width="24" height="24" alt=""><span>24</span></div>
          <div class="s"><img src="app-icons/${ic.id}.svg" width="16" height="16" alt=""><span>16</span></div>
        </div>
      </div>
    </div>`).join('')}
  </div>
  <div class="desktop">
    <div class="dock dark"><h3>深色飞牛桌面（52px 卡片）</h3><div class="row">
      ${icons.map((ic) => `<div class="app"><img src="app-icons/${ic.id}.svg" alt=""><span>肥牛文本</span></div>`).join('')}
    </div></div>
    <div class="dock light"><h3>浅色飞牛桌面（52px 卡片）</h3><div class="row">
      ${icons.map((ic) => `<div class="app"><img src="app-icons/${ic.id}.svg" alt=""><span>肥牛文本</span></div>`).join('')}
    </div></div>
  </div>
  <p class="note">SVG 源文件位于 <code>ui-preview/app-icons/</code>，已选定版本同时输出为 <code>ui-preview/app-icon.svg</code>（预览页品牌角标与 favicon 已使用）。M0 打包时由构建脚本导出 <code>ICON.PNG</code>、<code>ICON_256.PNG</code>、<code>icon_64.png</code> 等多尺寸 PNG 并写入 <code>packaging/fnpad/</code> 与 <code>app/ui/images/</code>。</p>
</div>
</body>
</html>`;

fs.writeFileSync(path.join(here, 'app-icons.html'), html);
console.log(`wrote ${icons.length} svgs + app-icons.html`);
