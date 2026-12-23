/* Sourcing Africa — PWA App Logic */

// ── Utility ───────────────────────────────────────────────────────────────────

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function timeAgo(isoString) {
  if (!isoString) return '';
  const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diff < 60)    return 'just now';
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function fmtDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function dateGroup(isoStr) {
  const art  = new Date(isoStr);
  const now  = new Date();
  const artDay = new Date(art.getFullYear(), art.getMonth(), art.getDate());
  const today  = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff   = Math.round((today - artDay) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff <= 7)  return 'This week';
  if (diff <= 30) return 'This month';
  return 'Earlier';
}

// Source -> accent color. Keyed to the feeds actually in config.json.
const SOURCE_COLORS = {
  techcabal:   '#a78bfa',
  techpoint:   '#2dd4bf',
  nairametrics:'#60a5fa',
  restofworld: '#fb923c',
  africareport:'#f472b6',
  africanbusiness: '#facc15',
  techcrunch:  '#34d399',
};
function sourceColor(name = '') {
  const n = name.toLowerCase();
  if (n.includes('techcabal'))      return SOURCE_COLORS.techcabal;
  if (n.includes('techpoint'))      return SOURCE_COLORS.techpoint;
  if (n.includes('nairametrics'))   return SOURCE_COLORS.nairametrics;
  if (n.includes('rest of world'))  return SOURCE_COLORS.restofworld;
  if (n.includes('africa report'))  return SOURCE_COLORS.africareport;
  if (n.includes('african business')) return SOURCE_COLORS.africanbusiness;
  if (n.includes('techcrunch'))     return SOURCE_COLORS.techcrunch;
  return 'var(--accent)';
}

function skeletonCards(n = 6) {
  return Array(n).fill(0).map(() => `
    <div class="skeleton-card">
      <div class="skel-text">
        <div class="skel skel-source"></div>
        <div class="skel skel-title"></div>
        <div class="skel skel-title2"></div>
        <div class="skel skel-preview"></div>
      </div>
      <div class="skel skel-thumb"></div>
    </div>`).join('');
}

// ── ADE tags ──────────────────────────────────────────────────────────────────

const ADE_COLORS = {
  automation: { bg: '#0e7490', text: '#67e8f9', border: '#0891b2' },
  discovery:  { bg: '#166534', text: '#86efac', border: '#16a34a' },
  emergence:  { bg: '#92400e', text: '#fcd34d', border: '#d97706' },
};

function adeBadge(tag) {
  if (!tag) return '';
  const key = tag.toLowerCase();
  const c = ADE_COLORS[key] || { bg: '#1f2937', text: '#9ca3af', border: '#374151' };
  return `<span class="ade-badge" style="background:${c.bg}22;color:${c.text};border-color:${c.border}44">${escHtml(tag)}</span>`;
}

// ── Tags ──────────────────────────────────────────────────────────────────────

const TOPIC_COLORS = {
  fintech:        '#3b82f6',
  startups:       '#22c55e',
  energy:         '#f59e0b',
  logistics:      '#14b8a6',
  policy:         '#f87171',
  government:     '#f87171',
  ai:             '#a78bfa',
  infrastructure: '#94a3b8',
  telecom:        '#06b6d4',
  'e-commerce':   '#8b5cf6',
  agriculture:    '#84cc16',
  health:         '#10b981',
  media:          '#fb923c',
  other:          '#6b7280',
};

function topicColor(topic = '') {
  return TOPIC_COLORS[topic.toLowerCase()] || '#6b7280';
}

function tagBubbles(country, topic) {
  if (!country && !topic) return '';
  let html = '<div class="tag-row">';
  if (country) html += `<span class="tag-bubble tag-country">${escHtml(country)}</span>`;
  if (topic)   html += `<span class="tag-bubble tag-topic" style="background:${topicColor(topic)}22;color:${topicColor(topic)};border-color:${topicColor(topic)}44">${escHtml(topic)}</span>`;
  html += '</div>';
  return html;
}

