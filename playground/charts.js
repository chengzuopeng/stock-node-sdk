import { attr, button, compact, el, icon, number, t, title } from './ui.js';
import { alias, matchSymbol } from './samples.js';

export const fields = {
  date: '日期',
  code: '代码',
  market: '市场',
  name: '名称',
  currency: '币种',
  close: '收盘',
  open: '开盘',
  high: '最高',
  low: '最低',
  volume: '成交量',
  amount: '成交额',
  change: '涨跌额',
  changePercent: '涨跌幅 (%)',
  price: '价格',
  source: '来源',
  time: '时间',
  timestamp: '时间戳',
  tradeDate: '交易日',
  periodEnd: '报告期',
  reportDate: '报告日',
  noticeDate: '公告日',
  publishedDate: '披露日',
  period: '周期',
  revenue: '营业收入',
  netIncome: '净利润',
  netIncomeToParent: '归母净利润',
  netProfit: '净利润',
  operatingCashFlow: '经营现金流',
  fcf: '自由现金流',
  roe: '净资产收益率 (%)',
  roicPct: '投入资本回报率 (%)',
  debtToAssetsPct: '资产负债率 (%)',
  peTTM: '市盈率 TTM',
  pb: '市净率',
  psTTM: '市销率 TTM',
  marketCap: '总市值',
  weightPct: '权重 (%)',
  percentilePct: '历史分位 (%)',
  rate: '汇率',
  value: '数值',
  title: '标题',
  security: '证券',
  tz: '时区',
  timezone: '时区',
  exchange: '交易所',
  assetType: '资产类型',
  amplitude: '振幅 (%)',
  turnoverRate: '换手率 (%)',
  kind: '类型',
  indexId: '指数 ID',
  holderId: '机构 ID',
  quantity: '数量',
  marketValue: '持仓市值',
  legalName: '公司名称',
  shortName: '简称',
  listingDate: '上市日期',
  industry: '行业',
  tradingCurrency: '交易币种',
  reportingCurrency: '报表币种',
  mainBusiness: '主营业务',
  filingId: '披露文件 ID',
  effectiveDate: '生效日期',
  status: '状态',
  periods: '交易时段',
  percent: '百分比',
  nav: '净值',
};
export const label = (key) => t(fields[key] || key, key);
const stamp = (r) =>
  String(r.date ?? r.time ?? r.tradeDate ?? r.periodEnd ?? r.reportDate ?? r.timestamp ?? '');
const signed = (value, suffix = '') =>
  !Number.isFinite(value) ? '' : (value > 0 ? '+' : '') + number(value) + suffix;
function svgNode(tag, props, parent, text) {
  const node = attr(document.createElementNS('http://www.w3.org/2000/svg', tag), props);
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}
const color = (up) => (up ? 'var(--red)' : 'var(--green)');
const isBar = (r) => ['open', 'high', 'low', 'close'].every((k) => Number.isFinite(r[k]));
export function chartOptions(rows, tool) {
  if (!rows.length || !stamp(rows[0])) return [];
  if (tool.path[0] === 'kline' || tool.name.includes('kline') || tool.name === 'get_today_timeline') {
    if (rows.some(isBar)) return ['close'];
  }
  const choices = [
    'revenue',
    'netIncome',
    'netIncomeToParent',
    'netProfit',
    'operatingCashFlow',
    'fcf',
    'roe',
    'roicPct',
    'debtToAssetsPct',
    'peTTM',
    'pb',
    'psTTM',
    'marketCap',
    'rate',
    'value',
    'nav',
  ];
  return choices.filter((key) => rows.some((row) => Number.isFinite(row[key])));
}

