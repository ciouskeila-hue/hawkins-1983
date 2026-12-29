// i18n.js — 中英双语：中文原文为 key，英文对照显示在中文下方/后方。
// 词典在 i18n-en.js（对话字幕 + 界面文案逐条翻译）。查不到的原文只显示中文，不编造。
import { EN } from './i18n-en.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 纯文本查译：先整句精确匹配，再剥掉首尾标点/空白匹配
export function enOf(text) {
  if (!text) return '';
  const t = String(text).trim();
  if (EN[t]) return EN[t];
  const core = t.replace(/^[▸·\s]+/, '').replace(/[\s]+$/, '');
  return EN[core] || '';
}

// 说话人名双语：十一 → 十一 Eleven；十一（低声）→ 十一 Eleven（低声）
export function whoBi(who) {
  if (!who) return who;
  const m = String(who).match(/^([^（(]+)([（(].*)?$/);
  if (!m) return who;
  const en = EN[m[1].trim()];
  return en ? `${m[1].trim()} ${en}${m[2] || ''}` : who;
}

// 字幕 HTML：中文一行 + 英文一行（小字）
export function subHtml(who, text, color) {
  const en = enOf(text);
  const enLine = en ? `<span class="en" style="display:block;font-size:.62em;line-height:1.45;color:#b9c9d6;margin-top:.15em;letter-spacing:.01em">${esc(en)}</span>` : '';
  const name = who ? `<b style="color:${color || '#fff'}">${esc(whoBi(who))}</b>` : '';
  return name + esc(text) + enLine;
}

// 通用文案 HTML：中文 + 英文小字行；原文可能含 HTML 标签时只在查到译文时追加
export function biHtml(text) {
  const en = enOf(String(text).replace(/<[^>]+>/g, ''));
  if (!en) return text;
  return `${text}<span class="en" style="display:block;font-size:.78em;line-height:1.45;color:#9fb6c6">${esc(en)}</span>`;
}

// 纯文本双语（textContent 场景）：中文 / English
export function biText(text) {
  const en = enOf(text);
  return en ? `${text} / ${en}` : text;
}
