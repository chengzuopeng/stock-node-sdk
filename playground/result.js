import { $, attr, button, compact, copy, el, icon, number, pretty, t, title } from './ui.js';
import { chart, chartOptions, label } from './charts.js';

function records(data) {
  if (data == null) return [];
  if (Array.isArray(data.gainers) && Array.isArray(data.losers))
    return [...data.gainers, ...data.losers];
  const rows = Array.isArray(data)
    ? data
    : (data.items ?? data.quotes ?? data.sample ?? ('item' in Object(data) ? [data.item] : [data]));
  return (Array.isArray(rows) ? rows : [rows])
    .filter((r) => r != null)
    .map((r) => (typeof r === 'object' ? r : { value: r }));
}
function plain(value) {
  if (value == null) return '—';
  if (typeof value === 'object') {
    if (value.code && value.market) return value.market + ':' + value.code;
    return JSON.stringify(value);
  }
  return String(value);
}
const priceKeys = new Set([
  'price',
  'open',
  'high',
  'low',
  'close',
  'change',
  'changePercent',
  'weightPct',
  'turnoverRate',
  'amplitude',
]);
const priceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 10,
});
const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 });
function displayCell(key, value) {
  if (Number.isFinite(value)) {
    if (priceKeys.has(key)) return priceFormat.format(value);
    if (
      ['volume', 'amount', 'revenue', 'netIncome', 'marketCap', 'quantity', 'marketValue'].includes(key)
    )
      return amountFormat.format(value);
  }
  return plain(value);
}
const empty = (root, message) => root.append(el('p', 'empty', message));
function table(root, rows) {
  if (!rows.length) return empty(root, t('没有可展示的记录', 'No rows'));
  const fields = new Set(rows.flatMap(Object.keys));
  // Keep quote values visible before the provider-specific metadata.
  const priority =
    fields.has('price') && fields.has('code')
      ? ['market', 'code', 'name', 'price', 'changePercent', 'currency', 'volume']
      : [];
  const keys = [...new Set([...priority.filter((key) => fields.has(key)), ...fields])];
  const grid = el('table'),
    frame = el('div', 'grid-frame'),
    head = grid.createTHead().insertRow(),
    body = grid.createTBody();
  const order = rows.slice(),
    nav = el('div', 'paging');
  const size = 25;
  let page = 0,
    sort = '',
    ascending = true;
  function render() {
    body.replaceChildren();
    const start = page * size;
    for (const row of order.slice(start, start + size)) {
      const tr = body.insertRow();
      for (const key of keys) {
        const cell = tr.insertCell(),
          v = row[key];
        cell.textContent = displayCell(key, v);
        cell.title = plain(v);
        if (typeof v === 'number') cell.className = 'numeric';
        if (['change', 'changePercent'].includes(key) && v)
          cell.classList.add(v > 0 ? 'positive' : 'negative');
      }
    }
    nav.replaceChildren();
    if (rows.length > size) {
      const prev = button(t('上一页', 'Previous'), 'quiet', () => {
        page--;
        render();
      });
      const next = button(t('下一页', 'Next'), 'quiet', () => {
        page++;
        render();
      });
      prev.disabled = !page;
      next.disabled = start + size >= rows.length;
      nav.append(
        prev,
        el('span', '', `${start + 1}–${Math.min(start + size, rows.length)} / ${rows.length}`),
        next
      );
    }
    frame.scrollTop = 0;
  }
  for (const key of keys) {
    const th = el('th');
    if (rows.some((r) => typeof r[key] === 'number')) th.className = 'numeric';
    const b = button(label(key), '', () => {
      ascending = sort !== key || !ascending;
      sort = key;
      page = 0;
      for (const h of head.children) h.removeAttribute('aria-sort');
      th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
      order.sort((a, b) => {
        const x = a[key],
          y = b[key];
        if (x == null || y == null) return Number(x == null) - Number(y == null);
        return (
          (ascending ? 1 : -1) *
          (typeof x === 'number' && typeof y === 'number'
            ? x - y
            : plain(x).localeCompare(plain(y), undefined, { numeric: true }))
        );
      });
      render();
    });
    b.title = key;
    th.append(b);
    head.append(th);
  }
  frame.append(grid);
  root.append(frame, nav);
  render();
}
function bars(root, rows, key) {
  root.append(el('h3', '', label(key)));
  const max =
    key === 'percentilePct' ? 100 : rows.reduce((n, r) => Math.max(n, Math.abs(r[key] ?? 0)), 1);
  for (const row of rows.slice(0, 50)) {
    const r = el('div', 'rank'),
      descriptor = el('div', 'rank-name');
    descriptor.append(
      el('b', '', row.name || row.field || plain(row.security)),
      el('small', '', row.code || row.nativeSecurityId || '')
    );
    const value = row[key],
      change = key === 'changePercent';
    const line = el('div', 'meter');
    if (Number.isFinite(value)) {
      const svg = attr(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), {
        width: '100%',
        height: 7,
      });
      svg.append(
        attr(document.createElementNS(svg.namespaceURI, 'rect'), {
          width: (Math.abs(value) * 100) / max + '%',
          height: 7,
          rx: 3,
          fill: change && value > 0 ? 'var(--red)' : 'var(--accent)',
        })
      );
      line.append(svg);
    }
    const detail = el('div', 'rank-value');
    detail.append(
      el(
        'b',
        change ? (value > 0 ? 'positive' : 'negative') : '',
        value == null ? '—' : (change && value > 0 ? '+' : '') + number(value) + '%'
      )
    );
    if (row.price != null)
      detail.append(el('small', '', number(row.price) + ' ' + (row.currency || '')));
    else if (row.value != null) detail.append(el('small', '', compact(row.value)));
    else if (row.quantity != null)
      detail.append(el('small', '', compact(row.quantity) + ' ' + (row.quantityUnit || '')));
    r.append(descriptor, line, detail);
    root.append(r);
  }
  if (rows.length > 50)
    empty(
      root,
      t('图表显示前 50 条，其余可在表格查看。', 'Showing the first 50 rows. Open Table for more.')
    );
}
function timeline(root, rows) {
  for (const r of rows.slice(0, 50)) {
    const node = el('article', 'event');
    const date = r.date ?? r.publishedAt ?? r.publishedDate ?? r.effectiveDate ?? r.time ?? '';
    const types = {
      regular: t('正常交易', 'Regular'),
      half_day: t('半日市', 'Half day'),
      closed: t('休市', 'Closed'),
      earnings: t('业绩披露', 'Earnings'),
      dividend: t('分红', 'Dividend'),
    };
    const headline = r.title ?? r.filingId ?? r.indexId ?? types[r.kind] ?? r.kind;
    const periods = r.periods?.map?.((p) => p.open + ' – ' + p.close).join(' / ');
    const detail = [
      r.publisher,
      r.security && plain(r.security),
      r.status,
      r.market,
      periods,
      r.tz,
      r.periodEnd,
      r.holderId,
      r.added?.length && '＋ ' + plain(r.added),
      r.removed?.length && '− ' + plain(r.removed),
      r.summary,
    ].filter(Boolean);
    node.append(el('time', '', date), el('strong', '', headline), el('p', '', detail.join(' · ')));
    root.append(node);
  }
  if (rows.length > 50) empty(root, t('更多记录请查看表格', 'Open Table for remaining records'));
}
function details(root, item) {
  const dl = el('dl', 'facts');
  for (const [key, v] of Object.entries(item)) {
    if (['evidenceIds', 'fieldEvidence', 'conflicts'].includes(key)) continue;
    const val = key === 'industry' && Array.isArray(v) ? v.map((r) => r.name).join(' / ') : plain(v);
    dl.append(el('dt', '', label(key)), el('dd', '', val));
  }
  root.append(dl);
}
function diagnostics(meta, data, elapsed) {
  const root = $('diagnostics'),
    grid = el('div', 'stats-grid');
  const yes = (v) => (v == null ? '—' : v ? t('是', 'Yes') : t('否', 'No'));
  for (const [name, value] of [
    [t('返回', 'Returned'), meta.returned],
    [t('缺失', 'Missing'), meta.missingCount],
    [t('备用源', 'Fallback'), yes(meta.degraded)],
    [t('缓存命中', 'Cached'), yes(meta.cacheHit)],
  ]) {
    const card = el('div', '', name);
    card.append(el('b', '', value ?? '—'));
    grid.append(card);
  }
  root.append(grid);
  const message = (v, warning = false) => root.append(el('p', warning ? 'warning' : 'hint', v));
  if (meta.simulated)
    message(t('下列来源与路由均为模拟信息。', 'Providers and attempts below are simulated.'));
  if (meta.sources?.length) message(t('数据来源　', 'Providers · ') + meta.sources.join(', '));
  if (meta.fetchedAt) message(t('查询完成　', 'Completed · ') + meta.fetchedAt);
  if (meta.asOf?.earliest)
    message(
      t('行情时间　', 'Quote times · ') +
        [...new Set([meta.asOf.earliest, meta.asOf.latest])].join(' – ')
    );
  if (data?.evidence?.length) message(t('来源记录　', 'Evidence records · ') + data.evidence.length);
  if (meta.reason === 'missing_credentials')
    message(
      t(
        '缺少凭据。请在启动本地服务的终端配置相应环境变量，再重新启动。',
        'Set the required credentials in the shell and restart the local process.'
      ),
      true
    );
  if (meta.missingSymbols?.length)
    message(t('未返回的证券　', 'Missing symbols · ') + meta.missingSymbols.join(', '), true);
  if (meta.truncated)
    message(
      t(
        '结果已截断，请缩小范围、分页或通过 SDK 获取完整数据。',
        'Result truncated. Narrow the query, page through results or call the SDK.'
      ),
      true
    );
  for (const issue of (meta.issues ?? data?.coverage?.issues ?? []).slice(0, 20))
    message(plain(issue), true);
  const routes =
    meta.routes ?? (meta.details?.routeAttempts ? [{ attempts: meta.details.routeAttempts }] : []);
  if (routes.length) root.append(el('h3', '', t('数据源调用顺序', 'Provider attempts')));
  for (const route of routes) {
    if (route.capability) message(route.capability);
    for (const attempt of route.attempts ?? [route]) {
      const ok = attempt.status === 'success';
      const row = el('div', 'attempt ' + (ok ? 'ok' : 'retry'));
      row.append(
        icon(ok ? 'success' : 'alert', 16),
        el('b', '', attempt.provider),
        el(
          'span',
          ok ? 'negative' : 'warning',
          [
            attempt.status,
            attempt.errorCode,
            attempt.skipReason,
            attempt.durationMs != null && attempt.durationMs + ' ms',
          ]
            .filter(Boolean)
            .join(' · ')
        )
      );
      root.append(row);
    }
  }
  if (elapsed != null) message(t('本次请求耗时 ', 'Round trip ') + elapsed + ' ms');
  const more = el('details', 'raw-meta');
  const raw = el('pre', '', pretty({ ...meta, coverage: data?.coverage, evidence: data?.evidence }));
  raw.id = 'meta';
  more.append(el('summary', '', t('完整诊断信息', 'Full diagnostics')), raw);
  root.append(more);
}
let dispose;
export function setView(name) {
  for (const b of $('views').children) {
    const active = name === b.dataset.view;
    b.setAttribute('aria-pressed', String(active));
    $(b.dataset.view === 'diagnostic' ? 'diagnostics' : b.dataset.view).hidden = !active;
  }
}
function visualize(rows, tool, args, result) {
  const root = $('visual'),
    first = rows[0];
  root.className = 'visual-list';
  if (result.error) {
    root.append(
      icon('alert', 30),
      el('h3', '', t('查询失败', 'Request failed')),
      el('p', 'warning', result.error),
      button(t('查看诊断', 'View diagnostics'), 'quiet', () => setView('diagnostic'), 'pulse')
    );
    return;
  }
  if (!first)
    return empty(
      root,
      result.meta.truncated
        ? t('数据体过大，请缩小查询范围。', 'Result too large. Narrow your query.')
        : t('此范围没有数据', 'No data for this range')
    );
  const keys = chartOptions(rows, tool);
  if (keys.length) {
    root.className = 'chart';
    return chart(root, rows, keys, tool, args);
  }
  const { data } = result;
  if (data.quote && data.history) return details(root, { ...data.quote, ...data.history });
  if (data.coverage?.scope === 'observed') {
    const line = el('div', 'summary-strip');
    const summary = [
      [t('已观察', 'Observed'), data.coverage.observed],
      [t('命中', 'Matched'), data.coverage.matched],
      [t('上涨', 'Advancing'), data.advancing],
      [t('下跌', 'Declining'), data.declining],
      [t('平盘', 'Flat'), data.flat],
    ];
    for (const [name, count] of summary)
      if (count != null) line.append(el('span', '', name + ' ' + count));
    root.append(line);
  }
  const rank = ['percentilePct', 'weightPct', 'changePercent'].find((k) =>
    rows.some((r) => Number.isFinite(r[k]))
  );
  if (rank && (rank !== 'changePercent' || first.code || first.name)) return bars(root, rows, rank);
  if (first.title || first.kind || first.filingId || first.added) return timeline(root, rows);
  if (rows.length === 1) return details(root, first);
  root.className = 'table-view';
  table(root, rows);
}