function cardThumb(imageUrl, source, color) {
  // The initial always sits underneath, so a broken image just reveals it —
  // no inline onerror handler building JS out of feed-supplied strings.
  const initial = escHtml(source?.[0]?.toUpperCase() || '?');
  const img = imageUrl
    ? `<img src="${escHtml(imageUrl)}" alt="" loading="lazy" onerror="this.remove()">`
    : '';
  return `<div class="card-thumb" style="background:${color}"><span>${initial}</span>${img}</div>`;
}

// ── Status + freshness ────────────────────────────────────────────────────────

const freshnessLabel = document.getElementById('freshnessLabel');
const statusDot      = document.getElementById('statusDot');

async function checkStatus() {
  try {
    const r = await apiFetch('/api/status');
    if (r.ok) {
      const d = await r.json();
      // Populate landing-hero live stats (no-ops if hero isn't present)
      const heroCount   = document.getElementById('heroCount');
      const heroSources = document.getElementById('heroSources');
      if (heroCount)   heroCount.textContent   = (d.total_articles || 0).toLocaleString();
      if (heroSources) heroSources.textContent = (d.sources || []).length;
      statusDot.className = 'status-dot ok';
      statusDot.title = `${d.total_articles} articles · ${(d.sources || []).join(', ')}`;
      if (d.last_sync_at) {
        freshnessLabel.textContent = 'Synced ' + timeAgo(d.last_sync_at);
      }
    } else {
      statusDot.className = 'status-dot error';
    }
  } catch {
    statusDot.className = 'status-dot error';
    statusDot.title = 'Server unreachable';
  }
}

// ── Tab switching ─────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => {
      c.classList.remove('active');
      c.hidden = true;
    });
    btn.classList.add('active');
    const el = document.getElementById(`tab-${tab}`);
    el.classList.add('active');
    el.hidden = false;

    if (tab === 'feed') loadFeed();
    if (tab === 'top5') loadTop5();
    if (tab === 'brief') loadBriefing();
  });
});

// ── Briefing ────────────────────────────────────────────────────────────────────────────────

async function loadBriefing() {
  const content = document.getElementById('briefContent');
  if (!content) return;
  content.innerHTML = skeletonCards(5);
  try {
    const r = await apiFetch('/api/briefings/latest');
    if (r.status === 404) {
      content.innerHTML = `
        <div class="brief-empty">
          <span class="overline">First edition pending</span>
          <h2>Your first brief will appear at the next scheduled delivery.</h2>
          <p>Recent stories and newsletters are already being gathered in the background.</p>
        </div>`;
      return;
    }
    if (!r.ok) throw new Error('Could not load briefing');
    const brief = await r.json();
    document.getElementById('briefTitle').textContent = brief.title || 'Your Africa Brief';
    document.getElementById('briefLede').textContent = brief.lede || '';
    document.getElementById('briefGenerated').textContent =
      brief.generated_at ? `Generated ${timeAgo(brief.generated_at)}` : 'Latest edition';

    const stories = brief.stories || [];
    let html = stories.map((story, index) => `
      <article class="brief-story" data-id="${story.article_id || ''}">
        <div class="brief-rank">0${index + 1}</div>
        <div class="brief-story-body">
          <div class="brief-source">${escHtml(story.source || '')}<span>${fmtDate(story.date)}</span></div>
          <h2>${escHtml(story.headline || '')}</h2>
          <p>${escHtml(story.what_happened || '')}</p>
          <div class="brief-why"><span>Why it matters</span>${escHtml(story.why_it_matters || '')}</div>
          ${story.watch ? `<div class="brief-watch"><span>Watch</span>${escHtml(story.watch)}</div>` : ''}
        </div>
      </article>`).join('');

    if ((brief.patterns || []).length) {
      html += `<section class="brief-summary-card"><span class="overline">Patterns</span><ul>${brief.patterns.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul></section>`;
    }
    if ((brief.watch_next || []).length) {
      html += `<section class="brief-summary-card"><span class="overline">Watch next</span><ul>${brief.watch_next.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul></section>`;
    }
    content.innerHTML = html || '<div class="empty">This briefing has no stories yet.</div>';
    content.querySelectorAll('.brief-story[data-id]').forEach(card => {
      if (!card.dataset.id) return;
      card.addEventListener('click', () => openArticle(card.dataset.id));
    });
  } catch {
    content.innerHTML = '<div class="empty">Could not load the latest briefing.</div>';
  }
}

