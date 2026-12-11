// 아주 기초적인 블로그 엔진. 의존성 없음.
//
// 원리: posts/*.md  →  마크다운을 HTML로  →  template.html 의 {{빈칸}} 채우기  →  dist/
//
//   node build.js              dist/ 만들기
//   node build.js serve        만들고 http://localhost:4000 에서 보기 (저장하면 다시 만듦, 새로고침은 직접)
//   node build.js new 제목      posts/ 에 새 글 파일 만들기
//   로컬 에디터는 별도 저장소: github.com/sungbinlee/blog-editor

const fs = require('fs');
const path = require('path');
process.chdir(__dirname); // 어느 폴더에서 실행해도 같게

const site = JSON.parse(fs.readFileSync('site.json', 'utf8'));
const template = fs.readFileSync('template.html', 'utf8');

// ── 작은 도구들 ─────────────────────────────────────
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const slug = s => s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 시간

function save(file, content) {
  file = path.join('dist', file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// ── 1. 글 머리말 읽기 ───────────────────────────────
// ---
// title: 제목
// tags: [a, b]
// ---
function readPost(file) {
  const src = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); // BOM·윈도우 줄바꿈 정리
  const m = src.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  for (const line of (m ? m[1] : '').split('\n')) {
    const [key, ...rest] = line.split(':');
    let value = rest.join(':').trim();
    value = value.replace(/^(["'])(.*)\1$/, '$2');
    if (key.trim() === 'tags') value = value.replace(/^\[|\]$/g, '').split(',').map(s => s.trim()).filter(Boolean);
    if (key.trim()) meta[key.trim()] = value;
  }
  return { meta, body: m ? src.slice(m[0].length) : src };
}

// ── 2. 마크다운 → HTML ──────────────────────────────
// 지원: # 제목, 문단, - 목록, 1. 목록, > 인용, ``` 코드, | 표 |, ---, **굵게**, *기울임*, `코드`, [링크](주소), ![그림](주소)
// 그 밖에는 HTML 을 그대로 쓰면 됩니다.
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy">')
    .replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (_, t, url) => `<a href="${url}">${t || url}</a>`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

function markdown(src) {
  const lines = src.split('\n');
  const out = [];
  const headings = [];
  const used = {};
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    let m;

    if (!line.trim()) { i++; }

    else if (line.trimStart().startsWith('```')) {           // 코드 블록 (들여써도 됨)
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) code.push(lines[i++].slice(line.search(/\S/)));
      i++;
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
    }

    else if ((m = line.match(/^(#{1,6}) (.*)/))) {           // 제목
      const level = Math.max(2, m[1].length); // 본문의 # 은 ## 로 (h1 은 글 제목 하나만)
      let id = slug(text(m[2])) || 'h';
      used[id] = (used[id] || 0) + 1;
      if (used[id] > 1) id += '-' + used[id];
      if (level === 2 || level === 3) headings.push({ level, id, title: text(inline(m[2])) });
      out.push(`<h${level} id="${id}">${inline(m[2])}</h${level}>`);
      i++;
    }

    else if (/^(---|\*\*\*)\s*$/.test(line)) { out.push('<hr>'); i++; }

    else if (line.startsWith('>')) {                          // 인용
      const quote = [];
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^> ?/, ''));
      out.push(`<blockquote>${markdown(quote.join('\n')).html}</blockquote>`);
    }

    else if (/^\s*([-*]|\d+\.) /.test(line)) {                // 목록 (들여쓰면 한 단계 안으로)
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i]) && /^\s*\d+\./.test(lines[i]) === ordered) {
        const indent = lines[i].match(/^\s*/)[0].length;
        items.push(`<li${indent ? ' class="sub"' : ''}>${inline(lines[i++].replace(/^\s*([-*]|\d+\.) /, ''))}</li>`);
      }
      out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`);
    }

    else if (line.startsWith('|')) {                         // 표
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = (row, tag) => '<tr>' + row.slice(1, -1).split('|').map(c => `<${tag}>${inline(c.trim())}</${tag}>`).join('') + '</tr>';
      const body = rows.slice(2).map(r => cells(r, 'td')).join('\n');
      out.push(`<table>\n<thead>${cells(rows[0], 'th')}</thead>\n<tbody>\n${body}\n</tbody>\n</table>`);
    }

    else if (line.trimStart().startsWith('<')) {                          // HTML 은 빈 줄까지 그대로
      const html = [];
      while (i < lines.length && lines[i].trim()) html.push(lines[i++]);
      out.push(html.join('\n'));
    }

    else {                                                    // 문단
      const para = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !/^(#|\s*```|>|\||\s*([-*]|\d+\.) )/.test(lines[i])) para.push(lines[i++]);
      out.push(`<p>${inline(para.join('\n'))}</p>`);
    }
  }
  return { html: out.join('\n'), headings };
}

