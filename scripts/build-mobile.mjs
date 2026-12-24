#!/usr/bin/env node
/**
 * 零依赖单源编译脚本：将 Markdown 知识库、术语辞典与题库编译为 docs/ 静态 PWA 数据包
 * 运行方式：node scripts/build-mobile.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const DATA_OUT_DIR = path.join(DOCS_DIR, 'data');
const ICONS_OUT_DIR = path.join(DOCS_DIR, 'icons');

/** 课程与文档清单（与 README 学习路线严格对应） */
const STAGES = [
  {
    id: 'stage-0',
    code: '00',
    title: '文献总目与辨伪',
    subtitle: '版本考辨 · 四大避坑原则',
    status: 'ready'
  },
  {
    id: 'stage-1',
    code: '01',
    title: '前置工具箱（先 2）',
    subtitle: '阴阳五行 · 河洛八卦 · 二十四山与罗盘',
    status: 'ready'
  },
  {
    id: 'stage-2',
    code: '02',
    title: '原典总纲与形势派（再 1）',
    subtitle: '《四库提要》《葬书》《发微论》《雪心赋》',
    status: 'ready'
  },
  {
    id: 'stage-3',
    code: '03',
    title: '阳宅文献专题（再 3）',
    subtitle: '《黄帝宅经》《阳宅三要》《八宅明镜》《阳宅十书》',
    status: 'ready'
  },
  {
    id: 'stage-4',
    code: '04',
    title: '理气体系对比',
    subtitle: '三合派 vs 三元玄空派',
    status: 'ready'
  },
  {
    id: 'stage-5',
    code: '05',
    title: '跨学科与实景案例',
    subtitle: '古村落 · 古都选址 · 现代住宅',
    status: 'ready'
  }
];