// Draw at the current viewport size so hairlines and labels stay sharp when expanded.
export function chart(root, items, keys, tool, args) {
  const rows = items.slice().sort((a, b) => stamp(a).localeCompare(stamp(b)));
  const kline = keys[0] === 'close';
  const last = rows.at(-1),
    prev = rows.at(-2);
  const code =
    last.code || args.symbol || (args.base && args.base + '/' + args.quote) || args.series || '';
  const market =
    args.market ??
    last.market ??
    (args.symbol && /^\d{6}$/.test(args.symbol) ? 'CN' : undefined) ??
    { 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'America/New_York': 'US' }[last.tz];
  const stock = matchSymbol(market, code);
  const friendly = alias(stock);
  const header = el('div', 'chart-head'),
    summary = el('div', 'quote-head'),
    caption = el('div', 'asset-title');
  caption.append(
    el('strong', '', friendly || code),
    el('span', 'ticker', [market, friendly && code].filter(Boolean).join(' · '))
  );
  const controls = el('div', 'chart-controls');
  const valueRow = el('div', 'price-row'),
    price = el('strong');
  valueRow.append(price);
  if (kline) {
    const diff =
      last.change ??
      (Number.isFinite(prev?.close) && Number.isFinite(last.close) ? last.close - prev.close : null);
    const pct = last.changePercent ?? (diff != null && prev?.close ? (diff / prev.close) * 100 : null);
    if (diff != null || pct != null) {
      const direction = pct ?? diff;
      const move = el(
        'span',
        'price-move ' + (direction === 0 ? 'flat' : direction > 0 ? 'positive' : 'negative'),
        [signed(diff), signed(pct, '%')].filter(Boolean).join('  ')
      );
      if (direction) move.prepend(icon(direction > 0 ? 'rise' : 'fall', 15));
      valueRow.append(move);
    }
  }
  const units = el('span', 'currency');
  caption.append(units);
  summary.append(caption, valueRow);
  header.append(summary, controls);
  const legend = el('div', 'legend'),
    plot = el('div', 'plot');
  root.append(header, legend, plot);
  const svg = svgNode(
    'svg',
    {
      tabindex: 0,
      role: 'img',
      'aria-label': t(
        '走势图，左右方向键查看各期数据',
        'Series chart. Use arrow keys to inspect points.'
      ),
    },
    plot
  );
  const tooltip = el('div', 'plot-tip');
  tooltip.hidden = true;
  plot.append(tooltip);
  let field = keys[0],
    mode =
      kline && !tool.name.includes('intraday') && !tool.name.includes('timeline') ? 'candles' : 'line';
  const overlays = [
    { n: 5, color: 'var(--ma5)' },
    { n: 20, color: 'var(--ma20)' },
  ].filter((a) => kline && rows.length >= a.n);
  for (const line of overlays) {
    line.show = true;
    line.values = rows.map((_, i) => {
      if (i < line.n - 1) return null;
      const slice = rows.slice(i - line.n + 1, i + 1);
      return slice.every((r) => Number.isFinite(r.close))
        ? slice.reduce((a, r) => a + r.close, 0) / line.n
        : null;
    });
    const b = attr(
      button('MA' + line.n + '  ' + number(line.values.at(-1)), 'ma ma' + line.n, () => {
        line.show = !line.show;
        b.setAttribute('aria-pressed', String(line.show));
        draw();
      }),
      { 'aria-pressed': true }
    );
    line.button = b;
    legend.append(b);
  }
  if (kline) {
    const toggle = el('div', 'segmented chart-switch');
    for (const [key, name, glyph] of [
      ['candles', t('K 线', 'Candles'), 'candles'],
      ['line', t('折线', 'Line'), 'line'],
    ]) {
      const b = title(
        button(
          name,
          '',
          () => {
            mode = key;
            for (const btn of toggle.children) btn.setAttribute('aria-pressed', String(btn === b));
            draw();
          },
          glyph
        ),
        name
      );
      toggle.append(attr(b, { 'aria-pressed': mode === key }));
    }
    controls.append(toggle);
  } else {
    const select = attr(el('select', 'metric'), { 'aria-label': t('指标', 'Metric') });
    for (const k of keys) select.add(new Option(label(k), k));
    select.onchange = () => {
      field = select.value;
      draw();
    };
    controls.append(select);
  }
  const firstDate = stamp(rows[0]),
    lastDate = stamp(last);
  const sameDay = firstDate.length === 16 && firstDate.slice(0, 10) === lastDate.slice(0, 10);
  const period = el(
    'span',
    'range',
    firstDate === lastDate ? firstDate : firstDate + ' – ' + (sameDay ? lastDate.slice(11) : lastDate)
  );
  period.prepend(icon('calendar', 14));
  controls.append(period);
  const smallRange = el('span', 'mobile-range', period.textContent);
  legend.append(smallRange);
  const ohlc = el('div', 'ohlc');
  if (kline) legend.append(ohlc);
  const summaryFields = [
    ['open', t('开', 'O')],
    ['high', t('高', 'H')],
    ['low', t('低', 'L')],
    ['close', t('收', 'C')],
  ];
  for (const [key, short] of summaryFields) {
    const pair = el('span', '', short);
    pair.title = label(key);
    pair.append(el('b'));
    ohlc.append(pair);
  }
  function showBar(index) {
    if (!kline) return;
    const row = rows[index];
    ohlc.title = stamp(row);
    summaryFields.forEach(([key], i) => (ohlc.children[i].lastChild.textContent = number(row[key])));
    for (const line of overlays)
      line.button.lastChild.textContent = 'MA' + line.n + '  ' + number(line.values[index]);
  }
  legend.classList.toggle('only-range', !kline);
  const volume = kline && rows.some((r) => Number.isFinite(r.volume) && r.volume >= 0);
  const xLabel = (s) =>
    /^\d{4}-\d\d-\d\d /.test(s)
      ? s.slice(11, 16)
      : s.length >= 10 &&
          s.slice(0, 4) === stamp(last).slice(0, 4) &&
          stamp(rows[0]).slice(0, 4) === s.slice(0, 4)
        ? s.slice(5)
        : s.slice(0, 10);

  function draw() {
    const width = plot.clientWidth,
      height = plot.clientHeight;
    if (width < 80 || height < 80) return;
    svg.replaceChildren();
    tooltip.hidden = true;
    attr(svg, { width, height, viewBox: `0 0 ${width} ${height}` });
    const values = rows.map((r) => r[field]);
    const digits = field === 'rate' ? 4 : 2;
    const format = (n) => (Math.abs(n) >= 1e5 ? compact(n) : number(n, digits));
    price.textContent = format(last[field]);
    units.textContent = /Pct$|^roe$/.test(field)
      ? '%'
      : /^(peTTM|pb|psTTM)$/.test(field)
        ? '×'
        : last.currency || last.reportingCurrency || stock?.currency || '';
    const bounds = (mode === 'candles' ? rows.flatMap((r) => [r.high, r.low]) : values).filter(
      Number.isFinite
    );
    if (!bounds.length) return;
    const max = bounds.reduce((acc, n) => Math.max(acc, n), -Infinity),
      min = bounds.reduce((acc, n) => Math.min(acc, n), Infinity);
    const pad = (max - min || Math.abs(max) * 0.1 || 1) * 0.075;
    const right = width - Math.max(54, format(max).length * 6.9 + 12);
    const top = 10,
      base = height - 25,
      bottom = volume ? Math.floor(base * 0.72) : base - 8;
    const step = right / rows.length;
    const x = (i) => (i + 0.5) * step;
    const y = (n) => top + ((bottom - top) * (max + pad - n)) / (max - min + pad * 2);
    const line = (x1, y1, x2, y2, stroke, dash = '') =>
      svgNode('line', { x1, y1, x2, y2, stroke, 'stroke-dasharray': dash }, svg);
    const text = (x, y, value, anchor = 'start', cls = '') =>
      svgNode('text', { x, y, 'text-anchor': anchor, class: cls }, svg, value);
    // Round the axis labels independently of the price range. Never change the series.
    const spacing = (max - min + 2 * pad) / Math.max(2, Math.min(10, (bottom - top) / 34));
    const unit = 10 ** Math.floor(Math.log10(spacing));
    const tick = Math.max(
      10 ** -digits,
      unit * ([1, 2, 2.5, 5, 10].find((n) => n * unit >= spacing) ?? 10)
    );
    const start = Math.ceil((min - pad) / tick);
    const end = Math.floor((max + pad) / tick);
    const tickCountY = Math.min(end - start + 1, 11);
    for (let i = 0; i < tickCountY; i++) {
      const value = (start + i) * tick,
        yy = Math.round(y(value)) + 0.5;
      line(0, yy, right, yy, 'var(--grid-line)', '3 4');
      if (!Number.isFinite(last[field]) || Math.abs(y(last[field]) - yy) > 18)
        text(width - 4, yy + 4, format(value), 'end');
    }
    const tickCount = Math.min(
      rows.length,
      Math.max(2, Math.floor(right / (xLabel(stamp(last)).length > 6 ? 84 : 70)))
    );
    for (let i = 0; i < tickCount; i++) {
      const index = Math.round(((rows.length - 1) * i) / Math.max(tickCount - 1, 1));
      if (i > 0 && i < tickCount - 1) line(x(index), top, x(index), base, 'var(--line)', '2 6');
      text(
        x(index),
        height - 5,
        xLabel(stamp(rows[index])),
        step >= 72 ? 'middle' : i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle'
      );
    }
    const bodyWidth = Math.max(0.75, Math.min(26, step * 0.72));
    const poly = (points, stroke, weight) => {
      let path = '',
        start = true;
      points.forEach((v, i) => {
        if (!Number.isFinite(v)) {
          start = true;
          return;
        }
        path += (start ? 'M' : 'L') + x(i) + ' ' + y(v) + ' ';
        start = false;
        if (!Number.isFinite(points[i - 1]) && !Number.isFinite(points[i + 1]))
          svgNode('circle', { cx: x(i), cy: y(v), r: 3, fill: stroke }, svg);
      });
      if (path)
        svgNode(
          'path',
          { d: path, fill: 'none', stroke, 'stroke-width': weight, 'stroke-linejoin': 'round' },
          svg
        );
    };
    if (mode === 'candles') {
      rows.forEach((r, i) => {
        if (!isBar(r)) return;
        const c = color(r.close >= r.open);
        line(x(i), y(r.low), x(i), y(r.high), c);
        svgNode(
          'rect',
          {
            class: 'candle',
            rx: Math.min(0.7, bodyWidth / 5),
            x: x(i) - bodyWidth / 2,
            y: y(Math.max(r.open, r.close)),
            width: bodyWidth,
            height: Math.max(1, Math.abs(y(r.open) - y(r.close))),
            fill: c,
          },
          svg
        );
      });
    } else {
      if (rows.length > 1 && values.every(Number.isFinite)) {
        const gradient = svgNode('linearGradient', { id: 'area', x2: '0%', y2: '100%' }, svg);
        for (const [offset, opacity] of [
          [0, 0.24],
          [1, 0],
        ])
          svgNode('stop', { offset, 'stop-color': 'var(--accent)', 'stop-opacity': opacity }, gradient);
        svgNode(
          'path',
          {
            d:
              `M ${x(0)} ${bottom} ` +
              values.map((v, i) => `L${x(i)} ${y(v)}`).join(' ') +
              ` L${x(rows.length - 1)} ${bottom}Z`,
            fill: 'url(#area)',
          },
          svg
        );
      }
      poly(values, 'var(--accent)', 2.2);
      if (step >= 28)
        values.forEach((value, i) => {
          if (Number.isFinite(value))
            svgNode(
              'circle',
              {
                cx: x(i),
                cy: y(value),
                r: 3.7,
                fill: 'var(--surface)',
                stroke: 'var(--accent)',
                'stroke-width': 2.1,
              },
              svg
            );
        });
    }
    for (const m of overlays) if (m.show) poly(m.values, m.color, 1.75);
    if (Number.isFinite(last[field])) {
      const yy = y(last[field]),
        c = kline ? color(last.close >= last.open) : 'var(--accent)';
      line(0, yy, right, yy, c, '3 4').setAttribute('opacity', 0.68);
      svgNode(
        'rect',
        { x: right, y: yy - 10, width: width - right, height: 21, rx: 4, class: 'price-tag', fill: c },
        svg
      );
      text((width + right) / 2, yy + 4, format(last[field]), 'middle', 'last-value');
    }
    if (volume) {
      const maximum = rows.reduce((m, r) => Math.max(m, r.volume ?? 0), 1);
      line(0, bottom + 10, right, bottom + 10, 'var(--line)');
      line(0, base, right, base, 'var(--line)');
      rows.forEach((r, i) => {
        if (!Number.isFinite(r.volume) || r.volume < 0) return;
        const h = ((base - bottom - 18) * r.volume) / maximum;
        svgNode(
          'rect',
          {
            x: x(i) - bodyWidth / 2,
            y: base - h,
            width: bodyWidth,
            height: h,
            fill: color(r.close >= r.open),
            opacity: 0.67,
            rx: Math.min(0.85, bodyWidth / 4),
          },
          svg
        );
      });
      text(width - 4, bottom + 26, t('成交量', 'VOL'), 'end');
      text(width - 4, bottom + 42, compact(last.volume), 'end');
    }
    let index = rows.length - 1;
    const marker = line(0, top, 0, base, 'var(--muted)', '4 3');
    const cursor = svgNode(
      'circle',
      { r: 4.5, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 2 },
      svg
    );
    const hide = () => {
      cursor.setAttribute('visibility', 'hidden');
      showBar(rows.length - 1);
      marker.setAttribute('visibility', 'hidden');
      tooltip.hidden = true;
    };
    hide();
    function inspect(i) {
      index = Math.max(0, Math.min(rows.length - 1, i));
      const row = rows[index];
      attr(marker, { x1: x(index), x2: x(index), visibility: 'visible' });
      if (Number.isFinite(row[field]))
        attr(cursor, { cx: x(index), cy: y(row[field]), visibility: 'visible' });
      else cursor.setAttribute('visibility', 'hidden');
      showBar(index);
      tooltip.replaceChildren(el('b', '', stamp(row)));
      for (const k of kline ? ['open', 'high', 'low', 'close', 'volume'] : [field]) {
        const rowEl = el('div', '', label(k));
        rowEl.append(el('b', '', k === 'volume' ? compact(row[k]) : format(row[k])));
        tooltip.append(rowEl);
      }
      tooltip.hidden = false;
      tooltip.classList.toggle('tip-right', x(index) < width / 2);
    }
    svg.onpointermove = (e) =>
      inspect(Math.floor((e.clientX - svg.getBoundingClientRect().left) / step));
    svg.onpointerleave = svg.onblur = hide;
    svg.onkeydown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        inspect(index + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
  }
  const observer = new ResizeObserver(draw);
  observer.observe(plot);
  return () => observer.disconnect();
}