// ── 3. 페이지 만들기 ────────────────────────────────
// 구글 애널리틱스: site.json 의 "ga" 에 측정 ID(G-…)가 있을 때만, 실제 도메인에서만 집계 (localhost·에디터는 제외)
const analytics = /^G-[A-Z0-9]+$/.test(site.ga || '') ? `
<script async src="https://www.googletagmanager.com/gtag/js?id=${site.ga}"></script>
<script>if (location.hostname === ${JSON.stringify(new URL(site.url).hostname)}) { window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${site.ga}'); }</script>` : '';

function render(page) {
  const values = {
    site: esc(site.title),
    author: esc(site.author),
    title: esc(page.title),
    description: esc(page.description || site.description),
    url: site.url + encodeURI(page.url),
    type: page.type || 'website',
    head: (page.head || '') + analytics,
    content: page.content,
  };
  return template.replace(/{{(\w+)}}/g, (_, key) => values[key] ?? '');
}

function postList(posts) {
  return '<ul class="list">\n' + posts.map(p =>
    `<li><time>${p.date}</time> <a href="${encodeURI(p.url)}">${esc(p.title)}</a></li>`).join('\n') + '\n</ul>';
}

function build() {
  fs.rmSync('dist', { recursive: true, force: true });

  // 글 모으기: posts/2026-12-11-제목.md
  const posts = fs.readdirSync('posts').filter(f => f.endsWith('.md')).map(file => {
    const { meta, body } = readPost(path.join('posts', file));
    const [, day, name] = file.match(/^(\d{4}-\d{1,2}-\d{1,2})-(.+)\.md$/) || [, '', file.replace(/\.md$/, '')];
    const { html, headings } = markdown(body);
    return {
      title: meta.title || name,
      date: meta.date || day.replace(/-(\d)\b/g, '-0$1'),
      tags: meta.tags || [],
      description: meta.description || '',
      draft: meta.draft === 'true',
      url: meta.permalink || `/${name}/`,
      html, headings,
    };
  }).filter(p => !p.draft).sort((a, b) => b.date.localeCompare(a.date));

  // 글 페이지
  for (const p of posts) {
    const toc = p.headings.length >= 3
      ? `<details class="toc"${p.headings.length <= 8 ? ' open' : ''}><summary>Contents</summary><ul>${p.headings.map(h => `<li class="h${h.level}"><a href="#${h.id}">${h.title}</a></li>`).join('')}</ul></details>`
      : '';
    const tags = p.tags.map(t => `<a href="/tags/#${slug(t)}">#${esc(t)}</a>`).join(' ');
    const jsonld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description,
      datePublished: p.date, author: { '@type': 'Person', name: site.author }, url: site.url + encodeURI(p.url), inLanguage: 'ko' };
    save(p.url + 'index.html', render({
      title: `${p.title} | ${site.title}`, description: p.description, url: p.url, type: 'article',
      head: `<meta property="article:published_time" content="${p.date}">\n<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>`,
      content: `<article>\n<h1>${esc(p.title)}</h1>\n<p class="meta">${p.date}</p>\n${toc}\n${p.html}\n<p class="tags">${tags}</p>\n</article>`,
    }));
  }

  // 첫 페이지
  save('index.html', render({ title: site.title, url: '/', content: `<h1 class="home-title">${esc(site.title)}</h1>\n${postList(posts)}` }));

  // 태그 페이지 (한 페이지에 모두)
  const byTag = {};
  for (const p of posts) for (const t of p.tags) (byTag[slug(t)] ||= { name: t, posts: [] }).posts.push(p);
  save('tags/index.html', render({ title: `Tags | ${site.title}`, url: '/tags/',
    content: '<h1>Tags</h1>\n' + Object.keys(byTag).sort().map(t => `<h2 id="${t}">#${esc(byTag[t].name)}</h2>\n${postList(byTag[t].posts)}`).join('\n') }));

  // 고정 페이지: pages/about.md → /about/
  for (const file of fs.readdirSync('pages').filter(f => f.endsWith('.md'))) {
    const { meta, body } = readPost(path.join('pages', file));
    const url = `/${file.replace(/\.md$/, '')}/`;
    save(url + 'index.html', render({ title: `${meta.title} | ${site.title}`, description: meta.description, url,
      content: `<article>\n<h1>${esc(meta.title || '')}</h1>\n${markdown(body).html}\n</article>` }));
  }

  // 404, 스타일, 미디어
  save('404.html', render({ title: 'Page not found', url: '/404.html', content: `<div class="lost">
<pre aria-hidden="true">
 ______________
|              |
|   4  0  4    |
|    (._.)     |
|              |
|/\\/\\/\\/\\/\\/\\/\\|
   ✂ - - - - - -
</pre>
<h1>This page got torn out.</h1>
<p>Maybe the wind took it 🍃, or maybe it was never written. 📝</p>
<p><a href="/">← Back to the contents</a> · <a href="/tags/">Browse by tag 🔖</a></p>
</div>` }));
  fs.copyFileSync('style.css', 'dist/style.css');
  if (fs.existsSync('media')) fs.cpSync('media', 'dist/media', { recursive: true });

  // 검색엔진용: sitemap.xml, robots.txt, RSS
  const urls = [['/'], ['/tags/'], ['/about/'], ...posts.map(p => [p.url, p.date])];
  save('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `<url><loc>${esc(site.url + encodeURI(u))}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  save('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
  save('feed.xml', `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">\n<title>${esc(site.title)}</title>\n<link href="${site.url}/"/>\n<id>${site.url}/</id>\n<author><name>${esc(site.author)}</name></author>\n<updated>${(posts[0]?.date || today())}T00:00:00+09:00</updated>\n${posts.slice(0, 20).map(p =>
    `<entry><title>${esc(p.title)}</title><link href="${site.url + encodeURI(p.url)}"/><id>${site.url + encodeURI(p.url)}</id><updated>${p.date}T00:00:00+09:00</updated><summary>${esc(p.description)}</summary><content type="html">${esc(p.html)}</content></entry>`).join('\n')}\n</feed>\n`);

  const missing = posts.filter(p => !p.description).length;
  console.log(`글 ${posts.length}편 → dist/` + (missing ? `  (description 없는 글 ${missing}편)` : '') + (site.description ? '' : '  (site.json 의 description 이 비어 있음)'));
}