// ── Installed-PWA push notifications ─────────────────────────────────────────────────────────

let appConfig = null;

function base64UrlToUint8Array(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(ch => ch.charCodeAt(0)));
}

function isInstalledPwa() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

async function refreshPushState() {
  const button = document.getElementById('pushButton');
  const status = document.getElementById('pushStatusText');
  if (!button || !status) return;
  try {
    appConfig = appConfig || await (await fetch('/api/config')).json();
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!supported) {
      status.textContent = isInstalledPwa()
        ? 'Notifications are not supported by this browser.'
        : 'On iPhone, add Sourcing Africa to your Home Screen first.';
      button.disabled = true;
      return;
    }
    if (!appConfig.vapid_public_key) {
      status.textContent = 'Notifications are waiting for server setup.';
      button.disabled = true;
      return;
    }
    const state = await (await apiFetch('/api/push/status')).json();
    if (state.subscribed && Notification.permission === 'granted') {
      status.textContent = 'Briefings will arrive as iPhone notifications.';
      button.textContent = 'Notifications on';
      button.classList.add('enabled');
      button.disabled = true;
      return;
    }
    status.textContent = isInstalledPwa()
      ? 'Enable alerts for each new briefing.'
      : 'Add to Home Screen on iPhone, open the app, then tap enable.';
    button.disabled = false;
  } catch {
    status.textContent = 'Could not check notification status.';
  }
}

async function enablePush() {
  const button = document.getElementById('pushButton');
  const status = document.getElementById('pushStatusText');
  button.disabled = true;
  status.textContent = 'Requesting permission…';
  try {
    appConfig = appConfig || await (await fetch('/api/config')).json();
    const registration = await registerServiceWorker();
    if (!registration || !('PushManager' in window)) throw new Error('Install the app to your Home Screen first.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notifications were not allowed.');
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToUint8Array(appConfig.vapid_public_key),
      });
    }
    const response = await apiFetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(subscription.toJSON()),
    });
    if (!response.ok) throw new Error('Could not save the notification subscription.');
    status.textContent = 'Briefings will arrive as iPhone notifications.';
    button.textContent = 'Notifications on';
    button.classList.add('enabled');
  } catch (error) {
    status.textContent = error.message || 'Could not enable notifications.';
    button.disabled = false;
  }
}

document.getElementById('pushButton')?.addEventListener('click', enablePush);
registerServiceWorker().catch(() => {});

// ── Dynamic suggestions ───────────────────────────────────────────────────────

const chipList      = document.getElementById('chipList');
const suggestionsBox = document.getElementById('suggestionsBox');

const FALLBACK_CHIPS = [
  'What happened in Nigerian fintech this week?',
  'Any new funding rounds in East Africa?',
  'What is happening in African energy infrastructure?',
  'What macro trends should I watch?',
];

function renderChips(suggestions) {
  chipList.innerHTML = '';
  suggestions.forEach(text => {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = text;
    btn.addEventListener('click', () => {
      questionInput.value = text;
      questionInput.dispatchEvent(new Event('input'));
      sendQuestion();
    });
    chipList.appendChild(btn);
  });
}

async function loadSuggestions() {
  try {
    const r = await apiFetch('/api/suggestions');
    if (r.ok) {
      const d = await r.json();
      if (d.suggestions && d.suggestions.length > 0) {
        renderChips(d.suggestions);
        return;
      }
    }
  } catch {}
  // Fallback to static chips
  renderChips(FALLBACK_CHIPS);
}

