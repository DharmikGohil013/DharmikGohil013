#!/usr/bin/env node
/**
 * Generates self-hosted cyberpunk-themed SVG widgets for DharmikGohil013's GitHub profile README.
 * Uses GitHub public REST API + profile HTML so no external Vercel/Heroku widget host can go 503/402.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const USERNAME = process.env.GITHUB_USERNAME || 'DharmikGohil013';
const OUT_DIR = path.resolve(process.cwd(), 'assets');
const HIDDEN_LANGS = new Set(['html', 'css', 'cmake']);

const LANG_COLORS = {
  TypeScript: '#3178c6',
  'C#': '#178600',
  Java: '#b07219',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  Dart: '#00B4AB',
  'C++': '#f34b7d',
  C: '#555555',
  'ASP.NET': '#9400ff',
  PHP: '#4F5D95',
  Shell: '#89e051',
  ShaderLab: '#222c37',
  HLSL: '#aace60',
  PowerShell: '#012456',
};

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

async function fetchJson(url) {
  const headers = {
    'User-Agent': 'profile-widget-generator',
    Accept: 'application/vnd.github+json',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; profile-widget-generator)' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

async function fetchAllOwnedRepos(username) {
  const repos = [];
  for (let page = 1; page <= 5; page += 1) {
    const batch = await fetchJson(
      `https://api.github.com/users/${username}/repos?per_page=100&type=owner&page=${page}`
    );
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos;
}

function parseContributions(html) {
  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const yearlyTotal = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : 0;

  const dayMap = new Map();
  const dayRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*id="(contribution-day-component-[^"]+)"/g;
  let m;
  while ((m = dayRegex.exec(html)) !== null) {
    dayMap.set(m[2], { date: m[1], count: 0 });
  }

  const tipRegex = /for="(contribution-day-component-[^"]+)"[^>]*>([^<]+)<\/tool-tip>/g;
  while ((m = tipRegex.exec(html)) !== null) {
    const entry = dayMap.get(m[1]);
    if (!entry) continue;
    const text = m[2].trim();
    const numMatch = text.match(/^(\d+)\s+contribution/i);
    entry.count = numMatch ? Number(numMatch[1]) : 0;
  }

  const days = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { yearlyTotal, days };
}

function parseAchievements(html) {
  const badges = [];
  const seen = new Set();
  const cardRegex = /data-achievement-slug="([^"]+)"[\s\S]*?<img[^>]*alt="Achievement:\s*([^"]+)"([\s\S]*?)<\/summary>/g;
  let m;
  while ((m = cardRegex.exec(html)) !== null) {
    const slug = m[1];
    const name = m[2].trim();
    if (seen.has(slug)) continue;
    seen.add(slug);
    const tierMatch = m[3].match(/achievement-tier-label[^>]*>([^<]+)</);
    const tier = tierMatch ? tierMatch[1].trim() : '';
    badges.push({ slug, name, tier });
  }
  return badges;
}

function computeLanguageStats(repos) {
  const counts = new Map();
  for (const r of repos) {
    if (r.fork || !r.language) continue;
    if (HIDDEN_LANGS.has(r.language.toLowerCase())) continue;
    const weight = Math.max(1, Number(r.size || 1));
    counts.set(r.language, (counts.get(r.language) || 0) + weight);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7);
  const total = sorted.reduce((acc, [, v]) => acc + v, 0) || 1;
  return sorted.map(([name, val]) => ({
    name,
    pct: (val / total) * 100,
    color: LANG_COLORS[name] || '#8b949e',
  }));
}

function computeRank({ yearlyTotal, totalStars, mergedPrs, publicRepos }) {
  const score =
    Math.min(40, yearlyTotal / 35) +
    Math.min(25, totalStars / 5) +
    Math.min(20, mergedPrs * 1.5) +
    Math.min(15, publicRepos / 4);
  if (score >= 85) return { label: 'S', pct: 0.92 };
  if (score >= 70) return { label: 'A+', pct: 0.84 };
  if (score >= 55) return { label: 'A', pct: 0.74 };
  return { label: 'B+', pct: 0.62 };
}

function renderStatsSvg({ username, totalStars, yearlyTotal, publicRepos, mergedPrs, followers, rank }) {
  const r = 36;
  const circ = 2 * Math.PI * r;
  const dashOffset = (circ * (1 - rank.pct)).toFixed(1);

  const rows = [
    { icon: '★', label: 'Total Stars Earned', val: fmtNum(totalStars), color: '#f107a0' },
    { icon: '⚡', label: 'Contributions (1y)', val: fmtNum(yearlyTotal), color: '#00d4ff' },
    { icon: '⎇', label: 'Public Merged PRs', val: fmtNum(mergedPrs), color: '#7b2ff7' },
    { icon: '📦', label: 'Public Repositories', val: fmtNum(publicRepos), color: '#f107a0' },
    { icon: '👥', label: 'Followers', val: fmtNum(followers), color: '#00d4ff' },
  ];

  const rowsSvg = rows
    .map((row, idx) => {
      const y = 64 + idx * 26;
      return `
  <text x="24" y="${y}" fill="${row.color}" font-size="13" font-family="Segoe UI, Ubuntu, sans-serif">${esc(row.icon)}</text>
  <text x="46" y="${y}" fill="#c9d1d9" font-size="13" font-weight="600" font-family="Segoe UI, Ubuntu, sans-serif">${esc(row.label)}:</text>
  <text x="265" y="${y}" fill="#ffffff" font-size="13" font-weight="700" text-anchor="end" font-family="Segoe UI, Ubuntu, sans-serif">${esc(row.val)}</text>`;
    })
    .join('');

  return `<svg width="450" height="195" viewBox="0 0 450 195" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(username)} GitHub Stats">
  <defs>
    <linearGradient id="accentGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f107a0"/>
      <stop offset="50%" stop-color="#7b2ff7"/>
      <stop offset="100%" stop-color="#00d4ff"/>
    </linearGradient>
  </defs>
  <rect x="0.5" y="0.5" width="449" height="194" rx="10" fill="#0d1117" stroke="url(#accentGrad)" stroke-opacity="0.45"/>
  <text x="24" y="34" fill="#f107a0" font-size="17" font-weight="700" font-family="Segoe UI, Ubuntu, sans-serif">${esc(username)}'s GitHub Stats</text>
  ${rowsSvg}
  <g transform="translate(362, 102)">
    <circle cx="0" cy="0" r="${r}" stroke="#1f2937" stroke-width="6" fill="none"/>
    <circle cx="0" cy="0" r="${r}" stroke="url(#accentGrad)" stroke-width="6" stroke-linecap="round"
      stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset}" transform="rotate(-90)" fill="none"/>
    <text x="0" y="7" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800" font-family="Segoe UI, Ubuntu, sans-serif">${esc(rank.label)}</text>
    <text x="0" y="54" text-anchor="middle" fill="#8b949e" font-size="10" font-family="Segoe UI, Ubuntu, sans-serif">RANK</text>
  </g>
</svg>
`;
}

function renderTopLangsSvg(langs) {
  const barWidth = 402;
  let xCursor = 24;
  const barSegments = langs
    .map((l) => {
      const w = Math.max(2, (l.pct / 100) * barWidth);
      const rect = `<rect x="${xCursor.toFixed(1)}" y="52" width="${w.toFixed(1)}" height="10" fill="${l.color}"/>`;
      xCursor += w;
      return rect;
    })
    .join('\n    ');

  const legendItems = langs
    .map((l, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const lx = col === 0 ? 24 : 230;
      const ly = 92 + row * 24;
      return `
  <circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${l.color}"/>
  <text x="${lx + 16}" y="${ly}" fill="#c9d1d9" font-size="12" font-family="Segoe UI, Ubuntu, sans-serif">${esc(l.name)} <tspan fill="#8b949e">${l.pct.toFixed(1)}%</tspan></text>`;
    })
    .join('');

  return `<svg width="450" height="195" viewBox="0 0 450 195" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Most Used Languages">
  <defs>
    <linearGradient id="langBorder" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f107a0"/>
      <stop offset="100%" stop-color="#00d4ff"/>
    </linearGradient>
    <clipPath id="barClip">
      <rect x="24" y="52" width="${barWidth}" height="10" rx="5"/>
    </clipPath>
  </defs>
  <rect x="0.5" y="0.5" width="449" height="194" rx="10" fill="#0d1117" stroke="url(#langBorder)" stroke-opacity="0.45"/>
  <text x="24" y="34" fill="#f107a0" font-size="17" font-weight="700" font-family="Segoe UI, Ubuntu, sans-serif">Most Used Languages</text>
  <g clip-path="url(#barClip)">
    ${barSegments}
  </g>
  ${legendItems}
</svg>
`;
}

function renderTrophiesSvg({ badges, totalStars, yearlyTotal, publicRepos }) {
  const items = [
    ...badges.map((b) => ({
      title: b.name,
      sub: b.tier ? `TIER ${b.tier.toUpperCase()}` : 'UNLOCKED',
      accent: '#f107a0',
      icon: b.slug === 'pull-shark' ? '🦈' : b.slug === 'pair-extraordinaire' ? '🤝' : b.slug === 'quickdraw' ? '⚡' : '🚀',
    })),
    { title: 'Star Collector', sub: `${fmtNum(totalStars)} STARS`, accent: '#00d4ff', icon: '★' },
    { title: 'Active Builder', sub: `${fmtNum(publicRepos)} REPOS · ${fmtNum(yearlyTotal)}/YR`, accent: '#7b2ff7', icon: '🏆' },
  ].slice(0, 6);

  const cardW = 142;
  const gap = 10;
  const totalW = items.length * cardW + (items.length - 1) * gap + 24;

  const cardsSvg = items
    .map((item, idx) => {
      const x = 12 + idx * (cardW + gap);
      return `
  <g transform="translate(${x}, 14)">
    <rect x="0" y="0" width="${cardW}" height="92" rx="8" fill="#161b22" stroke="${item.accent}" stroke-opacity="0.55"/>
    <text x="${cardW / 2}" y="30" text-anchor="middle" font-size="20" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif" fill="#ffffff">${esc(item.icon)}</text>
    <text x="${cardW / 2}" y="54" text-anchor="middle" fill="#ffffff" font-size="11.5" font-weight="700" font-family="Segoe UI, Ubuntu, sans-serif">${esc(item.title)}</text>
    <text x="${cardW / 2}" y="74" text-anchor="middle" fill="${item.accent}" font-size="10" font-weight="700" font-family="Segoe UI, Ubuntu, sans-serif">${esc(item.sub)}</text>
  </g>`;
    })
    .join('');

  return `<svg width="${totalW}" height="120" viewBox="0 0 ${totalW} 120" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="GitHub Achievement Board">
  <rect x="0.5" y="0.5" width="${totalW - 1}" height="119" rx="10" fill="#0d1117" stroke="#30363d"/>
  ${cardsSvg}
</svg>
`;
}

function renderActivityGraphSvg(days) {
  const recent = days.slice(-30);
  const W = 860;
  const H = 240;
  const padL = 48;
  const padR = 24;
  const padT = 50;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxVal = Math.max(4, ...recent.map((d) => d.count));
  const stepX = recent.length > 1 ? plotW / (recent.length - 1) : plotW;

  const points = recent.map((d, idx) => {
    const x = padL + idx * stepX;
    const y = padT + plotH - (d.count / maxVal) * plotH;
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
    : '';

  const gridLines = [0, 0.5, 1]
    .map((ratio) => {
      const y = padT + plotH - ratio * plotH;
      const val = Math.round(ratio * maxVal);
      return `
  <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#21262d" stroke-dasharray="3 3"/>
  <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#8b949e" font-size="10" font-family="Segoe UI, Ubuntu, sans-serif">${val}</text>`;
    })
    .join('');

  const dots = points
    .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#00d4ff" stroke="#0d1117" stroke-width="1"/>`)
    .join('\n  ');

  const xLabels = points
    .filter((_, idx) => idx % 5 === 0 || idx === points.length - 1)
    .map(
      (p) =>
        `<text x="${p.x.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#8b949e" font-size="10" font-family="Segoe UI, Ubuntu, sans-serif">${esc(p.date.slice(5))}</text>`
    )
    .join('\n  ');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="30-Day Contribution Activity Graph">
  <defs>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7b2ff7" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#7b2ff7" stop-opacity="0.02"/>
    </linearGradient>
  </defs>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="#0d1117" stroke="#7b2ff7" stroke-opacity="0.45"/>
  <text x="${W / 2}" y="28" text-anchor="middle" fill="#f107a0" font-size="15" font-weight="700" font-family="Segoe UI, Ubuntu, sans-serif">⚡ CONTRIBUTION ACTIVITY (LAST 30 DAYS) ⚡</text>
  ${gridLines}
  <path d="${areaPath}" fill="url(#areaGrad)"/>
  <path d="${linePath}" stroke="#7b2ff7" stroke-width="2.5" stroke-linejoin="round" fill="none"/>
  ${dots}
  ${xLabels}
</svg>
`;
}

function aggregateMonthlyContributions(days) {
  const map = new Map();
  for (const d of days) {
    const month = d.date.slice(0, 7);
    map.set(month, (map.get(month) || 0) + d.count);
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([label, value]) => ({ label, value }));
}

function renderHistoryPanelSvg(title, points, themeName) {
  const THEMES = {
    light: {
      bg: '#ffffff',
      border: '#e5e7eb',
      text: '#111827',
      muted: '#6b7280',
      line: '#4f46e5',
      grid: '#e5e7eb',
    },
    dark: {
      bg: '#161b22',
      border: '#30363d',
      text: '#e6edf3',
      muted: '#8b949e',
      line: '#818cf8',
      grid: '#30363d',
    },
  };
  const theme = THEMES[themeName];
  const W = 1100;
  const H = 340;
  const pad = { top: 52, right: 28, bottom: 64, left: 56 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const rawMax = Math.max(4, ...points.map((p) => p.value));
  const step = rawMax <= 10 ? 2 : rawMax <= 25 ? 5 : rawMax <= 100 ? 20 : Math.ceil(rawMax / 5 / 10) * 10;
  const maxVal = Math.ceil(rawMax / step) * step;
  const lastIndex = Math.max(points.length - 1, 1);

  const xAt = (idx) => pad.left + (idx / lastIndex) * plotW;
  const yAt = (val) => pad.top + plotH - (val / maxVal) * plotH;

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xAt(idx).toFixed(1)},${yAt(p.value).toFixed(1)}`)
    .join(' ');

  const ticks = [0, 1, 2, 3, 4, 5].map((i) => Math.round((i * maxVal) / 5));
  const gridLines = ticks
    .slice(1)
    .map(
      (val) =>
        `<line x1="${pad.left}" y1="${yAt(val).toFixed(1)}" x2="${W - pad.right}" y2="${yAt(val).toFixed(1)}" stroke="${theme.grid}" stroke-dasharray="5 5" stroke-width="1"/>`
    )
    .join('');

  const yLabels = ticks
    .map(
      (val) =>
        `<text x="${pad.left - 10}" y="${(yAt(val) + 4).toFixed(1)}" fill="${theme.muted}" font-size="12" text-anchor="end" font-family="system-ui,-apple-system,sans-serif">${val}</text>`
    )
    .join('');

  const markers = points
    .map(
      (p, idx) =>
        `<circle cx="${xAt(idx).toFixed(1)}" cy="${yAt(p.value).toFixed(1)}" r="4.2" fill="${theme.bg}" stroke="${theme.line}" stroke-width="2.8"/>`
    )
    .join('');

  const labelCount = Math.min(8, points.length);
  const labelIndexes = Array.from({ length: labelCount }, (_, i) =>
    labelCount === 1 ? 0 : Math.round((i * lastIndex) / (labelCount - 1))
  );
  const xLabels = labelIndexes
    .map((idx, pos) => {
      const anchor = pos === 0 ? 'start' : pos === labelIndexes.length - 1 ? 'end' : 'middle';
      return `<text x="${xAt(idx).toFixed(1)}" y="${H - 18}" fill="${theme.muted}" font-size="12" text-anchor="${anchor}" font-family="system-ui,-apple-system,sans-serif">${esc(points[idx].label)}</text>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(title)}">
  <rect width="${W}" height="${H}" fill="${theme.bg}" stroke="${theme.border}" rx="10"/>
  <text x="20" y="30" fill="${theme.text}" font-size="18" font-weight="700" font-family="system-ui,-apple-system,sans-serif">${esc(title)}</text>
  ${gridLines}
  ${yLabels}
  <path d="${linePath}" fill="none" stroke="${theme.line}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  ${markers}
  ${xLabels}
</svg>
`;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const [user, repos, mergedPrSearch, contribHtml, achieveHtml] = await Promise.all([
    fetchJson(`https://api.github.com/users/${USERNAME}`),
    fetchAllOwnedRepos(USERNAME),
    fetchJson(`https://api.github.com/search/issues?q=author:${USERNAME}+type:pr+is:merged`),
    fetchText(`https://github.com/users/${USERNAME}/contributions`),
    fetchText(`https://github.com/${USERNAME}?tab=achievements`),
  ]);

  const totalStars = repos.reduce((sum, r) => sum + Number(r.stargazers_count || 0), 0);
  const { yearlyTotal, days } = parseContributions(contribHtml);
  const badges = parseAchievements(achieveHtml);
  const langs = computeLanguageStats(repos);
  const mergedPrs = Number(mergedPrSearch.total_count || 0);
  const publicRepos = Number(user.public_repos || repos.length);
  const followers = Number(user.followers || 0);
  const rank = computeRank({ yearlyTotal, totalStars, mergedPrs, publicRepos });

  const daily90 = days.slice(-90).map((d) => ({ label: d.date, value: d.count }));
  const monthly12 = aggregateMonthlyContributions(days);

  await Promise.all([
    fs.writeFile(
      path.join(OUT_DIR, 'stats-card.svg'),
      renderStatsSvg({ username: USERNAME, totalStars, yearlyTotal, publicRepos, mergedPrs, followers, rank }),
      'utf8'
    ),
    fs.writeFile(path.join(OUT_DIR, 'top-langs.svg'), renderTopLangsSvg(langs), 'utf8'),
    fs.writeFile(
      path.join(OUT_DIR, 'trophies.svg'),
      renderTrophiesSvg({ badges, totalStars, yearlyTotal, publicRepos }),
      'utf8'
    ),
    fs.writeFile(path.join(OUT_DIR, 'activity-graph.svg'), renderActivityGraphSvg(days), 'utf8'),
    fs.writeFile(
      path.join(OUT_DIR, 'daily-history-dark.svg'),
      renderHistoryPanelSvg('Daily Contributions (Last 90 Days)', daily90, 'dark'),
      'utf8'
    ),
    fs.writeFile(
      path.join(OUT_DIR, 'daily-history.svg'),
      renderHistoryPanelSvg('Daily Contributions (Last 90 Days)', daily90, 'light'),
      'utf8'
    ),
    fs.writeFile(
      path.join(OUT_DIR, 'monthly-history-dark.svg'),
      renderHistoryPanelSvg('Monthly Contributions (Last 12 Months)', monthly12, 'dark'),
      'utf8'
    ),
    fs.writeFile(
      path.join(OUT_DIR, 'monthly-history.svg'),
      renderHistoryPanelSvg('Monthly Contributions (Last 12 Months)', monthly12, 'light'),
      'utf8'
    ),
  ]);

  console.log(
    `Generated 8 SVGs in ${OUT_DIR}: stars=${totalStars}, contribs=${yearlyTotal}, repos=${publicRepos}, badges=${badges.length}, days=${days.length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
