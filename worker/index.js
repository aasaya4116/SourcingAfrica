const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

const ASK_SYSTEM = `You are the concise analyst behind Sourcing Africa.
Answer from the supplied African business and technology archive. Cite key claims
as (Source, date). If the archive does not support an answer, say so plainly.
Write for a busy reader on a phone.`;

const SUMMARY_SYSTEM = `Summarize the supplied African business or technology article.
Return only valid JSON with this shape:
{"summary":"4-6 factual sentences","takeaways":["3-4 short takeaways"],"so_what":"one analytical sentence"}`;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, 'cache-control': 'no-store', ...headers },
  });
}

function error(status, detail) {
  return json({ detail }, status);
}

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function safeParse(value, fallback = null) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function dbHeaders(env, extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    ...extra,
  };
}

async function db(env, table, query = '', options = {}) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Supabase service credentials are not configured');
  }
  const suffix = query ? `?${query}` : '';
  return fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${table}${suffix}`, {
    ...options,
    headers: dbHeaders(env, options.headers || {}),
  });
}

async function rows(response) {
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Supabase ${response.status}: ${body.slice(0, 300)}`);
  }
  if (response.status === 204) return [];
  return response.json();
}

function bearer(request) {
  const header = request.headers.get('authorization') || '';
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
}

async function requireUser(request, env) {
  if (env.AUTH_DISABLED === '1') return { id: 'local-dev', email: 'dev@localhost' };
  const token = bearer(request);
  if (!token) throw new Response(JSON.stringify({ detail: 'Sign in to use Sourcing Africa.' }), { status: 401, headers: JSON_HEADERS });

  const response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Response(JSON.stringify({ detail: 'Session expired — sign in again.' }), { status: 401, headers: JSON_HEADERS });
  const user = await response.json();
  const email = String(user.email || '').toLowerCase();
  const allowed = String(env.ALLOWED_EMAILS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(email)) {
    throw new Response(JSON.stringify({ detail: 'This account is not on the tester list.' }), { status: 403, headers: JSON_HEADERS });
  }
  return { id: user.id, email };
}

function article(row) {
  const tags = safeParse(row.tags_json, {}) || {};
  const body = String(row.body || '').trim();
  return {
    id: row.id,
    source: row.source,
    subject: row.subject,
    date: String(row.date || '').slice(0, 10),
    body,
    preview: body.slice(0, 200) + (body.length > 200 ? '…' : ''),
    image_url: row.image_url,
    url: row.url || (String(row.message_id || '').startsWith('http') ? row.message_id : null),
    country: tags.country || null,
    topic: tags.topic || null,
    summary_json: row.summary_json,
    coverage_count: 1,
    also_covered_by: [],
  };
}

function briefing(row) {
  const payload = safeParse(row.payload_json, {}) || {};
  return {
    id: row.id,
    title: row.title,
    generated_at: row.generated_at,
    ...payload,
    article_ids: safeParse(row.article_ids_json, []),
  };
}