// ── 4. 명령 ─────────────────────────────────────────
module.exports = { readPost, markdown, build, slug, today }; // editor.js 가 가져다 씀
const [command, ...args] = require.main === module ? process.argv.slice(2) : ['library'];

if (command === 'library') {
  // 다른 파일에서 require 한 경우: 아무것도 실행하지 않음
} else if (command === 'new') {
  const title = args.join(' ');
  if (!title) { console.log('사용법: node build.js new 글 제목'); process.exit(1); }
  const file = `posts/${today()}-${slug(title)}.md`;
  if (fs.existsSync(file)) { console.log(`이미 있습니다: ${file}`); process.exit(1); }
  fs.writeFileSync(file, `---\ntitle: ${title}\ndescription: \ntags: []\n---\n\n`);
  console.log(file);
} else if (command === 'serve') {
  build();
  for (const dir of ['posts', 'pages', 'media', 'style.css', 'template.html'])
    if (fs.existsSync(dir)) fs.watch(dir, { recursive: true }, () => { try { build(); } catch (e) { console.error(e.message); } });
  require('http').createServer((req, res) => {
    let file = '';
    try { file = path.join('dist', path.normalize(decodeURIComponent(req.url.split('?')[0]))); } catch {}
    if (file.endsWith(path.sep) || !path.extname(file)) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { file = 'dist/404.html'; data = fs.existsSync(file) ? fs.readFileSync(file) : '404'; } // GitHub Pages 처럼 404.html
      res.writeHead(err ? 404 : 200, { 'content-type': file.endsWith('.css') ? 'text/css' : file.endsWith('.html') ? 'text/html; charset=utf-8' : '' });
      res.end(data);
    });
  }).listen(4000, '127.0.0.1', () => console.log('http://localhost:4000'));
} else {
  build();
}