const DOC_MANIFEST = [
  {
    id: '00-catalog',
    stageId: 'stage-0',
    relPath: '00-文献总目与版本考辨.md',
    title: '现存文献总目与版本考辨',
    shortTitle: '文献总目',
    category: '总纲',
    readMinutes: 6,
    isLesson: true
  },
  {
    id: '01-01',
    stageId: 'stage-1',
    relPath: '01-前置工具箱/01-阴阳五行与干支体系.md',
    title: '01 · 阴阳五行与干支体系',
    shortTitle: '阴阳五行干支',
    category: '阶段一',
    readMinutes: 8,
    isLesson: true
  },
  {
    id: '01-02',
    stageId: 'stage-1',
    relPath: '01-前置工具箱/02-河洛八卦与先后天演变.md',
    title: '02 · 河洛八卦与先后天演变',
    shortTitle: '河洛八卦先后天',
    category: '阶段一',
    readMinutes: 8,
    isLesson: true
  },
  {
    id: '01-03',
    stageId: 'stage-1',
    relPath: '01-前置工具箱/03-二十四山与罗盘基础圈层.md',
    title: '03 · 二十四山与罗盘基础圈层',
    shortTitle: '二十四山与罗盘',
    category: '阶段一',
    readMinutes: 10,
    isLesson: true
  },
  {
    id: '02-01',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/01-四库全书总目提要选读.md',
    title: '01 · 《四库全书总目提要》堪舆选读',
    shortTitle: '四库提要选读',
    category: '阶段二',
    readMinutes: 7,
    isLesson: true
  },
  {
    id: '02-02',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/02-葬书核心全文六维精读.md',
    title: '02 · 《葬书》核心全文六维精读',
    shortTitle: '葬书六维精读',
    category: '阶段二',
    readMinutes: 12,
    isLesson: true
  },
  {
    id: '02-03',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/03-发微论精读.md',
    title: '03 · 宋·蔡元定《发微论》精读',
    shortTitle: '发微论精读',
    category: '阶段二',
    readMinutes: 10,
    isLesson: true
  },
  {
    id: '02-04',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/04-雪心赋精选精读.md',
    title: '04 · 《雪心赋》精选精读',
    shortTitle: '雪心赋精读',
    category: '阶段二',
    readMinutes: 7,
    isLesson: true
  },
  {
    id: '02-05',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/05-撼龙经疑龙经精选导读.md',
    title: '05 · 《撼龙经》《疑龙经》精选导读',
    shortTitle: '撼龙疑龙经',
    category: '阶段二',
    readMinutes: 8,
    isLesson: true
  },
  {
    id: '02-06',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/06-形势派实战操作手册.md',
    title: '06 · 形势派（峦头）实战操作手册',
    shortTitle: '形势实操手册',
    category: '阶段二',
    readMinutes: 10,
    isLesson: true
  },
  {
    id: '02-readme',
    stageId: 'stage-2',
    relPath: '02-原典总纲与形势派/README.md',
    title: '阶段二导读 · 原典总纲与形势派',
    shortTitle: '阶段二导读',
    category: '阶段二',
    readMinutes: 3,
    isLesson: false
  },
  {
    id: '03-01',
    stageId: 'stage-3',
    relPath: '03-阳宅文献专题/01-黄帝宅经选段精读.md',
    title: '01 · 《黄帝宅经》选段精读',
    shortTitle: '黄帝宅经',
    category: '阶段三',
    readMinutes: 7,
    isLesson: true
  },
  {
    id: '03-02',
    stageId: 'stage-3',
    relPath: '03-阳宅文献专题/02-阳宅三要与八宅明镜精读.md',
    title: '02 · 《阳宅三要》与《八宅明镜》实操手册',
    shortTitle: '八宅实操手册',
    category: '阶段三',
    readMinutes: 14,
    isLesson: true
  },
  {
    id: '03-03',
    stageId: 'stage-3',
    relPath: '03-阳宅文献专题/03-阳宅十书与传统民居空间精读.md',
    title: '03 · 《阳宅十书》与传统民居空间精读',
    shortTitle: '阳宅十书',
    category: '阶段三',
    readMinutes: 7,
    isLesson: true
  },
  {
    id: '03-readme',
    stageId: 'stage-3',
    relPath: '03-阳宅文献专题/README.md',
    title: '阶段三导读 · 阳宅文献专题',
    shortTitle: '阶段三导读',
    category: '阶段三',
    readMinutes: 3,
    isLesson: false
  },
  {
    id: '04-01',
    stageId: 'stage-4',
    relPath: '04-理气体系对比/01-三合派框架拆解-地理五诀.md',
    title: '01 · 三合派手把手实操手册（《地理五诀》）',
    shortTitle: '三合实操手册',
    category: '阶段四',
    readMinutes: 15,
    isLesson: true
  },
  {
    id: '04-02',
    stageId: 'stage-4',
    relPath: '04-理气体系对比/02-三元玄空派框架拆解.md',
    title: '02 · 三元玄空飞星手把手排盘手册',
    shortTitle: '玄空排盘手册',
    category: '阶段四',
    readMinutes: 16,
    isLesson: true
  },
  {
    id: '04-03',
    stageId: 'stage-4',
    relPath: '04-理气体系对比/03-四大流派同案横评专题.md',
    title: '03 · 四大流派同案横评（真实操作全景）',
    shortTitle: '四派同案横评',
    category: '阶段四',
    readMinutes: 12,
    isLesson: true
  },
  {
    id: '04-readme',
    stageId: 'stage-4',
    relPath: '04-理气体系对比/README.md',
    title: '阶段四导读 · 理气体系对比',
    shortTitle: '阶段四导读',
    category: '阶段四',
    readMinutes: 3,
    isLesson: false
  },
  {
    id: '05-01',
    stageId: 'stage-5',
    relPath: '05-跨学科与实景案例/01-古村落与古都选址实景复盘.md',
    title: '01 · 古村落与古都选址实景复盘',
    shortTitle: '宏村与北京',
    category: '阶段五',
    readMinutes: 8,
    isLesson: true
  },
  {
    id: '05-02',
    stageId: 'stage-5',
    relPath: '05-跨学科与实景案例/02-现代城市高层住宅批判性复盘指南.md',
    title: '02 · 现代城市高层住宅批判性复盘指南',
    shortTitle: '现代看房指南',
    category: '阶段五',
    readMinutes: 8,
    isLesson: true
  },
  {
    id: '05-readme',
    stageId: 'stage-5',
    relPath: '05-跨学科与实景案例/README.md',
    title: '阶段五导读 · 跨学科与实景案例',
    shortTitle: '阶段五导读',
    category: '阶段五',
    readMinutes: 3,
    isLesson: false
  },
  {
    id: '99-template',
    stageId: 'stage-0',
    relPath: '99-参考词典与模板/文献精读笔记模板.md',
    title: '六维文献精读笔记模板',
    shortTitle: '精读模板',
    category: '工具',
    readMinutes: 3,
    isLesson: false
  }
];