async function anthropic(env, body) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not configured');
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: env.CLAUDE_MODEL || 'claude-opus-5', ...body }),
  });
  if (!response.ok) throw new Error(`Anthropic ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

function messageText(message) {
  return (message.content || []).filter(block => block.type === 'text').map(block => block.text.trim()).filter(Boolean).join('\n\n');
}

function stripFence(value) {
  const text = String(value || '').trim();
  if (!text.startsWith('```')) return text;
  return text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

async function config(env) {
  return json({
    supabase_url: env.SUPABASE_URL || '',
    supabase_anon_key: env.SUPABASE_ANON_KEY || '',
    auth_disabled: env.AUTH_DISABLED === '1',
    vapid_public_key: env.VAPID_PUBLIC_KEY || '',
    brief_schedule: { days: 'mon,wed,fri', hour: 7, minute: 30, timezone: 'America/New_York' },
  });
}

async function latestBriefing(env) {
  const data = await rows(await db(env, 'briefings', 'select=*&order=generated_at.desc&limit=1'));
  return data.length ? json(briefing(data[0])) : error(404, 'No briefing has been generated yet');
}

async function listBriefings(env, url) {
  const limit = clampInt(url.searchParams.get('limit'), 10, 1, 30);
  const data = await rows(await db(env, 'briefings', `select=*&order=generated_at.desc&limit=${limit}`));
  return json({ briefings: data.map(briefing) });
}

async function listArticles(env, url) {
  const limit = clampInt(url.searchParams.get('limit'), 20, 1, 100);
  const source = url.searchParams.get('source');
  const filters = ['select=*', 'or=(is_digest.is.null,is_digest.eq.0)', 'order=date.desc', `limit=${limit}`];
  if (source) filters.push(`source=eq.${encodeURIComponent(source)}`);
  const data = await rows(await db(env, 'articles', filters.join('&')));
  return json({ articles: data.map(article), total: data.length });
}

async function getArticle(env, id) {
  const data = await rows(await db(env, 'articles', `select=*&id=eq.${id}&limit=1`));
  return data.length ? json(article(data[0])) : error(404, 'Article not found');
}

async function summarize(env, id) {
  const data = await rows(await db(env, 'articles', `select=*&id=eq.${id}&limit=1`));
  if (!data.length) return error(404, 'Article not found');
  const row = data[0];
  const cached = safeParse(row.summary_json);
  if (cached) return json(cached);
  if (String(row.body || '').trim().length < 400) return error(422, 'headline_only');

  const message = await anthropic(env, {
    max_tokens: 1400,
    system: SUMMARY_SYSTEM,
    messages: [{ role: 'user', content: `Source: ${row.source}\nDate: ${row.date}\nSubject: ${row.subject}\n\n${String(row.body).slice(0, 5000)}` }],
  });
  const parsed = safeParse(stripFence(messageText(message)));
  if (!parsed) return error(502, 'The model returned an invalid summary');
  await rows(await db(env, 'articles', `id=eq.${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify({ summary_json: JSON.stringify(parsed) }),
  }));
  return json(parsed);
}

async function sources(env) {
  const data = await rows(await db(env, 'articles', 'select=source&order=source.asc'));
  return json({ sources: [...new Set(data.map(row => row.source).filter(Boolean))] });
}

async function top5(env) {
  const data = await rows(await db(env, 'articles', 'select=*&or=(is_digest.is.null,is_digest.eq.0)&order=date.desc&limit=20'));
  const counts = new Map();
  const chosen = [];
  for (const row of data) {
    const count = counts.get(row.source) || 0;
    if (count >= 2) continue;
    const item = article(row);
    chosen.push({ ...item, reason: 'Recent signal', ade_tag: '', ade_score: 0 });
    counts.set(row.source, count + 1);
    if (chosen.length === 5) break;
  }
  return json({ stories: chosen });
}

async function ask(request, env) {
  const payload = await request.json();
  const question = String(payload.question || '').trim().slice(0, 2000);
  if (!question) return error(400, 'Question cannot be empty');
  const days = clampInt(payload.days, 30, 1, 365);
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  let data = await rows(await db(env, 'articles', `select=id,source,subject,date,body&date=gte.${encodeURIComponent(cutoff)}&or=(is_digest.is.null,is_digest.eq.0)&order=date.desc&limit=45`));
  if (!data.length) data = await rows(await db(env, 'articles', 'select=id,source,subject,date,body&order=date.desc&limit=30'));
  if (!data.length) return json({ answer: 'No articles are available yet.', article_count: 0, days_covered: days, web_results: 0 });

  const archive = data.map(row => `SOURCE: ${row.source}\nDATE: ${String(row.date).slice(0, 10)}\nSUBJECT: ${row.subject}\nCONTENT: ${String(row.body || '').slice(0, 900)}`).join('\n---\n');
  const history = Array.isArray(payload.messages) ? payload.messages.slice(-12) : [];
  const messages = history.length ? history.map((item, index) => ({
    role: item.role === 'assistant' ? 'assistant' : 'user',
    content: `${index === 0 && item.role !== 'assistant' ? `ARCHIVE\n${archive}\n\n` : ''}${String(item.content || '').slice(0, 4000)}`,
  })) : [{ role: 'user', content: `ARCHIVE\n${archive}\n\nQUESTION: ${question}` }];

  const message = await anthropic(env, { max_tokens: 1800, system: ASK_SYSTEM, messages });
  return json({ answer: messageText(message), article_count: data.length, days_covered: days, web_results: 0 });
}

async function pushStatus(env, user) {
  const data = await rows(await db(env, 'push_subscriptions', `select=id&user_id=eq.${encodeURIComponent(user.id)}&active=is.true&limit=1`));
  return json({ configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY), subscribed: data.length > 0 });
}

async function subscribePush(request, env, user) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return error(503, 'Push notifications are not configured');
  const subscription = await request.json();
  if (!String(subscription.endpoint || '').startsWith('https://')) return error(400, 'Push endpoint must use HTTPS');
  const record = {
    user_id: user.id,
    endpoint: subscription.endpoint,
    subscription_json: JSON.stringify(subscription),
    active: true,
    updated_at: new Date().toISOString(),
  };
  await rows(await db(env, 'push_subscriptions', 'on_conflict=endpoint', {
    method: 'POST',
    headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(record),
  }));
  return json({ subscribed: true });
}

async function unsubscribePush(request, env, user) {
  const payload = await request.json();
  await rows(await db(env, 'push_subscriptions', `endpoint=eq.${encodeURIComponent(payload.endpoint || '')}&user_id=eq.${encodeURIComponent(user.id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify({ active: false, updated_at: new Date().toISOString() }),
  }));
  return json({ subscribed: false });
}

async function status(env) {
  const [articleResponse, metaData, briefData] = await Promise.all([
    db(env, 'articles', 'select=id&limit=1', { headers: { prefer: 'count=exact', range: '0-0' } }),
    db(env, 'meta', 'select=key,value&key=in.(last_sync_at,last_sync_status)'),
    db(env, 'briefings', 'select=generated_at&order=generated_at.desc&limit=1'),
  ]);
  const countHeader = articleResponse.headers.get('content-range') || '*/0';
  await rows(articleResponse);
  const meta = Object.fromEntries((await rows(metaData)).map(row => [row.key, row.value]));
  const latest = await rows(briefData);
  return json({
    status: 'ok',
    total_articles: Number(countHeader.split('/')[1]) || 0,
    sources: [],
    last_sync_at: meta.last_sync_at || null,
    last_sync_status: meta.last_sync_status || null,
    latest_briefing_at: latest[0]?.generated_at || null,
    push_configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
  });
}

async function api(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === '/api/config' && request.method === 'GET') return config(env);
  if (path === '/healthz' && request.method === 'GET') {
    const keys = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'ANTHROPIC_API_KEY'];
    return json({ ok: true, env_present: Object.fromEntries(keys.map(key => [key, Boolean(env[key])])), push_configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) });
  }

  const user = await requireUser(request, env);
  if (path === '/api/briefings/latest' && request.method === 'GET') return latestBriefing(env);
  if (path === '/api/briefings' && request.method === 'GET') return listBriefings(env, url);
  if (path === '/api/articles' && request.method === 'GET') return listArticles(env, url);
  if (path === '/api/sources' && request.method === 'GET') return sources(env);
  if (path === '/api/suggestions' && request.method === 'GET') return json({ suggestions: [
    'What changed in African fintech this week?',
    'Which funding rounds matter most?',
    'What policy shifts should I watch?',
    'What patterns cut across the latest stories?',
  ] });
  if (path === '/api/top5' && request.method === 'GET') return top5(env);
  if (path === '/api/status' && request.method === 'GET') return status(env);
  if (path === '/api/ask' && request.method === 'POST') return ask(request, env);
  if (path === '/api/push/status' && request.method === 'GET') return pushStatus(env, user);
  if (path === '/api/push/subscribe' && request.method === 'POST') return subscribePush(request, env, user);
  if (path === '/api/push/unsubscribe' && request.method === 'POST') return unsubscribePush(request, env, user);

  const summaryMatch = path.match(/^\/api\/articles\/(\d+)\/summary$/);
  if (summaryMatch && request.method === 'GET') return summarize(env, summaryMatch[1]);
  const articleMatch = path.match(/^\/api\/articles\/(\d+)$/);
  if (articleMatch && request.method === 'GET') return getArticle(env, articleMatch[1]);
  return error(404, 'Not found');
}

export default {
  async fetch(request, env) {
    try {
      const path = new URL(request.url).pathname;
      if (path.startsWith('/api/') || path === '/healthz') return await api(request, env);
      return env.ASSETS.fetch(request);
    } catch (cause) {
      if (cause instanceof Response) return cause;
      console.error(cause);
      return error(500, cause instanceof Error ? cause.message : 'Unexpected error');
    }
  },
};