// ── Chat state ────────────────────────────────────────────────────────────────

// Full conversation history: [{role, content}, ...]
let conversationMessages = [];

// ── Q&A / Chat ────────────────────────────────────────────────────────────────

const chatMessages = document.getElementById('chatMessages');
const questionInput = document.getElementById('questionInput');
const sendBtn       = document.getElementById('sendBtn');

// Auto-resize textarea
questionInput.addEventListener('input', () => {
  questionInput.style.height = 'auto';
  questionInput.style.height = Math.min(questionInput.scrollHeight, 120) + 'px';
});

// Send on Enter (not Shift+Enter)
questionInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendQuestion();
  }
});

sendBtn.addEventListener('click', sendQuestion);

function appendUserBubble(text) {
  const div = document.createElement('div');
  div.className = 'chat-msg user';
  div.innerHTML = `<div class="bubble">${escHtml(text)}</div>`;
  chatMessages.appendChild(div);
  div.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return div;
}

function appendAssistantBubble() {
  const div = document.createElement('div');
  div.className = 'chat-msg assistant';
  div.innerHTML = `<div class="bubble loading">Thinking…</div><div class="msg-meta"></div>`;
  chatMessages.appendChild(div);
  div.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return div;
}

async function sendQuestion() {
  const q = questionInput.value.trim();
  if (!q) return;

  // Hide suggestions once chat starts
  suggestionsBox.hidden = true;

  // Add user message to history and render
  conversationMessages.push({ role: 'user', content: q });
  appendUserBubble(q);

  // Clear input
  questionInput.value = '';
  questionInput.style.height = 'auto';
  sendBtn.disabled = true;

  // Add assistant bubble (loading)
  const assistantDiv = appendAssistantBubble();
  const bubble  = assistantDiv.querySelector('.bubble');
  const metaDiv = assistantDiv.querySelector('.msg-meta');

  try {
    const r = await apiFetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: q,
        days: 30,
        messages: conversationMessages,
      }),
    });

    if (!r.ok) {
      const err = await r.json().catch(() => ({ detail: r.statusText }));
      throw new Error(err.detail || 'Server error');
    }

    const data = await r.json();
    bubble.className = 'bubble';
    bubble.textContent = data.answer;

    const webNote = data.web_results > 0 ? ` · ${data.web_results} web` : '';
    metaDiv.textContent = `${data.article_count} articles · ${data.days_covered}d${webNote}`;

    // Save assistant reply to history
    conversationMessages.push({ role: 'assistant', content: data.answer });

  } catch (err) {
    bubble.className = 'bubble';
    bubble.textContent = `Error: ${err.message}`;
    // Remove failed user message from history
    conversationMessages.pop();
  } finally {
    sendBtn.disabled = false;
    assistantDiv.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }
}

// ── Unread state ──────────────────────────────────────────────────────────────

const READ_KEY = 'sa_read_ids';

function getReadIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]'));
  } catch { return new Set(); }
}

function markRead(id) {
  const ids = getReadIds();
  ids.add(String(id));
  localStorage.setItem(READ_KEY, JSON.stringify([...ids]));
}

// Multi-outlet coverage hint ("Also covered by …") for deduped cards.
function coverageNote(a) {
  // Only surface genuine cross-source corroboration (not same-outlet reposts).
  const others = a.also_covered_by || [];
  if (!others.length) return '';
  const shown = others.slice(0, 2).map(escHtml).join(', ');
  const extra = others.length > 2 ? ` +${others.length - 2}` : '';
  return `<div class="coverage-note">Also covered by ${shown}${extra}</div>`;
}

// ── Top 5 ─────────────────────────────────────────────────────────────────────