/** 建立相对路径 → docId 映射，供文内跳转使用 */
const PATH_TO_ID = new Map();
for (const d of DOC_MANIFEST) {
  PATH_TO_ID.set(path.posix.normalize(d.relPath), d.id);
}
PATH_TO_ID.set('README.md', '__plan__');
PATH_TO_ID.set('99-参考词典与模板/术语辞典.md', '__glossary__');

/** 严格 HTML 转义，防止 XSS 注入 */
export function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** 将标题文本转为安全的锚点 ID */
function slugifyHeading(text, index) {
  const clean = String(text)
    .replace(/[`*_~]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\u4e00-\u9fa5a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean ? `sec-${index}-${clean.slice(0, 28)}` : `sec-${index}`;
}

/** 解析行内 Markdown（先转义，再做有限白名单语法与协议校验） */
function renderInline(raw, currentRelPath) {
  // 暂存行内代码，避免内部字符被加粗/斜体误解析
  const codeTokens = [];
  let text = String(raw).replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // 暂存链接，先校验协议或内部路径
  const linkTokens = [];
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, hrefRaw) => {
    const href = hrefRaw.trim();
    const safeLabel = escapeHtml(label);
    const idx = linkTokens.length;

    if (href.startsWith('./') || href.startsWith('../') || (!href.includes(':') && href.endsWith('.md'))) {
      const baseDir = path.posix.dirname(currentRelPath);
      const targetPath = path.posix.normalize(path.posix.join(baseDir, href.split('#')[0]));
      const docId = PATH_TO_ID.get(targetPath);
      if (docId) {
        linkTokens.push(
          `<button type="button" class="inline-doc-link" data-doc-id="${escapeHtml(docId)}">${safeLabel}</button>`
        );
        return `\u0000LINK${idx}\u0000`;
      }
      // 未收录的相对路径降级为纯文本，避免死链
      linkTokens.push(`<span class="inline-ref">${safeLabel}</span>`);
      return `\u0000LINK${idx}\u0000`;
    }

    if (/^https?:\/\//i.test(href)) {
      linkTokens.push(
        `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`
      );
      return `\u0000LINK${idx}\u0000`;
    }

    // 拦截 javascript:/data:/vbscript: 等危险协议
    linkTokens.push(`<span class="inline-blocked">${safeLabel}</span>`);
    return `\u0000LINK${idx}\u0000`;
  });

  // 全部剩余文本严格 HTML 转义
  text = escapeHtml(text);

  // 粗体与斜体
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

  // 还原占位符
  text = text.replace(/\u0000LINK(\d+)\u0000/g, (_, i) => linkTokens[Number(i)]);
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeTokens[Number(i)]);

  return text;
}

/** 拆解 Markdown 表格行 */
function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

/** 校验是否为表格对齐分隔行 */
function isTableSeparator(line) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

/** 解析对齐属性 */
function parseTableAlignments(line) {
  return splitTableRow(line).map((c) => {
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

/** 完整安全 Markdown → HTML 编译器（同时提取目录 TOC） */
export function renderMarkdown(markdown, currentRelPath = '') {
  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const htmlParts = [];
  const toc = [];
  let headingCount = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 空行跳过
    if (!trimmed) {
      i += 1;
      continue;
    }

    // 白名单支持 <details> / <summary> 折叠答案块
    if (trimmed === '<details>') {
      i += 1;
      let summaryText = '点击展开详情';
      if (i < lines.length) {
        const sm = lines[i].trim().match(/^<summary>(.*)<\/summary>$/);
        if (sm) {
          summaryText = sm[1];
          i += 1;
        }
      }
      const innerLines = [];
      while (i < lines.length && lines[i].trim() !== '</details>') {
        innerLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim() === '</details>') i += 1;
      const inner = renderMarkdown(innerLines.join('\n'), currentRelPath);
      htmlParts.push(
        `<details class="md-details"><summary>${escapeHtml(summaryText)}</summary><div class="md-details-body">${inner.html}</div></details>`
      );
      continue;
    }

    // 围栏代码块
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const cls = lang ? ` class="lang-${escapeHtml(lang.replace(/[^a-z0-9_-]/g, ''))}"` : '';
      htmlParts.push(`<div class="code-wrap"><pre><code${cls}>${escapeHtml(codeLines.join('\n'))}</code></pre></div>`);
      continue;
    }

    // 水平分割线
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      htmlParts.push('<hr>');
      i += 1;
      continue;
    }

    // 标题
    const hm = line.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      const level = hm[1].length;
      const text = hm[2].trim();
      headingCount += 1;
      const id = slugifyHeading(text, headingCount);
      if (level >= 2 && level <= 3) {
        toc.push({
          id,
          level,
          text: text.replace(/[`*]/g, '').trim()
        });
      }
      htmlParts.push(`<h${level} id="${id}">${renderInline(text, currentRelPath)}</h${level}>`);
      i += 1;
      continue;
    }

    // 表格
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim().length > 0) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = headers
        .map((cell, ci) => `<th style="text-align:${aligns[ci] || 'left'}">${renderInline(cell, currentRelPath)}</th>`)
        .join('');
      const tbody = rows
        .map((row) => {
          const tds = headers
            .map((_, ci) => `<td style="text-align:${aligns[ci] || 'left'}">${renderInline(row[ci] ?? '', currentRelPath)}</td>`)
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');
      htmlParts.push(
        `<div class="table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`
      );
      continue;
    }

    // 引用块
    if (trimmed.startsWith('>')) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const inner = renderMarkdown(qLines.join('\n'), currentRelPath);
      htmlParts.push(`<blockquote>${inner.html}</blockquote>`);
      continue;
    }

    // 无序列表（支持缩进子列表简化为二级项）
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = cur.match(/^(\s*)[-*]\s+(.+)$/);
        if (!m) break;
        const nested = m[1].length >= 2;
        items.push(`<li class="${nested ? 'sub-li' : ''}">${renderInline(m[2].trim(), currentRelPath)}</li>`);
        i += 1;
      }
      htmlParts.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // 有序列表
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = cur.match(/^(\s*)(?:\d+\.|[-*])\s+(.+)$/);
        if (!m) break;
        const isSubBullet = m[1].length >= 2 && /^\s*[-*]\s+/.test(cur);
        items.push(`<li class="${isSubBullet ? 'sub-li' : ''}">${renderInline(m[2].trim(), currentRelPath)}</li>`);
        i += 1;
      }
      htmlParts.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // 普通段落
    const pLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      const ct = cur.trim();
      if (
        !ct ||
        ct.startsWith('#') ||
        ct.startsWith('>') ||
        ct.startsWith('```') ||
        ct === '<details>' ||
        /^(-{3,}|\*{3,})$/.test(ct) ||
        /^[-*]\s+/.test(ct) ||
        /^\d+\.\s+/.test(ct) ||
        (ct.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      pLines.push(ct);
      i += 1;
    }
    htmlParts.push(`<p>${pLines.map((p) => renderInline(p, currentRelPath)).join('<br>')}</p>`);
  }

  return { html: htmlParts.join('\n'), toc };
}