export function showResult(tool, args, result, live, onReset, openGuide) {
  dispose?.();
  dispose = null;
  const state = $('state'),
    active = !!result.state;
  for (const id of ['table', 'visual', 'data', 'diagnostics', 'stats', 'status', 'state'])
    $(id).replaceChildren();
  for (const b of $('views').children) b.disabled = active;
  $('next').hidden = true;
  $('save-data').disabled = active || !!result.error;
  $('output').hidden = $('result-footer').hidden = active;
  state.hidden = !active;
  $('response').setAttribute('aria-busy', String(result.state === 'loading'));
  if (active) {
    const states = {
      unavailable: [
        t('此工具提供代码示例', 'Code example available'),
        t(
          '编辑请求参数即可生成代码，也可以在本机执行查询。',
          'Edit parameters to generate code or run locally for data.'
        ),
      ],
      unsupported: [
        t('当前参数没有匹配的样本', 'No matching sample'),
        tool.name === 'get_kline_history'
          ? t(
              '可选三个预设证券，日期范围为 2025-07-01 至 2025-09-30。',
              'Choose a preset and dates within Jul–Sep 2025.'
            )
          : t(
              '可恢复示例参数，或在本机执行自定义查询。',
              'Restore example parameters or run a custom request locally.'
            ),
      ],
      changed: [
        t('参数已更新', 'Parameters changed'),
        live
          ? t('点击本机查询获取新结果。', 'Run locally to refresh results.')
          : t('点击运行示例查看结果。', 'Run the example to refresh results.'),
      ],
      loading: [t('正在本机查询…', 'Running locally…'), t('等待 SDK 返回数据', 'Waiting for the SDK')],
      invalid: [t('请检查请求参数', 'Check the parameters'), result.message],
    };
    const [name, detail] = states[result.state];
    state.append(
      icon(result.state === 'loading' ? 'clock' : 'plot', 32),
      el('h3', '', name),
      el('p', '', detail)
    );
    if (result.state === 'unsupported')
      state.append(button(t('恢复示例', 'Restore example'), 'quiet', onReset, 'reset'));
    if (['unavailable', 'unsupported'].includes(result.state) && !live)
      state.append(button(t('本地运行指南', 'Run locally'), 'quiet', openGuide, 'terminal'));
    return;
  }
  const { data, meta, error, elapsed } = result,
    rows = records(data);
  const raw = pretty(error ? { error, meta } : data);
  $('data').textContent = raw;
  $('copy-json').onclick = () => copy(raw);
  $('save-data').onclick = () => {
    const link = el('a');
    link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    link.download = tool.name + (meta.simulated ? '.demo' : '') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $('table').className = 'table-view';
  table($('table'), rows);
  diagnostics(meta, data, elapsed);
  dispose = visualize(rows, tool, args, result);
  const stats = $('stats');
  stats.classList.toggle('preview', live && !!meta.simulated);
  const add = (glyph, text) => {
    const n = el('span', '', text);
    n.prepend(icon(glyph, 14));
    stats.append(n);
  };
  add(
    'database',
    meta.simulated
      ? live
        ? t('模拟预览 · 尚未查询', 'Sample · Not queried')
        : t('模拟数据', 'Simulated')
      : meta.sources?.join(', ') || t('本机', 'Local')
  );
  if (!error) add('table', rows.length + t(' 条记录', ' rows'));
  if (elapsed != null) add('clock', elapsed + ' ms');
  const badge = $('status'),
    warning = meta.partial || meta.degraded || meta.truncated || error;
  badge.className = warning ? 'warn-status' : '';
  const flags = [
    error && t('失败', 'Failed'),
    meta.truncated && t('已截断', 'Truncated'),
    meta.partial && t('部分返回', 'Partial'),
    meta.degraded && t('备用源', 'Fallback'),
  ].filter(Boolean);
  badge.append(
    icon(warning ? 'alert' : 'success', 15),
    el('span', '', flags.join(' · ') || (!rows.length ? t('无数据', 'Empty') : t('成功', 'Success'))),
    icon('right', 14)
  );
  badge.onclick = () => setView('diagnostic');
  title(badge, t('查看诊断', 'Inspect diagnostics'));
  const schema = tool.inputSchema.properties;
  const cursor = live && !meta.simulated && data?.nextPageToken && schema.pageToken;
  const nextPage = data?.coverage?.hasNext && schema.page;
  $('next').hidden = !(cursor || nextPage);
}