async function loadTop5() {
  const list = document.getElementById('top5List');
  list.innerHTML = skeletonCards(5);

  try {
    const r = await apiFetch('/api/top5');
    if (!r.ok) throw new Error('Failed');
    const { stories } = await r.json();

    if (!stories || !stories.length) {
      list.innerHTML = '<div class="empty">Not enough articles yet — check back after the next sync.</div>';
      return;
    }

    list.innerHTML = stories.map((s, i) => `
      <div class="top5-card" data-id="${s.id}">
        <div class="top5-rank">${i + 1}</div>
        <div class="top5-body">
          <div class="top5-meta">
            <span class="top5-source" style="color:${sourceColor(s.source)}">${escHtml(s.source)}</span>
            <span class="top5-date">${fmtDate(s.date)}</span>
          </div>
          <div class="top5-title">${escHtml(s.subject)}</div>
          <div class="top5-reason">${adeBadge(s.ade_tag)}<span style="font-style:italic">${escHtml(s.reason)}</span></div>
          ${tagBubbles(s.country, s.topic)}
          ${coverageNote(s)}
        </div>
        ${cardThumb(s.image_url, s.source, sourceColor(s.source))}
      </div>`).join('');

    list.querySelectorAll('.top5-card').forEach(card => {
      card.addEventListener('click', () => {
        markRead(card.dataset.id);
        openArticle(card.dataset.id);
      });
    });
  } catch {
    list.innerHTML = '<div class="empty">Could not load top stories.</div>';
  }
}

// ── Feed ──────────────────────────────────────────────────────────────────────

let currentSource = '';

async function loadFeed(source = '') {
  const feed = document.getElementById('feed');
  feed.innerHTML = skeletonCards(6);

  try {
    const url = `/api/articles?limit=30${source ? `&source=${encodeURIComponent(source)}` : ''}`;
    const r = await apiFetch(url);
    const data = await r.json();
    renderFeed(data.articles);

    // Build source filters once
    if (!currentSource && document.querySelectorAll('.filter-chip').length === 1) {
      buildFilters();
    }
  } catch {
    feed.innerHTML = '<div class="empty">Could not load articles.</div>';
  }
}

function renderFeed(articles) {
  const feed = document.getElementById('feed');
  if (!articles.length) {
    feed.innerHTML = '<div class="empty">No articles yet. The ingestor is warming up.</div>';
    return;
  }

  const readIds = getReadIds();
  let html = '';
  let lastGroup = null;

  articles.forEach(a => {
    const group = dateGroup(a.date);
    if (group !== lastGroup) {
      html += `<div class="date-header">${group}</div>`;
      lastGroup = group;
    }
    const unread = !readIds.has(String(a.id));
    const color  = sourceColor(a.source);
    html += `
      <div class="article-card" data-id="${a.id}">
        ${unread ? '<span class="unread-dot" aria-label="Unread"></span>' : ''}
        <div class="card-row">
          <div class="card-text">
            <div class="article-source" style="color:${color}">
              ${escHtml(a.source)}<span class="article-date">${fmtDate(a.date)}</span>
            </div>
            <div class="article-title">${escHtml(a.subject)}</div>
            <div class="article-preview">${escHtml(a.preview)}</div>
            ${tagBubbles(a.country, a.topic)}
            ${coverageNote(a)}
          </div>
          ${cardThumb(a.image_url, a.source, color)}
        </div>
      </div>`;
  });

  feed.innerHTML = html;

  feed.querySelectorAll('.article-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.id;
      markRead(id);
      const dot = card.querySelector('.unread-dot');
      if (dot) dot.remove();
      openArticle(id);
    });
  });
}

async function buildFilters() {
  try {
    const r = await apiFetch('/api/sources');
    const { sources } = await r.json();
    const bar = document.querySelector('.filter-bar');

    // Wire up the existing "All" button
    const allBtn = bar.querySelector('[data-source=""]');
    if (allBtn) allBtn.addEventListener('click', () => setFilter('', allBtn));

    sources.forEach(s => {
      const btn = document.createElement('button');
      btn.className = 'filter-chip';
      btn.dataset.source = s;

      const dot = document.createElement('span');
      dot.style.cssText = `display:inline-block;width:6px;height:6px;border-radius:50%;background:${sourceColor(s)};margin-right:5px;vertical-align:middle`;
      btn.appendChild(dot);
      btn.appendChild(document.createTextNode(s));

      btn.addEventListener('click', () => setFilter(s, btn));
      bar.appendChild(btn);
    });
  } catch {}
}

