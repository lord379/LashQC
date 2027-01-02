(() => {
  'use strict';

  const STORAGE_KEY = 'lash_qc_inspector_state_v2';

  const ISO_2859_LEVEL_II = [
    { min: 2, max: 8, code: 'A', sample: 2 },
    { min: 9, max: 15, code: 'B', sample: 3 },
    { min: 16, max: 25, code: 'C', sample: 5 },
    { min: 26, max: 50, code: 'D', sample: 8 },
    { min: 51, max: 90, code: 'E', sample: 13 },
    { min: 91, max: 150, code: 'F', sample: 20 },
    { min: 151, max: 280, code: 'G', sample: 32 },
    { min: 281, max: 500, code: 'H', sample: 50 },
    { min: 501, max: 1200, code: 'J', sample: 80 },
    { min: 1201, max: 3200, code: 'K', sample: 125 },
    { min: 3201, max: 10000, code: 'L', sample: 200 },
    { min: 10001, max: 35000, code: 'M', sample: 315 },
    { min: 35001, max: 150000, code: 'N', sample: 500 },
    { min: 150001, max: 500000, code: 'P', sample: 800 },
    { min: 500001, max: Infinity, code: 'Q', sample: 1250 }
  ];

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getTodayISO() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now - offset).toISOString().slice(0, 10);
  }

  function getDefaultConfig() {
    return {
      appTitle: 'LashQC Inspector',
      minorColumnTitle: 'Некритичный брак',
      criticalColumnTitle: 'Критичный брак',
      minorDefects: [
        { id: 'min_1', label: 'Смещение ленты (±1–2 мм)' },
        { id: 'min_2', label: 'Легкая помятость / потертость бокса' },
        { id: 'min_3', label: 'Незначительный наплыв клея на подложке' },
        { id: 'min_4', label: 'Криво наклеена этикетка / стикер' }
      ],
      criticalDefects: [
        { id: 'crit_1', label: 'Неверный изгиб / толщина / длина' },
        { id: 'crit_2', label: 'Заломы кончиков / деформация волоса' },
        { id: 'crit_3', label: 'Осыпание ресниц с ленты / разрыв пучка' },
        { id: 'crit_4', label: 'Склейки / грязный клей / плесень' },
        { id: 'crit_5', label: 'Ошибка штрих-кода / маркировки SKU' }
      ]
    };
  }

  function createDefaultSku(name = 'SKU #1 (C 0.10 10mm)', batchQty = 5000, checkedQty = 50) {
    return { id: uid('sku'), name, batchQty, checkedQty, counts: {} };
  }

  function createDefaultBatch(name = 'Партия #1 — Пинду', totalQty = 50000) {
    return {
      id: uid('batch'),
      name,
      date: getTodayISO(),
      totalQty,
      minorLimit: 4.0,
      criticalLimit: 1.5,
      skus: [
        createDefaultSku('Ресницы C 0.10 10mm', 25000, 250),
        createDefaultSku('Ресницы D 0.07 MIX 7-13', 25000, 250)
      ]
    };
  }

  function createInitialState() {
    const firstBatch = createDefaultBatch();
    return { config: getDefaultConfig(), activeBatchId: firstBatch.id, batches: [firstBatch] };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('lash_qc_inspector_state_v1');
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.batches) || !parsed.config) return createInitialState();
      if (parsed.batches.length === 0) {
        const b = createDefaultBatch();
        parsed.batches.push(b);
        parsed.activeBatchId = b.id;
      }
      parsed.batches.forEach((b) => {
        if (typeof b.minorLimit !== 'number') b.minorLimit = 4.0;
        if (typeof b.criticalLimit !== 'number') b.criticalLimit = 1.5;
        if (!Array.isArray(b.skus)) b.skus = [];
      });
      return parsed;
    } catch (e) {
      return createInitialState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('Ошибка сохранения в память');
    }
  }

  function getActiveBatch() {
    let batch = state.batches.find((b) => b.id === state.activeBatchId);
    if (!batch && state.batches.length > 0) {
      batch = state.batches[0];
      state.activeBatchId = batch.id;
    }
    return batch;
  }

  function calculateISO2859(qty) {
    const num = Number(qty) || 0;
    if (num <= 0) return { code: '—', sample: 0 };
    if (num === 1) return { code: 'A', sample: 1 };
    const row = ISO_2859_LEVEL_II.find((r) => num >= r.min && num <= r.max);
    if (!row) return { code: 'Q', sample: 1250 };
    return { code: row.code, sample: Math.min(num, row.sample) };
  }

  function getPercentValue(part, whole) {
    if (!whole || whole <= 0) return 0;
    return (part / whole) * 100;
  }

  function getLimitStatus(pct, limit) {
    const lim = Number(limit);
    if (isNaN(lim) || lim <= 0) {
      return pct > 0
        ? { cls: 'status-danger', label: 'ПРЕВЫШЕН', exceeded: true }
        : { cls: 'status-ok', label: 'НОРМА', exceeded: false };
    }
    if (pct > lim) {
      return { cls: 'status-danger', label: 'ПРЕВЫШЕН', exceeded: true };
    }
    if (pct >= lim * 0.75 && pct > 0) {
      return { cls: 'status-warn', label: 'БЛИЗКО', exceeded: false };
    }
    return { cls: 'status-ok', label: 'НОРМА', exceeded: false };
  }

  function estimateBatchDefects(defectCount, checkedQty, totalQty) {
    if (!checkedQty || checkedQty <= 0 || !totalQty || totalQty <= 0) return 0;
    return Math.round((defectCount / checkedQty) * totalQty);
  }

  function getSkuTotals(sku) {
    let minor = 0;
    let critical = 0;
    const counts = sku.counts || {};
    state.config.minorDefects.forEach((d) => { minor += Number(counts[d.id]) || 0; });
    state.config.criticalDefects.forEach((d) => { critical += Number(counts[d.id]) || 0; });
    return { minor, critical };
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function render() {
    const batch = getActiveBatch();
    if (!batch) return;

    const appTitleEl = document.getElementById('appTitle');
    if (appTitleEl) appTitleEl.textContent = state.config.appTitle;

    const sumMinLbl = document.getElementById('summaryMinorLabel');
    const sumCritLbl = document.getElementById('summaryCriticalLabel');
    if (sumMinLbl) sumMinLbl.textContent = state.config.minorColumnTitle;
    if (sumCritLbl) sumCritLbl.textContent = state.config.criticalColumnTitle;

    const batchSelect = document.getElementById('batchSelect');
    if (batchSelect) {
      batchSelect.innerHTML = '';
      state.batches.forEach((b) => {
        const opt = document.createElement('option');
        opt.value = b.id;
        opt.textContent = `${b.name || 'Без названия'} (${b.date || 'без даты'})`;
        if (b.id === batch.id) opt.selected = true;
        batchSelect.appendChild(opt);
      });
    }

    document.getElementById('batchNameInput').value = batch.name || '';
    document.getElementById('batchDateInput').value = batch.date || getTodayISO();
    document.getElementById('batchTotalQtyInput').value = batch.totalQty || '';
    document.getElementById('minorLimitInput').value = batch.minorLimit ?? 4.0;
    document.getElementById('criticalLimitInput').value = batch.criticalLimit ?? 1.5;

    // Личная подсказка по нормам ISO 2859-1 (только на экране, не попадает в отчеты)
    const aql = calculateISO2859(batch.totalQty);
    const sampleEl = document.getElementById('aqlSampleText');
    const allowedEl = document.getElementById('aqlAllowedText');

    if (sampleEl && allowedEl) {
      if (aql.sample > 0) {
        sampleEl.textContent = `Проверить ${aql.sample.toLocaleString('ru-RU')} шт. (Код ${aql.code})`;
        const maxMinorPieces = Math.floor((aql.sample * (Number(batch.minorLimit) || 0)) / 100);
        const maxCritPieces = Math.floor((aql.sample * (Number(batch.criticalLimit) || 0)) / 100);
        allowedEl.textContent =
          `Допустимо в выборке: некрит. до ${maxMinorPieces} шт. (${batch.minorLimit}%) · крит. до ${maxCritPieces} шт. (${batch.criticalLimit}%)`;
      } else {
        sampleEl.textContent = 'Введите объем партии';
        allowedEl.textContent = 'Допустимо в выборке: —';
      }
    }

    const skuCount = batch.skus.length;
    const destrEl = document.getElementById('destructiveTestText');
    if (destrEl) {
      destrEl.textContent =
        skuCount > 0
          ? `1–3 шт. на SKU (итого ${skuCount}–${skuCount * 3} шт.)`
          : '1–3 шт. на каждый SKU';
    }

    let sumChecked = 0;
    let sumMinor = 0;
    let sumCritical = 0;

    batch.skus.forEach((sku) => {
      sumChecked += Number(sku.checkedQty) || 0;
      const totals = getSkuTotals(sku);
      sumMinor += totals.minor;
      sumCritical += totals.critical;
    });

    const totalBatchQty = Number(batch.totalQty) || 0;
    const estMinorBatch = estimateBatchDefects(sumMinor, sumChecked, totalBatchQty);
    const estCriticalBatch = estimateBatchDefects(sumCritical, sumChecked, totalBatchQty);

    const minorPctVal = getPercentValue(sumMinor, sumChecked);
    const critPctVal = getPercentValue(sumCritical, sumChecked);
    const minorStatus = getLimitStatus(minorPctVal, batch.minorLimit);
    const critStatus = getLimitStatus(critPctVal, batch.criticalLimit);

    document.getElementById('batchCheckedTotal').textContent = sumChecked.toLocaleString('ru-RU');
    document.getElementById('batchCheckedHint').textContent = `реком. ${aql.sample.toLocaleString('ru-RU')} шт.`;

    const boxMinor = document.getElementById('boxMinorStat');
    boxMinor.className = `stat-box ${minorStatus.cls}`;
    document.getElementById('badgeMinorStatus').textContent = minorStatus.label;
    document.getElementById('batchMinorTotal').textContent = sumMinor.toLocaleString('ru-RU');
    document.getElementById('batchMinorPct').textContent =
      `${minorPctVal.toFixed(1)}% / лимит ${batch.minorLimit}% · ~${estMinorBatch.toLocaleString('ru-RU')} шт.`;

    const boxCrit = document.getElementById('boxCriticalStat');
    boxCrit.className = `stat-box ${critStatus.cls}`;
    document.getElementById('badgeCriticalStatus').textContent = critStatus.label;
    document.getElementById('batchCriticalTotal').textContent = sumCritical.toLocaleString('ru-RU');
    document.getElementById('batchCriticalPct').textContent =
      `${critPctVal.toFixed(1)}% / лимит ${batch.criticalLimit}% · ~${estCriticalBatch.toLocaleString('ru-RU')} шт.`;

    renderSkuList(batch);
  }

  function renderSkuList(batch) {
    const container = document.getElementById('skuListContainer');
    if (!container) return;
    container.innerHTML = '';

    if (!batch.skus || batch.skus.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <p>В этой партии пока нет ни одного SKU.</p>
          <p style="margin-top:6px;font-size:12px;">Нажмите <strong>«+ Добавить SKU»</strong>, чтобы начать проверку.</p>
        </div>
      `;
      return;
    }

    batch.skus.forEach((sku, idx) => {
      if (!sku.counts) sku.counts = {};
      const totals = getSkuTotals(sku);
      const skuChecked = Number(sku.checkedQty) || 0;
      const skuBatch = Number(sku.batchQty) || 0;
      const skuAql = calculateISO2859(skuBatch);

      const estSkuMinor = estimateBatchDefects(totals.minor, skuChecked, skuBatch);
      const estSkuCritical = estimateBatchDefects(totals.critical, skuChecked, skuBatch);

      const skuMinorPct = getPercentValue(totals.minor, skuChecked);
      const skuCritPct = getPercentValue(totals.critical, skuChecked);
      const minorSt = getLimitStatus(skuMinorPct, batch.minorLimit);
      const critSt = getLimitStatus(skuCritPct, batch.criticalLimit);

      const card = document.createElement('article');
      card.className = 'sku-card';
      card.dataset.skuId = sku.id;

      card.innerHTML = `
        <div class="sku-header">
          <div class="sku-title-row">
            <input type="text" class="sku-name-input" data-field="name" value="${escapeHtml(sku.name)}" placeholder="Название SKU / Артикул" />
            <div class="sku-order-btns">
              <button type="button" class="mini-icon-btn" data-action="move-sku-up" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="mini-icon-btn" data-action="move-sku-down" ${idx === batch.skus.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" class="mini-icon-btn danger" data-action="delete-sku">✕</button>
            </div>
          </div>
          <div class="sku-numbers-grid">
            <div class="sku-num-field">
              <label>В партии</label>
              <input type="number" inputmode="numeric" min="0" data-field="batchQty" value="${sku.batchQty || ''}" placeholder="0" />
            </div>
            <div class="sku-num-field">
              <label>Проверено</label>
              <input type="number" inputmode="numeric" min="0" data-field="checkedQty" value="${sku.checkedQty || ''}" placeholder="0" />
            </div>
            <div class="sku-num-field">
              <label>Норма (шт.)</label>
              <input type="text" readonly value="${skuAql.sample} шт." tabindex="-1" style="background:#EFECE6;" />
            </div>
          </div>
        </div>

        <div class="defects-columns">
          <div class="defect-col col-minor">
            <div class="defect-col-title">
              <span>${escapeHtml(state.config.minorColumnTitle)}</span>
              <span>${totals.minor}</span>
            </div>
            ${state.config.minorDefects.map((d) => renderDefectControl(sku, d, 'minor')).join('')}
          </div>

          <div class="defect-col col-critical">
            <div class="defect-col-title">
              <span>${escapeHtml(state.config.criticalColumnTitle)}</span>
              <span>${totals.critical}</span>
            </div>
            ${state.config.criticalDefects.map((d) => renderDefectControl(sku, d, 'critical')).join('')}
          </div>
        </div>

        <div class="sku-footer">
          <div class="sku-total-pill ${minorSt.cls}">
            <div class="sku-pill-head">
              <span>${escapeHtml(state.config.minorColumnTitle)}</span>
              <span class="limit-tag">${minorSt.label}</span>
            </div>
            <strong>${totals.minor} шт. (${skuMinorPct.toFixed(1)}%)</strong>
            <span class="mono" style="font-size:10px;">Партия SKU: ~${estSkuMinor} шт.</span>
          </div>
          <div class="sku-total-pill ${critSt.cls}">
            <div class="sku-pill-head">
              <span>${escapeHtml(state.config.criticalColumnTitle)}</span>
              <span class="limit-tag">${critSt.label}</span>
            </div>
            <strong>${totals.critical} шт. (${skuCritPct.toFixed(1)}%)</strong>
            <span class="mono" style="font-size:10px;">Партия SKU: ~${estSkuCritical} шт.</span>
          </div>
        </div>
      `;

      container.appendChild(card);
    });
  }

  function renderDefectControl(sku, defect, type) {
    const val = Number((sku.counts && sku.counts[defect.id]) || 0);
    const plusClass = type === 'critical' ? 'plus-critical' : 'plus-minor';
    return `
      <div class="defect-item" data-defect-id="${defect.id}">
        <div class="defect-item-label">${escapeHtml(defect.label)}</div>
        <div class="stepper-row">
          <button type="button" class="step-btn" data-action="dec">−</button>
          <input type="number" class="step-input" inputmode="numeric" min="0" value="${val}" data-action="set-count" />
          <button type="button" class="step-btn ${plusClass}" data-action="inc">+</button>
        </div>
      </div>
    `;
  }

  function renderConstructor() {
    document.getElementById('minorColTitleInput').value = state.config.minorColumnTitle;
    document.getElementById('criticalColTitleInput').value = state.config.criticalColumnTitle;
    document.getElementById('constructorMinorHeading').textContent = `Пункты: ${state.config.minorColumnTitle}`;
    document.getElementById('constructorCriticalHeading').textContent = `Пункты: ${state.config.criticalColumnTitle}`;
    renderDefectEditorList('minorDefectsEditor', state.config.minorDefects, 'minor');
    renderDefectEditorList('criticalDefectsEditor', state.config.criticalDefects, 'critical');
  }

  function renderDefectEditorList(containerId, list, category) {
    const el = document.getElementById(containerId);
    el.innerHTML = '';
    list.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'defect-editor-row';
      row.innerHTML = `
        <input type="text" value="${escapeHtml(item.label)}" data-cat="${category}" data-idx="${index}" class="defect-label-edit" />
        <button type="button" class="mini-icon-btn" data-cat="${category}" data-idx="${index}" data-ed-action="up" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="mini-icon-btn" data-cat="${category}" data-idx="${index}" data-ed-action="down" ${index === list.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="mini-icon-btn danger" data-cat="${category}" data-idx="${index}" data-ed-action="del">✕</button>
      `;
      el.appendChild(row);
    });
  }

  // Текстовый отчет (БЕЗ упоминания ISO 2859-1 и рекомендуемой нормы выборки)
  function generateShortReport() {
    const batch = getActiveBatch();
    if (!batch) return '';

    let totalChecked = 0;
    let totalMinor = 0;
    let totalCritical = 0;

    const skuLines = batch.skus.map((sku, i) => {
      const checked = Number(sku.checkedQty) || 0;
      const bQty = Number(sku.batchQty) || 0;
      const t = getSkuTotals(sku);

      totalChecked += checked;
      totalMinor += t.minor;
      totalCritical += t.critical;

      const mPct = getPercentValue(t.minor, checked);
      const cPct = getPercentValue(t.critical, checked);
      const mWarn = mPct > batch.minorLimit ? ' [ПРЕВЫШЕН ЛИМИТ!]' : '';
      const cWarn = cPct > batch.criticalLimit ? ' [ПРЕВЫШЕН ЛИМИТ!]' : '';

      const minorDetails = state.config.minorDefects
        .filter((d) => (Number(sku.counts[d.id]) || 0) > 0)
        .map((d) => `   · ${d.label}: ${sku.counts[d.id]} шт.`)
        .join('\n');

      const critDetails = state.config.criticalDefects
        .filter((d) => (Number(sku.counts[d.id]) || 0) > 0)
        .map((d) => `   · ${d.label}: ${sku.counts[d.id]} шт.`)
        .join('\n');

      let block = `${i + 1}. ${sku.name || 'Без названия'}\n`;
      block += `   Объем SKU: ${bQty.toLocaleString('ru-RU')} шт. | Проверено: ${checked.toLocaleString('ru-RU')} шт.\n`;
      block += `   ${state.config.minorColumnTitle}: ${t.minor} шт. (${mPct.toFixed(1)}%)${mWarn}\n`;
      if (minorDetails) block += `${minorDetails}\n`;
      block += `   ${state.config.criticalColumnTitle}: ${t.critical} шт. (${cPct.toFixed(1)}%)${cWarn}`;
      if (critDetails) block += `\n${critDetails}`;
      return block;
    });

    const batchQty = Number(batch.totalQty) || 0;
    const estMinor = estimateBatchDefects(totalMinor, totalChecked, batchQty);
    const estCrit = estimateBatchDefects(totalCritical, totalChecked, batchQty);
    const totalMinorPct = getPercentValue(totalMinor, totalChecked);
    const totalCritPct = getPercentValue(totalCritical, totalChecked);

    const minorVerdict = totalMinorPct > batch.minorLimit ? 'ПРЕВЫШЕН ЛИМИТ' : 'В НОРМЕ';
    const critVerdict = totalCritPct > batch.criticalLimit ? 'ПРЕВЫШЕН ЛИМИТ' : 'В НОРМЕ';

    return [
      `ОТЧЕТ ИНСПЕКЦИИ КАЧЕСТВА (QC)`,
      `Дата: ${batch.date || getTodayISO()}`,
      `Партия: ${batch.name || 'Без названия'}`,
      `Объем партии: ${batchQty.toLocaleString('ru-RU')} шт.`,
      `Всего SKU: ${batch.skus.length} | Проверено: ${totalChecked.toLocaleString('ru-RU')} шт.`,
      `----------------------------------------`,
      `ИТОГО ПО ПАРТИИ:`,
      `• ${state.config.minorColumnTitle}: ${totalMinor} шт. (${totalMinorPct.toFixed(1)}% / лимит ${batch.minorLimit}% — ${minorVerdict}) | ~${estMinor.toLocaleString('ru-RU')} шт. на партию`,
      `• ${state.config.criticalColumnTitle}: ${totalCritical} шт. (${totalCritPct.toFixed(1)}% / лимит ${batch.criticalLimit}% — ${critVerdict}) | ~${estCrit.toLocaleString('ru-RU')} шт. на партию`,
      `----------------------------------------`,
      `ДЕТАЛИЗАЦИЯ ПО SKU:`,
      skuLines.length > 0 ? skuLines.join('\n\n') : 'Нет добавленных SKU.'
    ].join('\n');
  }

  // Генерация Excel-таблицы (.csv с разделителем ; и BOM для кириллицы)
  function exportBatchToCsv() {
    const batch = getActiveBatch();
    if (!batch) return;

    const sep = ';';
    const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const headers = [
      '№',
      'Дата инспекции',
      'Партия',
      'Наименование SKU',
      'Объем SKU (шт.)',
      'Проверено (шт.)',
      `${state.config.minorColumnTitle} (шт.)`,
      `${state.config.minorColumnTitle} (%)`,
      `Расчет некрит. на SKU (шт.)`,
      `${state.config.criticalColumnTitle} (шт.)`,
      `${state.config.criticalColumnTitle} (%)`,
      `Расчет крит. на SKU (шт.)`,
      'Выявленные дефекты (детализация)'
    ];

    const rows = [headers.map(esc).join(sep)];

    batch.skus.forEach((sku, idx) => {
      const checked = Number(sku.checkedQty) || 0;
      const bQty = Number(sku.batchQty) || 0;
      const t = getSkuTotals(sku);
      const mPct = getPercentValue(t.minor, checked).toFixed(1).replace('.', ',');
      const cPct = getPercentValue(t.critical, checked).toFixed(1).replace('.', ',');
      const estM = estimateBatchDefects(t.minor, checked, bQty);
      const estC = estimateBatchDefects(t.critical, checked, bQty);

      const details = [];
      state.config.criticalDefects.forEach((d) => {
        const cnt = Number(sku.counts[d.id]) || 0;
        if (cnt > 0) details.push(`[Крит] ${d.label}: ${cnt} шт.`);
      });
      state.config.minorDefects.forEach((d) => {
        const cnt = Number(sku.counts[d.id]) || 0;
        if (cnt > 0) details.push(`[Некрит] ${d.label}: ${cnt} шт.`);
      });

      const line = [
        idx + 1,
        batch.date || getTodayISO(),
        batch.name || 'Без названия',
        sku.name || 'Без названия',
        bQty,
        checked,
        t.minor,
        mPct + '%',
        estM,
        t.critical,
        cPct + '%',
        estC,
        details.length > 0 ? details.join(' | ') : 'Без замечаний'
      ];
      rows.push(line.map(esc).join(sep));
    });

    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (batch.name || 'QC-report').replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
    a.href = url;
    a.download = `${safeName}_${batch.date || getTodayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Таблица Excel (.csv) скачана');
  }

  // Генерация PDF-акта формата A4 (Times New Roman, без упоминаний ISO 2859-1)
  function buildPrintHtml() {
    const batch = getActiveBatch();
    if (!batch) return '';

    let totalChecked = 0;
    let totalMinor = 0;
    let totalCritical = 0;

    const rowsHtml = batch.skus.map((sku, idx) => {
      const checked = Number(sku.checkedQty) || 0;
      const bQty = Number(sku.batchQty) || 0;
      const t = getSkuTotals(sku);

      totalChecked += checked;
      totalMinor += t.minor;
      totalCritical += t.critical;

      const mPct = getPercentValue(t.minor, checked);
      const cPct = getPercentValue(t.critical, checked);

      const defectBullets = [];
      state.config.criticalDefects.forEach((d) => {
        const cnt = Number(sku.counts[d.id]) || 0;
        if (cnt > 0) defectBullets.push(`<li><strong>[Крит.]</strong> ${escapeHtml(d.label)}: ${cnt} шт.</li>`);
      });
      state.config.minorDefects.forEach((d) => {
        const cnt = Number(sku.counts[d.id]) || 0;
        if (cnt > 0) defectBullets.push(`<li>[Некрит.] ${escapeHtml(d.label)}: ${cnt} шт.</li>`);
      });

      const defectsCell = defectBullets.length > 0
        ? `<ul class="pdf-defect-sublist">${defectBullets.join('')}</ul>`
        : 'Замечаний не выявлено';

      return `
        <tr>
          <td class="pdf-num">${idx + 1}</td>
          <td><strong>${escapeHtml(sku.name || 'Без названия')}</strong><br/>${defectsCell}</td>
          <td class="pdf-num">${bQty.toLocaleString('ru-RU')}</td>
          <td class="pdf-num">${checked.toLocaleString('ru-RU')}</td>
          <td class="pdf-num">${t.minor} шт.<br/>(${mPct.toFixed(1)}%)</td>
          <td class="pdf-num">${t.critical} шт.<br/>(${cPct.toFixed(1)}%)</td>
        </tr>
      `;
    }).join('');

    const batchQty = Number(batch.totalQty) || 0;
    const estMinor = estimateBatchDefects(totalMinor, totalChecked, batchQty);
    const estCrit = estimateBatchDefects(totalCritical, totalChecked, batchQty);
    const totalMinorPct = getPercentValue(totalMinor, totalChecked);
    const totalCritPct = getPercentValue(totalCritical, totalChecked);

    const minorVerdict = totalMinorPct > batch.minorLimit ? 'ПРЕВЫШЕН ДОПУСК' : 'В ПРЕДЕЛАХ ДОПУСКА';
    const critVerdict = totalCritPct > batch.criticalLimit ? 'ПРЕВЫШЕН ДОПУСК' : 'В ПРЕДЕЛАХ ДОПУСКА';

    return `
      <div class="pdf-header">
        <h1>АКТ ИНСПЕКЦИИ КАЧЕСТВА ПРОДУКЦИИ (QC)</h1>
        <p>Партия: <strong>${escapeHtml(batch.name || 'Без названия')}</strong> · Дата проверки: <strong>${escapeHtml(batch.date || getTodayISO())}</strong></p>
      </div>

      <table class="pdf-meta-table">
        <tr>
          <td class="lbl">Общий объем партии</td>
          <td>${batchQty.toLocaleString('ru-RU')} шт. (Позиций SKU: ${batch.skus.length})</td>
        </tr>
        <tr>
          <td class="lbl">Объем проверенной выборки</td>
          <td>${totalChecked.toLocaleString('ru-RU')} шт.</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(state.config.minorColumnTitle)} (допуск до ${batch.minorLimit}%)</td>
          <td><strong>${totalMinor} шт. (${totalMinorPct.toFixed(1)}%)</strong> — ${minorVerdict} (расчет на партию: ~${estMinor.toLocaleString('ru-RU')} шт.)</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(state.config.criticalColumnTitle)} (допуск до ${batch.criticalLimit}%)</td>
          <td><strong>${totalCritical} шт. (${totalCritPct.toFixed(1)}%)</strong> — ${critVerdict} (расчет на партию: ~${estCrit.toLocaleString('ru-RU')} шт.)</td>
        </tr>
      </table>

      <div class="pdf-section-title">Детализация результатов проверки по SKU</div>

      <table class="pdf-sku-table">
        <thead>
          <tr>
            <th style="width:26pt;">№</th>
            <th>Наименование SKU и выявленные дефекты</th>
            <th style="width:65pt;">Партия (шт.)</th>
            <th style="width:65pt;">Проверено (шт.)</th>
            <th style="width:72pt;">${escapeHtml(state.config.minorColumnTitle)}</th>
            <th style="width:72pt;">${escapeHtml(state.config.criticalColumnTitle)}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="6" class="pdf-num">Нет добавленных позиций</td></tr>'}
        </tbody>
      </table>

      <div class="pdf-sign-row">
        <div>Инспектор QC: _______________________</div>
        <div>Представитель фабрики: _______________________</div>
      </div>
    `;
  }

  function triggerPdfPrint() {
    document.getElementById('printArea').innerHTML = buildPrintHtml();
    window.print();
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindEvents() {
    document.getElementById('appTitle').addEventListener('click', () => {
      const next = prompt('Название трекера:', state.config.appTitle);
      if (next && next.trim()) {
        state.config.appTitle = next.trim();
        saveState();
        render();
      }
    });

    document.getElementById('batchSelect').addEventListener('change', (e) => {
      state.activeBatchId = e.target.value;
      saveState();
      render();
    });

    document.getElementById('btnNewBatch').addEventListener('click', () => {
      const num = state.batches.length + 1;
      const newBatch = createDefaultBatch(`Партия #${num}`, 50000);
      state.batches.unshift(newBatch);
      state.activeBatchId = newBatch.id;
      saveState();
      render();
      showToast('Создана новая партия');
    });

    document.getElementById('btnDeleteBatch').addEventListener('click', () => {
      if (state.batches.length <= 1) {
        showToast('Нельзя удалить единственную партию');
        return;
      }
      const batch = getActiveBatch();
      if (!confirm(`Удалить «${batch.name}» без возможности восстановления?`)) return;
      state.batches = state.batches.filter((b) => b.id !== batch.id);
      state.activeBatchId = state.batches[0].id;
      saveState();
      render();
      showToast('Партия удалена');
    });

    document.getElementById('batchNameInput').addEventListener('input', (e) => {
      const batch = getActiveBatch();
      batch.name = e.target.value;
      saveState();
      const opt = document.querySelector(`#batchSelect option[value="${batch.id}"]`);
      if (opt) opt.textContent = `${batch.name || 'Без названия'} (${batch.date || 'без даты'})`;
    });

    document.getElementById('batchDateInput').addEventListener('change', (e) => {
      const batch = getActiveBatch();
      batch.date = e.target.value;
      saveState();
      render();
    });

    document.getElementById('batchTotalQtyInput').addEventListener('input', (e) => {
      const batch = getActiveBatch();
      batch.totalQty = Math.max(0, parseInt(e.target.value, 10) || 0);
      saveState();
      render();
    });

    document.getElementById('minorLimitInput').addEventListener('input', (e) => {
      const batch = getActiveBatch();
      batch.minorLimit = Math.max(0, parseFloat(e.target.value) || 0);
      saveState();
      render();
    });

    document.getElementById('criticalLimitInput').addEventListener('input', (e) => {
      const batch = getActiveBatch();
      batch.criticalLimit = Math.max(0, parseFloat(e.target.value) || 0);
      saveState();
      render();
    });

    // Добавление SKU с мгновенной отрисовкой и прокруткой к новой позиции
    document.getElementById('btnAddSku').addEventListener('click', () => {
      const batch = getActiveBatch();
      if (!Array.isArray(batch.skus)) batch.skus = [];
      const idx = batch.skus.length + 1;
      const newSku = createDefaultSku(`SKU #${idx}`, 0, 0);
      batch.skus.push(newSku);
      saveState();
      render();
      showToast(`Добавлен SKU #${idx}`);
      const addedCard = document.querySelector(`.sku-card[data-sku-id="${newSku.id}"]`);
      if (addedCard) {
        addedCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    // Делегирование кликов и изменений в карточках SKU
    const skuContainer = document.getElementById('skuListContainer');

    skuContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const card = btn.closest('.sku-card');
      if (!card) return;

      const batch = getActiveBatch();
      const skuIndex = batch.skus.findIndex((s) => s.id === card.dataset.skuId);
      if (skuIndex === -1) return;
      const sku = batch.skus[skuIndex];
      const action = btn.dataset.action;

      if (action === 'delete-sku') {
        if (!confirm(`Удалить позицию «${sku.name}»?`)) return;
        batch.skus.splice(skuIndex, 1);
        saveState();
        render();
        return;
      }

      if (action === 'move-sku-up' && skuIndex > 0) {
        [batch.skus[skuIndex - 1], batch.skus[skuIndex]] = [batch.skus[skuIndex], batch.skus[skuIndex - 1]];
        saveState();
        render();
        return;
      }

      if (action === 'move-sku-down' && skuIndex < batch.skus.length - 1) {
        [batch.skus[skuIndex + 1], batch.skus[skuIndex]] = [batch.skus[skuIndex], batch.skus[skuIndex + 1]];
        saveState();
        render();
        return;
      }

      if (action === 'inc' || action === 'dec') {
        const defectEl = btn.closest('.defect-item');
        const defectId = defectEl.dataset.defectId;
        const current = Number(sku.counts[defectId]) || 0;
        sku.counts[defectId] = action === 'inc' ? current + 1 : Math.max(0, current - 1);
        saveState();
        render();
      }
    });

    skuContainer.addEventListener('change', (e) => {
      const input = e.target;
      const card = input.closest('.sku-card');
      if (!card) return;
      const batch = getActiveBatch();
      const sku = batch.skus.find((s) => s.id === card.dataset.skuId);
      if (!sku) return;

      if (input.dataset.field === 'name') {
        sku.name = input.value;
        saveState();
      } else if (input.dataset.field === 'batchQty') {
        sku.batchQty = Math.max(0, parseInt(input.value, 10) || 0);
        saveState();
        render();
      } else if (input.dataset.field === 'checkedQty') {
        sku.checkedQty = Math.max(0, parseInt(input.value, 10) || 0);
        saveState();
        render();
      } else if (input.dataset.action === 'set-count') {
        const defectId = input.closest('.defect-item').dataset.defectId;
        sku.counts[defectId] = Math.max(0, parseInt(input.value, 10) || 0);
        saveState();
        render();
      }
    });

    // Закрытие модальных окон
    document.querySelectorAll('.close-modal').forEach((btn) => {
      btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.add('hidden'));
    });

    // Открытие памятки ISO
    const openGuide = () => document.getElementById('guideModal').classList.remove('hidden');
    const btnGuideTop = document.getElementById('btnOpenGuide');
    const btnGuideInline = document.getElementById('btnInlineGuide');
    if (btnGuideTop) btnGuideTop.addEventListener('click', openGuide);
    if (btnGuideInline) btnGuideInline.addEventListener('click', openGuide);

    // Открытие конструктора
    document.getElementById('btnOpenSettings').addEventListener('click', () => {
      renderConstructor();
      document.getElementById('settingsModal').classList.remove('hidden');
    });

    document.getElementById('minorColTitleInput').addEventListener('input', (e) => {
      state.config.minorColumnTitle = e.target.value || 'Некритичный брак';
      document.getElementById('constructorMinorHeading').textContent = `Пункты: ${state.config.minorColumnTitle}`;
      saveState();
      render();
    });

    document.getElementById('criticalColTitleInput').addEventListener('input', (e) => {
      state.config.criticalColumnTitle = e.target.value || 'Критичный брак';
      document.getElementById('constructorCriticalHeading').textContent = `Пункты: ${state.config.criticalColumnTitle}`;
      saveState();
      render();
    });

    document.getElementById('btnAddMinorDefect').addEventListener('click', () => {
      state.config.minorDefects.push({ id: uid('min'), label: 'Новый некритичный дефект' });
      saveState();
      renderConstructor();
      render();
    });

    document.getElementById('btnAddCriticalDefect').addEventListener('click', () => {
      state.config.criticalDefects.push({ id: uid('crit'), label: 'Новый критичный дефект' });
      saveState();
      renderConstructor();
      render();
    });

    document.getElementById('settingsModal').addEventListener('input', (e) => {
      if (!e.target.classList.contains('defect-label-edit')) return;
      const cat = e.target.dataset.cat;
      const idx = Number(e.target.dataset.idx);
      const list = cat === 'minor' ? state.config.minorDefects : state.config.criticalDefects;
      if (list[idx]) {
        list[idx].label = e.target.value;
        saveState();
        render();
      }
    });

    document.getElementById('settingsModal').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-ed-action]');
      if (!btn) return;
      const cat = btn.dataset.cat;
      const idx = Number(btn.dataset.idx);
      const act = btn.dataset.edAction;
      const list = cat === 'minor' ? state.config.minorDefects : state.config.criticalDefects;

      if (act === 'up' && idx > 0) {
        [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
      } else if (act === 'down' && idx < list.length - 1) {
        [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
      } else if (act === 'del') {
        if (list.length <= 1) {
          showToast('Минимум 1 пункт в столбце');
          return;
        }
        list.splice(idx, 1);
      }
      saveState();
      renderConstructor();
      render();
    });

    document.getElementById('btnResetDefaults').addEventListener('click', () => {
      if (!confirm('Вернуть стандартный справочник дефектов?')) return;
      const def = getDefaultConfig();
      state.config.minorColumnTitle = def.minorColumnTitle;
      state.config.criticalColumnTitle = def.criticalColumnTitle;
      state.config.minorDefects = def.minorDefects;
      state.config.criticalDefects = def.criticalDefects;
      saveState();
      renderConstructor();
      render();
      showToast('Справочник сброшен');
    });

    // Открытие окна отчета и PDF
    document.getElementById('btnOpenReport').addEventListener('click', () => {
      document.getElementById('reportOutputText').value = generateShortReport();
      document.getElementById('reportModal').classList.remove('hidden');
    });

    document.getElementById('btnCopyReport').addEventListener('click', async () => {
      const text = document.getElementById('reportOutputText').value;
      try {
        await navigator.clipboard.writeText(text);
        showToast('Текст отчета скопирован');
      } catch (err) {
        const ta = document.getElementById('reportOutputText');
        ta.select();
        document.execCommand('copy');
        showToast('Текст отчета скопирован');
      }
    });

    const btnPrint = document.getElementById('btnPrintPdf');
    if (btnPrint) {
      btnPrint.addEventListener('click', triggerPdfPrint);
    }

    // Окно экспорта (Excel CSV и PDF-акт)
    document.getElementById('btnOpenBackup').addEventListener('click', () => {
      document.getElementById('backupModal').classList.remove('hidden');
    });

    const btnCsv = document.getElementById('btnExportCsv');
    if (btnCsv) {
      btnCsv.addEventListener('click', exportBatchToCsv);
    }

    const btnPdfDirect = document.getElementById('btnExportPdfDirect');
    if (btnPdfDirect) {
      btnPdfDirect.addEventListener('click', () => {
        document.getElementById('backupModal').classList.add('hidden');
        triggerPdfPrint();
      });
    }

    function updateOnlineStatus() {
      const pill = document.getElementById('offlineStatus');
      if (!pill) return;
      if (navigator.onLine) {
        pill.textContent = 'ONLINE · КЭШ ГОТОВ';
        pill.className = 'status-pill online';
      } else {
        pill.textContent = 'OFFLINE РЕЖИМ';
        pill.className = 'status-pill offline';
      }
    }
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    updateOnlineStatus();
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW failed:', err));
    });
  }

  bindEvents();
  render();
})();
