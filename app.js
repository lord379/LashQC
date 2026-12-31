(() => {
  'use strict';

  const STORAGE_KEY = 'lash_qc_inspector_state_v1';

  // Таблица выборки ISO 2859-1 (ANSI/ASQ Z1.4), Общий уровень инспекции II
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
    return {
      id: uid('sku'),
      name,
      batchQty,
      checkedQty,
      counts: {}
    };
  }

  function createDefaultBatch(name = 'Партия #1 — Пинду', totalQty = 50000) {
    return {
      id: uid('batch'),
      name,
      date: getTodayISO(),
      totalQty,
      skus: [
        createDefaultSku('Ресницы C 0.10 10mm', 25000, 250),
        createDefaultSku('Ресницы D 0.07 MIX 7-13', 25000, 250)
      ]
    };
  }

  function createInitialState() {
    const firstBatch = createDefaultBatch();
    return {
      config: getDefaultConfig(),
      activeBatchId: firstBatch.id,
      batches: [firstBatch]
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.batches) || !parsed.config) {
        return createInitialState();
      }
      if (parsed.batches.length === 0) {
        const b = createDefaultBatch();
        parsed.batches.push(b);
        parsed.activeBatchId = b.id;
      }
      return parsed;
    } catch (e) {
      console.error('Ошибка чтения localStorage:', e);
      return createInitialState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('Ошибка сохранения в память телефона');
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

  function formatPercent(part, whole) {
    if (!whole || whole <= 0) return '0.0%';
    return ((part / whole) * 100).toFixed(1) + '%';
  }

  function estimateBatchDefects(defectCount, checkedQty, totalQty) {
    if (!checkedQty || checkedQty <= 0 || !totalQty || totalQty <= 0) return 0;
    return Math.round((defectCount / checkedQty) * totalQty);
  }

  function getSkuTotals(sku) {
    let minor = 0;
    let critical = 0;
    state.config.minorDefects.forEach((d) => {
      minor += Number(sku.counts[d.id]) || 0;
    });
    state.config.criticalDefects.forEach((d) => {
      critical += Number(sku.counts[d.id]) || 0;
    });
    return { minor, critical };
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.classList.add('hidden');
    }, 2400);
  }
  // --- Рендер главного экрана ---
  function render() {
    const batch = getActiveBatch();
    if (!batch) return;

    document.getElementById('appTitle').textContent = state.config.appTitle;
    document.getElementById('summaryMinorLabel').textContent = state.config.minorColumnTitle;
    document.getElementById('summaryCriticalLabel').textContent = state.config.criticalColumnTitle;

    // Селектор партий
    const batchSelect = document.getElementById('batchSelect');
    batchSelect.innerHTML = '';
    state.batches.forEach((b) => {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = `${b.name || 'Без названия'} (${b.date || 'без даты'})`;
      if (b.id === batch.id) opt.selected = true;
      batchSelect.appendChild(opt);
    });

    // Поля партии
    document.getElementById('batchNameInput').value = batch.name || '';
    document.getElementById('batchDateInput').value = batch.date || getTodayISO();
    document.getElementById('batchTotalQtyInput').value = batch.totalQty || '';

    // Расчет ISO 2859-1 (AQL Level II)
    const aql = calculateISO2859(batch.totalQty);
    document.getElementById('aqlSampleText').textContent =
      aql.sample > 0 ? `${aql.sample.toLocaleString('ru-RU')} шт.` : 'Введите объем партии';
    document.getElementById('aqlCodeBadge').textContent = `Код ${aql.code}`;

    const skuCount = batch.skus.length;
    document.getElementById('destructiveTestText').textContent =
      skuCount > 0
        ? `1–3 шт. на SKU (итого ${skuCount}–${skuCount * 3} шт. на партию)`
        : '1–3 шт. на каждый SKU';

    // Подсчет итогов по всем SKU в партии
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

    document.getElementById('batchCheckedTotal').textContent = sumChecked.toLocaleString('ru-RU');
    document.getElementById('batchCheckedHint').textContent = `из ${aql.sample.toLocaleString('ru-RU')} по норме`;

    document.getElementById('batchMinorTotal').textContent = sumMinor.toLocaleString('ru-RU');
    document.getElementById('batchMinorPct').textContent =
      `${formatPercent(sumMinor, sumChecked)} выб. / ~${estMinorBatch.toLocaleString('ru-RU')} шт. парт.`;

    document.getElementById('batchCriticalTotal').textContent = sumCritical.toLocaleString('ru-RU');
    document.getElementById('batchCriticalPct').textContent =
      `${formatPercent(sumCritical, sumChecked)} выб. / ~${estCriticalBatch.toLocaleString('ru-RU')} шт. парт.`;

    renderSkuList(batch);
  }

  function renderSkuList(batch) {
    const container = document.getElementById('skuListContainer');
    container.innerHTML = '';

    if (batch.skus.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <p>В этой партии пока нет ни одного SKU.</p>
          <p style="margin-top:6px;font-size:13px;">Нажмите <strong>«+ Добавить SKU»</strong>, чтобы начать проверку.</p>
        </div>
      `;
      return;
    }

    batch.skus.forEach((sku, idx) => {
      const totals = getSkuTotals(sku);
      const skuChecked = Number(sku.checkedQty) || 0;
      const skuBatch = Number(sku.batchQty) || 0;
      const skuAql = calculateISO2859(skuBatch);

      const estSkuMinor = estimateBatchDefects(totals.minor, skuChecked, skuBatch);
      const estSkuCritical = estimateBatchDefects(totals.critical, skuChecked, skuBatch);

      const card = document.createElement('article');
      card.className = 'sku-card';
      card.dataset.skuId = sku.id;

      card.innerHTML = `
        <div class="sku-header">
          <div class="sku-title-row">
            <input type="text" class="sku-name-input" data-field="name" value="${escapeHtml(sku.name)}" placeholder="Название SKU / Артикул" />
            <div class="sku-order-btns">
              <button class="mini-icon-btn" data-action="move-sku-up" ${idx === 0 ? 'disabled' : ''} title="Выше">↑</button>
              <button class="mini-icon-btn" data-action="move-sku-down" ${idx === batch.skus.length - 1 ? 'disabled' : ''} title="Ниже">↓</button>
              <button class="mini-icon-btn danger" data-action="delete-sku" title="Удалить SKU">✕</button>
            </div>
          </div>
          <div class="sku-numbers-grid">
            <div class="sku-num-field">
              <label>В партии (шт.)</label>
              <input type="number" inputmode="numeric" min="0" data-field="batchQty" value="${sku.batchQty || ''}" placeholder="0" />
            </div>
            <div class="sku-num-field">
              <label>Проверено (шт.)</label>
              <input type="number" inputmode="numeric" min="0" data-field="checkedQty" value="${sku.checkedQty || ''}" placeholder="0" />
            </div>
            <div class="sku-num-field">
              <label>Норма AQL II</label>
              <input type="text" readonly value="${skuAql.sample} шт." tabindex="-1" style="background:#f1f5f9;color:#0369a1;" />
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
          <div class="sku-total-pill minor">
            <span>${escapeHtml(state.config.minorColumnTitle)}:</span>
            <strong>${totals.minor} шт. (${formatPercent(totals.minor, skuChecked)})</strong>
            <span>На партию SKU: ~${estSkuMinor} шт.</span>
          </div>
          <div class="sku-total-pill critical">
            <span>${escapeHtml(state.config.criticalColumnTitle)}:</span>
            <strong>${totals.critical} шт. (${formatPercent(totals.critical, skuChecked)})</strong>
            <span>На партию SKU: ~${estSkuCritical} шт.</span>
          </div>
        </div>
      `;

      container.appendChild(card);
    });
  }

  function renderDefectControl(sku, defect, type) {
    const val = Number(sku.counts[defect.id]) || 0;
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

  // --- Конструктор справочника дефектов ---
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

  // --- Генерация краткого отчета ---
  function generateShortReport() {
    const batch = getActiveBatch();
    if (!batch) return '';

    const aql = calculateISO2859(batch.totalQty);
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

      const minorDetails = state.config.minorDefects
        .filter((d) => (Number(sku.counts[d.id]) || 0) > 0)
        .map((d) => `   · ${d.label}: ${sku.counts[d.id]} шт.`)
        .join('\n');

      const critDetails = state.config.criticalDefects
        .filter((d) => (Number(sku.counts[d.id]) || 0) > 0)
        .map((d) => `   · ${d.label}: ${sku.counts[d.id]} шт.`)
        .join('\n');

      let block = `${i + 1}. ${sku.name || 'Без названия'}\n`;
      block += `   Партия SKU: ${bQty.toLocaleString('ru-RU')} шт. | Проверено: ${checked.toLocaleString('ru-RU')} шт.\n`;
      block += `   ${state.config.minorColumnTitle}: ${t.minor} шт. (${formatPercent(t.minor, checked)})\n`;
      if (minorDetails) block += `${minorDetails}\n`;
      block += `   ${state.config.criticalColumnTitle}: ${t.critical} шт. (${formatPercent(t.critical, checked)})`;
      if (critDetails) block += `\n${critDetails}`;
      return block;
    });

    const batchQty = Number(batch.totalQty) || 0;
    const estMinor = estimateBatchDefects(totalMinor, totalChecked, batchQty);
    const estCrit = estimateBatchDefects(totalCritical, totalChecked, batchQty);

    const lines = [
      `ОТЧЕТ ИНСПЕКЦИИ КАЧЕСТВА (QC)`,
      `Дата: ${batch.date || getTodayISO()}`,
      `Партия: ${batch.name || 'Без названия'}`,
      `Объем партии: ${batchQty.toLocaleString('ru-RU')} шт. (Норма ISO 2859-1 II: ${aql.sample} шт., Код ${aql.code})`,
      `Всего SKU: ${batch.skus.length} | Фактически проверено: ${totalChecked.toLocaleString('ru-RU')} шт.`,
      `----------------------------------------`,
      `ИТОГО ПО ПАРТИИ:`,
      `• ${state.config.minorColumnTitle}: ${totalMinor} шт. (${formatPercent(totalMinor, totalChecked)} от выборки | ~${estMinor.toLocaleString('ru-RU')} шт. на партию)`,
      `• ${state.config.criticalColumnTitle}: ${totalCritical} шт. (${formatPercent(totalCritical, totalChecked)} от выборки | ~${estCrit.toLocaleString('ru-RU')} шт. на партию)`,
      `----------------------------------------`,
      `ДЕТАЛИЗАЦИЯ ПО SKU:`,
      skuLines.length > 0 ? skuLines.join('\n\n') : 'Нет добавленных SKU.'
    ];

    return lines.join('\n');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Обработчики событий ---
  function bindEvents() {
    // Переименование заголовка приложения по клику
    document.getElementById('appTitle').addEventListener('click', () => {
      const next = prompt('Название трекера:', state.config.appTitle);
      if (next && next.trim()) {
        state.config.appTitle = next.trim();
        saveState();
        render();
      }
    });

    // Смена партии
    document.getElementById('batchSelect').addEventListener('change', (e) => {
      state.activeBatchId = e.target.value;
      saveState();
      render();
    });

    // Новая партия
    document.getElementById('btnNewBatch').addEventListener('click', () => {
      const num = state.batches.length + 1;
      const newBatch = createDefaultBatch(`Партия #${num}`, 50000);
      state.batches.unshift(newBatch);
      state.activeBatchId = newBatch.id;
      saveState();
      render();
      showToast('Создана новая партия');
    });

    // Удаление партии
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

    // Поля текущей партии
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

    // Добавление SKU
    document.getElementById('btnAddSku').addEventListener('click', () => {
      const batch = getActiveBatch();
      const idx = batch.skus.length + 1;
      batch.skus.push(createDefaultSku(`SKU #${idx}`, 0, 0));
      saveState();
      render();
      showToast('Добавлен новый SKU');
    });

    // Делегирование событий внутри списка SKU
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

    // Модальные окна
    document.querySelectorAll('.close-modal').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.close).classList.add('hidden');
      });
    });

    // Открыть конструктор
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
          showToast('В столбце должен остаться минимум 1 пункт');
          return;
        }
        list.splice(idx, 1);
      }
      saveState();
      renderConstructor();
      render();
    });

    document.getElementById('btnResetDefaults').addEventListener('click', () => {
      if (!confirm('Вернуть стандартный список дефектов и заголовки? Цифры в партиях сохранятся.')) return;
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

    // Краткий отчет
    document.getElementById('btnOpenReport').addEventListener('click', () => {
      document.getElementById('reportOutputText').value = generateShortReport();
      document.getElementById('reportModal').classList.remove('hidden');
    });

    document.getElementById('btnCopyReport').addEventListener('click', async () => {
      const text = document.getElementById('reportOutputText').value;
      try {
        await navigator.clipboard.writeText(text);
        showToast('Отчет скопирован в буфер');
      } catch (err) {
        const ta = document.getElementById('reportOutputText');
        ta.select();
        document.execCommand('copy');
        showToast('Отчет скопирован');
      }
    });

    // Резервное копирование JSON
    document.getElementById('btnOpenBackup').addEventListener('click', () => {
      document.getElementById('backupModal').classList.remove('hidden');
    });

    document.getElementById('btnExportJson').addEventListener('click', () => {
      const dataStr = JSON.stringify(state, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lash-qc-backup-${getTodayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Резервная копия скачана');
    });

    document.getElementById('importJsonInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const imported = JSON.parse(ev.target.result);
          if (!imported || !Array.isArray(imported.batches) || !imported.config) {
            throw new Error('Неверный формат файла');
          }
          state = imported;
          saveState();
          render();
          document.getElementById('backupModal').classList.add('hidden');
          showToast('База успешно восстановлена');
        } catch (err) {
          alert('Не удалось прочитать файл резервной копии: ' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Индикатор сети
    function updateOnlineStatus() {
      const pill = document.getElementById('offlineStatus');
      if (navigator.onLine) {
        pill.textContent = 'Online · Кэш готов';
        pill.className = 'status-pill online';
      } else {
        pill.textContent = 'Offline режим';
        pill.className = 'status-pill offline';
      }
    }
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    updateOnlineStatus();
  }

  // --- Регистрация Service Worker ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('SW registration failed:', err);
      });
    });
  }

  // Инициализация
  bindEvents();
  render();
})();