function setFilter(source, btn) {
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  currentSource = source;
  loadFeed(source);
}

// ── Article modal ─────────────────────────────────────────────────────────────

const modalOverlay = document.getElementById('modalOverlay');
const modalClose   = document.getElementById('modalClose');

async function openArticle(id) {
  modalOverlay.hidden = false;
  document.getElementById('modalTitle').textContent    = 'Loading…';
  document.getElementById('modalSource').textContent   = '';
  document.getElementById('modalDate').textContent     = '';
  document.getElementById('modalLink').hidden          = true;
  document.getElementById('summaryLoading').hidden     = false;
  document.getElementById('summaryLoading').textContent = 'Summarising…';
  document.getElementById('summaryContent').hidden     = true;

  try {
    const [metaRes, summaryRes] = await Promise.all([
      apiFetch(`/api/articles/${id}`),
      apiFetch(`/api/articles/${id}/summary`),
    ]);
    const a = await metaRes.json();

    const srcEl = document.getElementById('modalSource');
    srcEl.textContent = a.source;
    srcEl.style.color = sourceColor(a.source);
    document.getElementById('modalDate').textContent  = fmtDate(a.date);
    document.getElementById('modalTitle').textContent = a.subject;

    const hero = document.getElementById('modalHero');
    if (a.image_url) {
      hero.style.backgroundImage = `url("${String(a.image_url).replace(/["'\\)]/g, '')}")`;
      hero.hidden = false;
    } else {
      hero.hidden = true;
    }

    document.getElementById('modalTags').innerHTML = tagBubbles(a.country, a.topic);

    // Link to the original. Every story here belongs to the outlet that
    // reported it — the reader needs a way through, and the outlet needs the
    // traffic for republishing their feed to be fair.
    const linkEl = document.getElementById('modalLink');
    if (a.url) {
      linkEl.href = a.url;
      linkEl.textContent = `Read the full story at ${a.source} ↗`;
      linkEl.hidden = false;
    } else {
      linkEl.hidden = true;
    }

    if (summaryRes.status === 422) {
      // Headline-only item (GDELT link-out): there is no body to summarise, and
      // inventing one would be worse than saying so.
      document.getElementById('summaryLoading').hidden = false;
      document.getElementById('summaryLoading').textContent =
        a.url ? 'Headline only — read the full story at the source.'
              : 'Headline only — no full text available.';
      document.getElementById('summaryContent').hidden = true;
      return;
    }
    if (!summaryRes.ok) throw new Error('Summary failed');
    const s = await summaryRes.json();

    // Support new format (summary + takeaways) and old format (headline + highlights)
    document.getElementById('summaryParagraph').textContent = s.summary || s.headline || '';
    document.getElementById('summarySoWhat').textContent    = s.so_what || '';
    const ul = document.getElementById('summaryTakeaways');
    const items = s.takeaways || s.highlights || [];
    ul.innerHTML = items.map(h => `<li>${escHtml(h)}</li>`).join('');

    document.getElementById('summaryLoading').hidden  = true;
    document.getElementById('summaryContent').hidden  = false;
  } catch {
    document.getElementById('summaryLoading').hidden = false;
    document.getElementById('summaryLoading').textContent = 'Could not load summary. Try again.';
  }
}

modalClose.addEventListener('click', () => { modalOverlay.hidden = true; });
modalOverlay.addEventListener('click', e => {
  if (e.target === modalOverlay) modalOverlay.hidden = true;
});

// ── Init ──────────────────────────────────────────────────────────────────────

// Exposed so auth.js can re-run these the moment a sign-in completes, instead
// of reloading the whole document to pick up the new session.
function initAppData() {
  checkStatus();
  loadSuggestions();
  loadBriefing();
  refreshPushState();
}
window.initAppData = initAppData;

initAppData();