/** 解析 术语辞典.md 提取结构化词条 */
function parseGlossary(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const terms = [];
  let currentModule = '通用术语';

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const hm = trimmed.match(/^##\s+(.+)$/);
    if (hm) {
      currentModule = hm[1].replace(/[（(][^）)]*[）)]/g, '').trim();
      continue;
    }
    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cols = splitTableRow(lines[i]);
        if (cols.length >= 3) {
          const term = cols[0].replace(/\*\*/g, '').trim();
          const pinyin = cols[1].trim();
          const definition = cols[2].trim();
          const school = (cols[3] || '通用').trim();
          if (term && definition) {
            terms.push({
              id: `term-${String(terms.length + 1).padStart(3, '0')}`,
              term,
              pinyin,
              definition,
              school,
              module: currentModule
            });
          }
        }
        i += 1;
      }
      i -= 1;
    }
  }
  return terms;
}

/** 使用 Node.js 内置 zlib 生成有效 PNG 图标（朱砂印章底色 + 金色八卦/罗盘极简几何） */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderCompassIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.36;
  const rInner = size * 0.25;
  const rRing = size * 0.018;
  const corner = size * 0.22;

  // 配色：朱砂红底 #9E3B33，宣纸金 #F3E5C8
  const bg = [158, 59, 51];
  const bgDeep = [126, 42, 36];
  const gold = [243, 229, 200];

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x += 1) {
      const idx = rowStart + 1 + x * 4;
      // 圆角矩形蒙版（抗锯齿简化为平滑边缘）
      const dxRect = Math.max(Math.abs(x - cx) - (cx - corner), 0);
      const dyRect = Math.max(Math.abs(y - cy) - (cy - corner), 0);
      const distRect = Math.hypot(dxRect, dyRect);
      let alpha = 255;
      if (distRect > corner) alpha = 0;
      else if (distRect > corner - 1.5) alpha = Math.round(((corner - distRect) / 1.5) * 255);

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      // 轻微径向渐变底
      const t = Math.min(dist / (size * 0.72), 1);
      let r = Math.round(bg[0] * (1 - t * 0.2) + bgDeep[0] * (t * 0.2));
      let g = Math.round(bg[1] * (1 - t * 0.2) + bgDeep[1] * (t * 0.2));
      let b = Math.round(bg[2] * (1 - t * 0.2) + bgDeep[2] * (t * 0.2));

      // 罗盘外圈、内圈
      const onOuter = Math.abs(dist - rOuter) <= rRing;
      const onInner = Math.abs(dist - rInner) <= rRing * 0.85;

      // 八方位短刻度
      const angle = Math.atan2(dy, dx);
      const sectorDist = Math.abs((((angle + Math.PI) / (Math.PI / 4)) % 1) - 0.5);
      const onTick = dist >= rInner && dist <= rOuter && sectorDist > 0.445;

      // 中心菱形指针（竖向南北针）
      const diamondTop = Math.abs(dx) * 3.1 + Math.abs(dy) <= rInner * 0.88 && dy <= 0;
      const diamondBot = Math.abs(dx) * 3.1 + Math.abs(dy) <= rInner * 0.88 && dy > 0 && Math.abs(dx) * 3.1 + Math.abs(dy) >= rInner * 0.62;
      const centerDot = dist <= size * 0.036;

      if (onOuter || onInner || onTick || diamondTop || diamondBot || centerDot) {
        r = gold[0];
        g = gold[1];
        b = gold[2];
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = alpha;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function build() {
  fs.mkdirSync(DATA_OUT_DIR, { recursive: true });
  fs.mkdirSync(ICONS_OUT_DIR, { recursive: true });

  // 1. 编译文档
  const docs = DOC_MANIFEST.map((meta) => {
    const absPath = path.join(ROOT, meta.relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`缺失源文档: ${meta.relPath}`);
    }
    const raw = fs.readFileSync(absPath, 'utf8');
    const { html, toc } = renderMarkdown(raw, meta.relPath);
    if (!html || html.trim().length < 20) {
      throw new Error(`文档渲染结果过短: ${meta.relPath}`);
    }
    return {
      ...meta,
      toc,
      html
    };
  });

  // 2. 解析术语辞典
  const glossaryPath = path.join(ROOT, '99-参考词典与模板/术语辞典.md');
  if (!fs.existsSync(glossaryPath)) {
    throw new Error('缺失术语辞典: 99-参考词典与模板/术语辞典.md');
  }
  const glossary = parseGlossary(fs.readFileSync(glossaryPath, 'utf8'));
  if (glossary.length < 25) {
    throw new Error(`术语词条数量不足，期望 >= 25，实际为 ${glossary.length}`);
  }

  // 3. 校验题库
  const quizzesPath = path.join(ROOT, 'data/quizzes.json');
  if (!fs.existsSync(quizzesPath)) {
    throw new Error('缺失题库文件: data/quizzes.json');
  }
  const quizzes = JSON.parse(fs.readFileSync(quizzesPath, 'utf8'));
  if (!Array.isArray(quizzes) || quizzes.length < 18) {
    throw new Error(`题库数量不足，期望 >= 18，实际为 ${Array.isArray(quizzes) ? quizzes.length : '非数组'}`);
  }
  const docIdSet = new Set(docs.map((d) => d.id));
  const quizIdSet = new Set();
  for (const q of quizzes) {
    if (!q.id || quizIdSet.has(q.id)) throw new Error(`题库 ID 重复或为空: ${q.id}`);
    quizIdSet.add(q.id);
    if (!q.question || !q.explanation || !q.topic) throw new Error(`题目字段不完整: ${q.id}`);
    if (!Array.isArray(q.options) || q.options.length !== 4) throw new Error(`题目选项必须为 4 项: ${q.id}`);
    if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3) {
      throw new Error(`题目 answerIndex 非法: ${q.id}`);
    }
    if (!docIdSet.has(q.lessonId)) {
      throw new Error(`题目 lessonId 未找到对应讲义: ${q.id} -> ${q.lessonId}`);
    }
  }

  // 3.5 校验随身工具静态参考数据
  const toolsPath = path.join(ROOT, 'data/reference-tools.json');
  if (!fs.existsSync(toolsPath)) {
    throw new Error('缺失随身工具数据: data/reference-tools.json');
  }
  const referenceTools = JSON.parse(fs.readFileSync(toolsPath, 'utf8'));
  const mList = referenceTools.mountains;
  if (!Array.isArray(mList) || mList.length !== 24) {
    throw new Error(`mountains 必须为 24 项，实际为 ${Array.isArray(mList) ? mList.length : '非数组'}`);
  }
  if (mList[0].name !== '子' || mList[0].center !== 0) {
    throw new Error(`mountains[0] 必须为「子」(中心 0°)，实际为 ${mList[0].name}(${mList[0].center}°)`);
  }
  for (let idx = 0; idx < mList.length; idx += 1) {
    const cur = mList[idx];
    const next = mList[(idx + 1) % 24];
    const span = (cur.end - cur.start + 360) % 360;
    if (Math.abs(span - 15) > 1e-9) throw new Error(`二十四山跨度不为 15°: ${cur.name}`);
    const expCenter = (cur.start + 7.5) % 360;
    if (Math.abs(cur.center - expCenter) > 1e-9) throw new Error(`二十四山中心角错误: ${cur.name}`);
    if (Math.abs(cur.end - next.start) > 1e-9) throw new Error(`二十四山区间不连续: ${cur.name} -> ${next.name}`);
  }
  if (!Array.isArray(referenceTools.luoshuGrid) || referenceTools.luoshuGrid.length !== 9) {
    throw new Error('luoshuGrid 必须为 9 格');
  }
  if (!Array.isArray(referenceTools.xiantianGrid) || referenceTools.xiantianGrid.length !== 9) {
    throw new Error('xiantianGrid 必须为 9 格');
  }
  if (!Array.isArray(referenceTools.wuxing) || referenceTools.wuxing.length !== 5) {
    throw new Error('wuxing 必须为 5 项');
  }
  if (!Array.isArray(referenceTools.stems) || referenceTools.stems.length !== 10) {
    throw new Error('stems 必须为 10 项');
  }
  if (!Array.isArray(referenceTools.branches) || referenceTools.branches.length !== 12) {
    throw new Error('branches 必须为 12 项');
  }
  if (!Array.isArray(referenceTools.pronunciations) || referenceTools.pronunciations.length < 20) {
    throw new Error('pronunciations 数量不足 20 项');
  }
  if (!Array.isArray(referenceTools.mnemonics) || referenceTools.mnemonics.length < 5) {
    throw new Error('mnemonics 数量不足 5 组');
  }

  // 4. 输出 bundle.json
  const bundle = {
    meta: {
      appName: '堪舆精读',
      subtitle: '中国风水学文献精读与随身巩固',
      version: '2.1.0',
      builtAt: new Date().toISOString(),
      docCount: docs.length,
      lessonCount: docs.filter((d) => d.isLesson).length,
      glossaryCount: glossary.length,
      quizCount: quizzes.length,
      toolsVersion: '1.0.0'
    },
    stages: STAGES,
    docs,
    glossary,
    quizzes,
    referenceTools
  };
  const bundlePath = path.join(DATA_OUT_DIR, 'bundle.json');
  fs.writeFileSync(bundlePath, JSON.stringify(bundle, null, 2), 'utf8');

  // 5. 生成 GitHub Pages 标记文件 .nojekyll
  fs.writeFileSync(path.join(DOCS_DIR, '.nojekyll'), '', 'utf8');

  // 6. 生成图标（SVG + 3 张 PNG）
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#9E3B33"/>
  <circle cx="256" cy="256" r="184" fill="none" stroke="#F3E5C8" stroke-width="18"/>
  <circle cx="256" cy="256" r="128" fill="none" stroke="#F3E5C8" stroke-width="14"/>
  <g stroke="#F3E5C8" stroke-width="14" stroke-linecap="round">
    <line x1="256" y1="72" x2="256" y2="128"/>
    <line x1="256" y1="384" x2="256" y2="440"/>
    <line x1="72" y1="256" x2="128" y2="256"/>
    <line x1="384" y1="256" x2="440" y2="256"/>
    <line x1="126" y1="126" x2="165" y2="165"/>
    <line x1="347" y1="347" x2="386" y2="386"/>
    <line x1="386" y1="126" x2="347" y2="165"/>
    <line x1="165" y1="347" x2="126" y2="386"/>
  </g>
  <polygon points="256,144 292,256 220,256" fill="#F3E5C8"/>
  <polygon points="256,368 292,256 220,256" fill="none" stroke="#F3E5C8" stroke-width="14" stroke-linejoin="round"/>
  <circle cx="256" cy="256" r="18" fill="#F3E5C8"/>
</svg>
`;
  fs.writeFileSync(path.join(ICONS_OUT_DIR, 'icon.svg'), svg, 'utf8');
  fs.writeFileSync(path.join(ICONS_OUT_DIR, 'icon-192.png'), renderCompassIconPng(192));
  fs.writeFileSync(path.join(ICONS_OUT_DIR, 'icon-512.png'), renderCompassIconPng(512));
  fs.writeFileSync(path.join(ICONS_OUT_DIR, 'apple-touch-icon.png'), renderCompassIconPng(180));

  console.log(
    `BUILD_OK docs=${bundle.meta.docCount} lessons=${bundle.meta.lessonCount} glossary=${bundle.meta.glossaryCount} quizzes=${bundle.meta.quizCount} mountains=${referenceTools.mountains.length} pron=${referenceTools.pronunciations.length} bundleBytes=${fs.statSync(bundlePath).size}`
  );
}

// 仅在作为入口脚本执行时运行 build()
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  build();
}
