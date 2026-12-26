(() => {
  'use strict';

  const STORAGE_KEY = 'lunascepat_state_v1';
  const MAX_MONTHS = 600;
  const EPSILON = 0.01;
  const SLIDER_DEFAULT_MAX = 10000000;

  const SAMPLE_DEBTS = [
    {
      id: 'sample-1',
      name: 'PayLater Belanja',
      balance: 2400000,
      minPayment: 300000,
      annualRate: 24
    },
    {
      id: 'sample-2',
      name: 'Kartu Kredit Bank',
      balance: 8500000,
      minPayment: 450000,
      annualRate: 21
    },
    {
      id: 'sample-3',
      name: 'Cicilan Motor',
      balance: 6000000,
      minPayment: 650000,
      annualRate: 12
    }
  ];

  const currencyFormatter = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });

  /**
   * @typedef {Object} DebtItem
   * @property {string} id
   * @property {string} name
   * @property {number} balance
   * @property {number} minPayment
   * @property {number} annualRate
   */

  /** @type {{ debts: DebtItem[], extraMonthly: number, lumpSumAmount: number, lumpSumMonth: number }} */
  let state = {
    debts: [],
    extraMonthly: 0,
    lumpSumAmount: 0,
    lumpSumMonth: 1
  };

  let estimatorState = {
    targetMonths: 12,
    strategy: 'avalanche'
  };

  let lastComparison = null;
  let lastSimSignature = '';
  let lastEstimatorSignature = '';
  let feedbackTimer = null;

  /**
   * Safe DOM element getter.
   * @param {string} id
   * @returns {HTMLElement | null}
   */
  function getEl(id) {
    return document.getElementById(id);
  }

  /**
   * Safely set textContent on an element if it exists.
   * @param {string} id
   * @param {string} text
   */
  function setText(id, text) {
    const el = getEl(id);
    if (el) {
      el.textContent = text;
    }
  }

  /**
   * Safely toggle the hidden attribute on an element.
   * @param {string} id
   * @param {boolean} isHidden
   */
  function setHidden(id, isHidden) {
    const el = getEl(id);
    if (el) {
      el.hidden = Boolean(isHidden);
    }
  }

  /**
   * Format number as Indonesian Rupiah.
   * @param {number} value
   * @returns {string}
   */
  function formatRupiah(value) {
    const safeVal = Number.isFinite(value) ? Math.round(value) : 0;
    return currencyFormatter.format(safeVal);
  }

  /**
   * Format months into years and months string.
   * @param {number} totalMonths
   * @returns {string}
   */
  function formatDuration(totalMonths) {
    if (!Number.isFinite(totalMonths) || totalMonths <= 0) {
      return '0 bulan';
    }
    const years = Math.floor(totalMonths / 12);
    const months = totalMonths % 12;
    const parts = [];
    if (years > 0) {
      parts.push(`${years} tahun`);
    }
    if (months > 0) {
      parts.push(`${months} bulan`);
    }
    const readable = parts.join(' ');
    return years > 0 ? `${readable} (${totalMonths} bulan)` : readable;
  }

  /**
   * Generate a unique ID for debt items.
   * @returns {string}
   */
  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `debt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * Compute initial monthly interest for a debt item.
   * @param {DebtItem} debt
   * @returns {number}
   */
  function getInitialMonthlyInterest(debt) {
    if (!debt || !Number.isFinite(debt.balance) || !Number.isFinite(debt.annualRate)) {
      return 0;
    }
    if (debt.balance <= 0 || debt.annualRate <= 0) {
      return 0;
    }
    return debt.balance * (debt.annualRate / 100 / 12);
  }

  /**
   * Check whether a debt's minimum payment is less than or equal to its initial monthly interest.
   * @param {DebtItem} debt
   * @returns {boolean}
   */
  function isMinimumTooLow(debt) {
    const monthlyInterest = getInitialMonthlyInterest(debt);
    return monthlyInterest > 0 && debt.minPayment <= monthlyInterest;
  }

  /**
   * Validate and sanitize a single debt item object.
   * @param {unknown} raw
   * @returns {DebtItem | null}
   */
  function sanitizeDebt(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const balance = Number(raw.balance);
    const minPayment = Number(raw.minPayment);
    const annualRate = raw.annualRate === undefined || raw.annualRate === '' ? 0 : Number(raw.annualRate);

    if (
      !name ||
      !Number.isFinite(balance) ||
      balance <= 0 ||
      !Number.isFinite(minPayment) ||
      minPayment <= 0 ||
      !Number.isFinite(annualRate) ||
      annualRate < 0
    ) {
      return null;
    }

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createId(),
      name: name.slice(0, 80),
      balance: Math.round(balance),
      minPayment: Math.round(minPayment),
      annualRate: Math.min(500, Math.round(annualRate * 100) / 100)
    };
  }

  /**
   * Validate and sanitize entire state payload.
   * @param {unknown} raw
   * @returns {{ debts: DebtItem[], extraMonthly: number, lumpSumAmount: number, lumpSumMonth: number } | null}
   */
  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    if (!Array.isArray(raw.debts)) {
      return null;
    }
    const debts = raw.debts.map(sanitizeDebt).filter(Boolean);
    const rawExtra = Number(raw.extraMonthly);
    const extraMonthly = Number.isFinite(rawExtra) && rawExtra >= 0 ? Math.round(rawExtra) : 0;

    const rawLumpAmount = Number(raw.lumpSumAmount);
    const lumpSumAmount = Number.isFinite(rawLumpAmount) && rawLumpAmount >= 0 ? Math.round(rawLumpAmount) : 0;

    const rawLumpMonth = Number(raw.lumpSumMonth);
    const lumpSumMonth =
      Number.isFinite(rawLumpMonth) && rawLumpMonth >= 1 && rawLumpMonth <= MAX_MONTHS
        ? Math.floor(rawLumpMonth)
        : 1;

    return { debts, extraMonthly, lumpSumAmount, lumpSumMonth };
  }

  /**
   * Save state to localStorage safely.
   */
  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage quota / private mode errors safely
    }
  }

  /**
   * Load state from localStorage safely.
   * @returns {{ debts: DebtItem[], extraMonthly: number, lumpSumAmount: number, lumpSumMonth: number } | null}
   */
  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw);
      return sanitizeState(parsed);
    } catch (_err) {
      return null;
    }
  }

  /**
   * Encode JSON object to UTF-8 safe Base64 string.
   * @param {unknown} data
   * @returns {string}
   */
  function encodeBase64Utf8(data) {
    const json = JSON.stringify(data);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /**
   * Decode UTF-8 safe Base64 string back to JSON object.
   * @param {string} encoded
   * @returns {unknown}
   */
  function decodeBase64Utf8(encoded) {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  }

  /**
   * Try loading state from URL hash (#data=...).
   * @returns {{ debts: DebtItem[], extraMonthly: number, lumpSumAmount: number, lumpSumMonth: number } | null}
   */
  function loadFromUrlHash() {
    try {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#data=')) {
        return null;
      }
      const encoded = hash.slice(6).trim();
      if (!encoded) {
        return null;
      }
      const decoded = decodeBase64Utf8(encoded);
      return sanitizeState(decoded);
    } catch (_err) {
      return null;
    }
  }

  /**
   * Run monthly debt payoff simulation for a given strategy.
   * @param {DebtItem[]} debts
   * @param {number} extraMonthly
   * @param {'snowball' | 'avalanche' | 'custom'} strategy
   * @param {{ lumpSumAmount?: number, lumpSumMonth?: number }} [options]
   */
  function simulateStrategy(debts, extraMonthly, strategy, options = {}) {
    const items = debts
      .map((d, index) => ({
        id: d.id,
        name: d.name,
        balance: Number.isFinite(d.balance) && d.balance > 0 ? d.balance : 0,
        minPayment: Number.isFinite(d.minPayment) && d.minPayment > 0 ? d.minPayment : 0,
        annualRate: Number.isFinite(d.annualRate) && d.annualRate >= 0 ? d.annualRate : 0,
        index,
        paidOff: false
      }))
      .filter((d) => d.balance > EPSILON && d.minPayment > EPSILON);

    if (items.length === 0) {
      return {
        months: 0,
        totalInterest: 0,
        totalPaid: 0,
        paidOffOrder: [],
        stalled: false
      };
    }

    const initialTotalMin = items.reduce((sum, item) => sum + item.minPayment, 0);
    const safeExtra = Number.isFinite(extraMonthly) && extraMonthly > 0 ? extraMonthly : 0;
    const totalBudget = initialTotalMin + safeExtra;

    const lumpSumAmount =
      Number.isFinite(options.lumpSumAmount) && options.lumpSumAmount > 0 ? options.lumpSumAmount : 0;
    const lumpSumMonth =
      Number.isFinite(options.lumpSumMonth) && options.lumpSumMonth >= 1
        ? Math.floor(options.lumpSumMonth)
        : 1;

    let totalInterest = 0;
    let totalPaid = 0;
    let months = 0;
    const paidOffOrder = [];

    const sortByStrategy = (a, b) => {
      if (strategy === 'custom') {
        return a.index - b.index;
      }
      if (strategy === 'snowball') {
        if (Math.abs(a.balance - b.balance) > EPSILON) {
          return a.balance - b.balance;
        }
        if (a.annualRate !== b.annualRate) {
          return b.annualRate - a.annualRate;
        }
        return a.index - b.index;
      }
      // Avalanche: highest APR first
      if (a.annualRate !== b.annualRate) {
        return b.annualRate - a.annualRate;
      }
      if (Math.abs(a.balance - b.balance) > EPSILON) {
        return a.balance - b.balance;
      }
      return a.index - b.index;
    };

    while (months < MAX_MONTHS) {
      const activeDebts = items.filter((item) => item.balance > EPSILON);
      if (activeDebts.length === 0) {
        break;
      }

      months += 1;

      // 1. Accrue monthly interest (APR / 12)
      for (const item of activeDebts) {
        const monthlyRate = item.annualRate > 0 ? item.annualRate / 100 / 12 : 0;
        const interest = item.balance * monthlyRate;
        if (Number.isFinite(interest) && interest > 0) {
          item.balance += interest;
          totalInterest += interest;
        }
      }

      // 2. Pay minimum required for each active debt
      let paidThisMonth = 0;
      for (const item of activeDebts) {
        const pay = Math.min(item.balance, item.minPayment);
        item.balance -= pay;
        paidThisMonth += pay;
        totalPaid += pay;
      }

      // 3. Allocate extra payment + rolled-over minimum payments + optional one-time lump sum
      const monthLumpSum = lumpSumAmount > 0 && months === lumpSumMonth ? lumpSumAmount : 0;
      let availablePool = Math.max(0, totalBudget - paidThisMonth) + monthLumpSum;

      const remainingActive = activeDebts
        .filter((item) => item.balance > EPSILON)
        .sort(sortByStrategy);

      for (const item of remainingActive) {
        if (availablePool <= EPSILON) {
          break;
        }
        const extraPay = Math.min(item.balance, availablePool);
        item.balance -= extraPay;
        availablePool -= extraPay;
        totalPaid += extraPay;
      }

      // 4. Mark any debts settled in this month
      const newlyPaid = activeDebts
        .filter((item) => !item.paidOff && item.balance <= EPSILON)
        .sort(sortByStrategy);

      for (const item of newlyPaid) {
        item.balance = 0;
        item.paidOff = true;
        paidOffOrder.push({ name: item.name, month: months });
      }
    }

    const stillRemaining = items
      .filter((item) => item.balance > EPSILON)
      .sort(sortByStrategy);

    const stalled = stillRemaining.length > 0;
    for (const item of stillRemaining) {
      paidOffOrder.push({ name: item.name, month: null });
    }

    return {
      months,
      totalInterest,
      totalPaid,
      paidOffOrder,
      stalled
    };
  }

  /**
   * Reverse Estimator: find minimum extra monthly payment needed to finish within targetMonths.
   * Uses binary search over [0, upperBound].
   * @param {DebtItem[]} debts
   * @param {number} targetMonths
   * @param {'snowball' | 'avalanche' | 'custom'} strategy
   * @param {{ lumpSumAmount: number, lumpSumMonth: number }} options
   */
  function estimateExtraForTarget(debts, targetMonths, strategy, options) {
    if (!debts || debts.length === 0 || !Number.isFinite(targetMonths) || targetMonths < 1) {
      return null;
    }

    const safeTarget = Math.min(MAX_MONTHS, Math.max(1, Math.floor(targetMonths)));
    const baseRun = simulateStrategy(debts, 0, strategy, options);

    if (!baseRun.stalled && baseRun.months <= safeTarget) {
      return {
        neededExtra: 0,
        estimatedMonths: baseRun.months,
        alreadyAchieved: true
      };
    }

    const totalBalance = debts.reduce((sum, d) => sum + d.balance, 0);
    // Worst-case upper bound covering principal + high interest over 1 month
    let low = 0;
    let high = Math.max(100000, Math.ceil(totalBalance * 1.5));
    let bestExtra = high;
    let bestMonths = 1;

    for (let i = 0; i < 34; i += 1) {
      const mid = Math.floor((low + high) / 2);
      const sim = simulateStrategy(debts, mid, strategy, options);
      if (!sim.stalled && sim.months <= safeTarget) {
        bestExtra = mid;
        bestMonths = sim.months;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }

    // Round up to nearest Rp 10.000 for clean practical budgeting
    const roundedExtra = Math.ceil(bestExtra / 10000) * 10000;
    const verifyRun = simulateStrategy(debts, roundedExtra, strategy, options);

    return {
      neededExtra: roundedExtra,
      estimatedMonths: verifyRun.stalled ? bestMonths : verifyRun.months,
      alreadyAchieved: false
    };
  }

  /**
   * Show temporary non-blocking status feedback message.
   * @param {string} message
   * @param {boolean} [isError]
   */
  function showFeedback(message, isError = false) {
    const el = getEl('share-feedback');
    if (!el) {
      return;
    }
    el.textContent = message;
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = false;
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
    }
    feedbackTimer = setTimeout(() => {
      el.hidden = true;
    }, 3500);
  }

  /**
   * Show or clear form validation error.
   * @param {string} message
   */
  function setFormError(message) {
    const el = getEl('form-error');
    if (!el) {
      return;
    }
    if (!message) {
      el.textContent = '';
      el.hidden = true;
    } else {
      el.textContent = message;
      el.hidden = false;
    }
  }

  /**
   * Reset the debt form back to "add" mode.
   */
  function resetForm() {
    const form = getEl('debt-form');
    if (form && typeof form.reset === 'function') {
      form.reset();
    }
    const idInput = getEl('debt-id');
    if (idInput) {
      idInput.value = '';
    }
    const interestInput = getEl('debt-interest');
    if (interestInput) {
      interestInput.value = '0';
    }
    setText('form-heading', 'Tambah Kewajiban / Cicilan');
    setText('btn-submit-debt', 'Tambah Kewajiban');
    setHidden('btn-cancel-edit', true);
    setFormError('');
  }

  /**
   * Populate the form to edit an existing debt item.
   * @param {string} id
   */
  function startEditDebt(id) {
    const item = state.debts.find((d) => d.id === id);
    if (!item) {
      return;
    }
    const idInput = getEl('debt-id');
    const nameInput = getEl('debt-name');
    const balanceInput = getEl('debt-balance');
    const minInput = getEl('debt-min-payment');
    const interestInput = getEl('debt-interest');

    if (idInput) idInput.value = item.id;
    if (nameInput) nameInput.value = item.name;
    if (balanceInput) balanceInput.value = String(item.balance);
    if (minInput) minInput.value = String(item.minPayment);
    if (interestInput) interestInput.value = String(item.annualRate);

    setText('form-heading', 'Edit Kewajiban / Cicilan');
    setText('btn-submit-debt', 'Simpan Perubahan');
    setHidden('btn-cancel-edit', false);
    setFormError('');

    if (nameInput && typeof nameInput.focus === 'function') {
      nameInput.focus();
    }
  }

  /**
   * Move a debt item up or down in custom priority order.
   * @param {number} index
   * @param {-1 | 1} direction
   */
  function moveDebt(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= state.debts.length) {
      return;
    }
    const copy = [...state.debts];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    state.debts = copy;
    saveToStorage();
    renderDebtList();
    renderComparison();
    renderEstimator();
  }

  /**
   * Delete a debt item by ID.
   * @param {string} id
   */
  function deleteDebt(id) {
    const idInput = getEl('debt-id');
    if (idInput && idInput.value === id) {
      resetForm();
    }
    state.debts = state.debts.filter((d) => d.id !== id);
    saveToStorage();
    renderAll();
  }

  /**
   * Render summary strip and extra payment budget bar.
   */
  function renderSummary() {
    const totalBalance = state.debts.reduce((sum, d) => sum + d.balance, 0);
    const totalMin = state.debts.reduce((sum, d) => sum + d.minPayment, 0);
    const totalBudget = totalMin + state.extraMonthly;

    setText('stat-total-debt', formatRupiah(totalBalance));
    setText('stat-total-min', formatRupiah(totalMin));
    setText('stat-debt-count', `${state.debts.length} item`);
    setText('list-badge', String(state.debts.length));
    setText('total-monthly-budget', formatRupiah(totalBudget));
  }

  /**
   * Render the list of debt items safely using DOM APIs.
   */
  function renderDebtList() {
    const listEl = getEl('debt-list');
    if (!listEl) {
      return;
    }

    listEl.innerHTML = '';

    if (state.debts.length === 0) {
      setHidden('debt-list-empty', false);
      return;
    }

    setHidden('debt-list-empty', true);

    state.debts.forEach((debt, idx) => {
      const li = document.createElement('li');
      li.className = 'debt-item';

      const mainDiv = document.createElement('div');
      mainDiv.className = 'debt-item-main';

      const headerRow = document.createElement('div');
      headerRow.className = 'debt-item-header-row';

      const orderBadge = document.createElement('span');
      orderBadge.className = 'debt-order-num';
      orderBadge.textContent = `#${idx + 1}`;
      orderBadge.title = 'Urutan prioritas kustom';

      const title = document.createElement('h3');
      title.className = 'debt-item-title';
      title.textContent = debt.name;

      headerRow.append(orderBadge, title);

      const meta = document.createElement('div');
      meta.className = 'debt-item-meta';

      const balSpan = document.createElement('span');
      balSpan.innerHTML = 'Tagihan: <strong></strong>';
      balSpan.querySelector('strong').textContent = formatRupiah(debt.balance);

      const minSpan = document.createElement('span');
      minSpan.innerHTML = 'Min/bln: <strong></strong>';
      minSpan.querySelector('strong').textContent = formatRupiah(debt.minPayment);

      const rateSpan = document.createElement('span');
      rateSpan.innerHTML = 'Bunga: <strong></strong>';
      rateSpan.querySelector('strong').textContent = `${debt.annualRate}% APR`;

      meta.append(balSpan, minSpan, rateSpan);
      mainDiv.append(headerRow, meta);

      if (isMinimumTooLow(debt)) {
        const monthlyInterest = getInitialMonthlyInterest(debt);
        const warn = document.createElement('p');
        warn.className = 'debt-item-warning';
        warn.textContent = `Perhatian: Cicilan minimum <= bunga bulan pertama (${formatRupiah(monthlyInterest)}). Pokok berpotensi tidak berkurang tanpa bayar ekstra.`;
        mainDiv.appendChild(warn);
      }

      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'debt-item-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'btn btn-secondary btn-xs';
      upBtn.textContent = 'Naik';
      upBtn.disabled = idx === 0;
      upBtn.setAttribute('aria-label', `Naikkan prioritas ${debt.name}`);
      upBtn.addEventListener('click', () => moveDebt(idx, -1));

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'btn btn-secondary btn-xs';
      downBtn.textContent = 'Turun';
      downBtn.disabled = idx === state.debts.length - 1;
      downBtn.setAttribute('aria-label', `Turunkan prioritas ${debt.name}`);
      downBtn.addEventListener('click', () => moveDebt(idx, 1));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-xs';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => startEditDebt(debt.id));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger-outline btn-xs';
      deleteBtn.textContent = 'Hapus';
      deleteBtn.addEventListener('click', () => deleteDebt(debt.id));

      actionsDiv.append(upBtn, downBtn, editBtn, deleteBtn);
      li.append(mainDiv, actionsDiv);
      listEl.appendChild(li);
    });
  }

  /**
   * Render priority list for a strategy card.
   * @param {string} listId
   * @param {Array<{name: string, month: number | null}>} order
   */
  function renderPriorityOrder(listId, order) {
    const listEl = getEl(listId);
    if (!listEl) {
      return;
    }
    listEl.innerHTML = '';

    for (const entry of order) {
      const li = document.createElement('li');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = entry.name;

      const monthSpan = document.createElement('span');
      monthSpan.className = 'priority-month';
      monthSpan.textContent = entry.month !== null
        ? ` — Lunas bln ke-${entry.month}`
        : ` — Belum lunas (${MAX_MONTHS} bln)`;

      li.append(nameSpan, monthSpan);
      listEl.appendChild(li);
    }
  }

  /**
   * Build a deterministic signature for simulation inputs to avoid redundant work.
   * @returns {string}
   */
  function getSimulationSignature() {
    return JSON.stringify({
      debts: state.debts,
      extraMonthly: state.extraMonthly,
      lumpSumAmount: state.lumpSumAmount,
      lumpSumMonth: state.lumpSumMonth
    });
  }

  /**
   * Render Snowball, Avalanche, and Custom comparison results (memoized by signature).
   */
  function renderComparison() {
    const currentSig = getSimulationSignature();
    if (currentSig === lastSimSignature && state.debts.length > 0 && lastComparison) {
      return;
    }
    lastSimSignature = currentSig;

    if (state.debts.length === 0) {
      lastComparison = null;
      setHidden('comparison-empty', false);
      setHidden('comparison-results', true);
      setHidden('simulation-warning', true);
      return;
    }

    setHidden('comparison-empty', true);
    setHidden('comparison-results', false);

    const options = {
      lumpSumAmount: state.lumpSumAmount,
      lumpSumMonth: state.lumpSumMonth
    };

    const snowball = simulateStrategy(state.debts, state.extraMonthly, 'snowball', options);
    const avalanche = simulateStrategy(state.debts, state.extraMonthly, 'avalanche', options);
    const custom = simulateStrategy(state.debts, state.extraMonthly, 'custom', options);
    lastComparison = { snowball, avalanche, custom };

    const lowMinItems = state.debts.filter(isMinimumTooLow);
    const warningEl = getEl('simulation-warning');
    if (warningEl) {
      const warnings = [];
      if (lowMinItems.length > 0) {
        const names = lowMinItems.map((d) => d.name).join(', ');
        warnings.push(
          `Cicilan minimum pada [${names}] lebih kecil atau sama dengan bunga bulanan awalnya sehingga pokok berpotensi macet tanpa dana ekstra.`
        );
      }
      if (snowball.stalled || avalanche.stalled || custom.stalled) {
        warnings.push(
          `Simulasi mencapai batas maksimum ${MAX_MONTHS} bulan (50 tahun) dan belum semua kewajiban lunas. Naikkan dana ekstra bulanan.`
        );
      }

      if (warnings.length > 0) {
        warningEl.textContent = `Peringatan: ${warnings.join(' ')}`;
        warningEl.hidden = false;
      } else {
        warningEl.hidden = true;
      }
    }

    const bindStrategyCard = (prefix, result) => {
      setText(
        `${prefix}-duration`,
        result.stalled ? `> ${MAX_MONTHS} bulan (Belum lunas)` : formatDuration(result.months)
      );
      setText(`${prefix}-interest`, formatRupiah(result.totalInterest));
      setText(`${prefix}-total-paid`, formatRupiah(result.totalPaid));
      renderPriorityOrder(`${prefix}-order`, result.paidOffOrder);
    };

    bindStrategyCard('snowball', snowball);
    bindStrategyCard('avalanche', avalanche);
    bindStrategyCard('custom', custom);

    // Difference summary & winner badge
    const interestDiff = Math.round(snowball.totalInterest - avalanche.totalInterest);
    const monthDiff = snowball.months - avalanche.months;
    const diffBox = getEl('difference-summary');

    setHidden('snowball-badge', true);
    setHidden('avalanche-badge', true);
    setHidden('custom-badge', true);

    const completed = [
      { key: 'snowball', label: 'Snowball', res: snowball },
      { key: 'avalanche', label: 'Avalanche', res: avalanche },
      { key: 'custom', label: 'Kustom', res: custom }
    ].filter((x) => !x.res.stalled);

    if (completed.length > 0) {
      const minInterest = Math.min(...completed.map((x) => Math.round(x.res.totalInterest)));
      const minMonths = Math.min(...completed.map((x) => x.res.months));
      const allSame = completed.every(
        (x) => Math.round(x.res.totalInterest) === minInterest && x.res.months === minMonths
      );
      if (!allSame) {
        for (const item of completed) {
          if (Math.round(item.res.totalInterest) === minInterest) {
            setHidden(`${item.key}-badge`, false);
          }
        }
      }
    }

    if (diffBox) {
      diffBox.innerHTML = '';
      const strong = document.createElement('strong');
      const span = document.createElement('span');

      if (snowball.stalled && avalanche.stalled && custom.stalled) {
        strong.textContent = 'Simulasi belum lunas: ';
        span.textContent = 'Ketiga metode belum melunasi seluruh tagihan dalam 600 bulan. Tambahkan dana ekstra bulanan.';
      } else if (Math.abs(interestDiff) < 1 && monthDiff === 0 && Math.round(custom.totalInterest) === Math.round(avalanche.totalInterest)) {
        strong.textContent = 'Hasil Ketiga Metode Sama: ';
        span.textContent = 'Total bunga dan waktu lunas Snowball, Avalanche, & Kustom identik (misalnya semua bunga 0% atau urutan sama).';
      } else if (interestDiff > 0) {
        strong.textContent = 'Avalanche Lebih Hemat Bunga: ';
        const monthNote = monthDiff > 0 ? ` dan lebih cepat ${monthDiff} bulan` : '';
        span.textContent = `Avalanche menghemat sekitar ${formatRupiah(interestDiff)}${monthNote} dibanding Snowball.`;
      } else if (interestDiff < 0) {
        strong.textContent = 'Snowball Lebih Hemat Bunga: ';
        const monthNote = monthDiff < 0 ? ` dan lebih cepat ${Math.abs(monthDiff)} bulan` : '';
        span.textContent = `Snowball menghemat sekitar ${formatRupiah(Math.abs(interestDiff))}${monthNote} dibanding Avalanche.`;
      } else if (monthDiff > 0) {
        strong.textContent = 'Avalanche Lebih Cepat Lunas: ';
        span.textContent = `Avalanche lunas ${monthDiff} bulan lebih cepat dengan total bunga yang hampir sama.`;
      } else if (monthDiff < 0) {
        strong.textContent = 'Snowball Lebih Cepat Lunas: ';
        span.textContent = `Snowball lunas ${Math.abs(monthDiff)} bulan lebih cepat dengan total bunga yang hampir sama.`;
      } else {
        strong.textContent = 'Snowball & Avalanche Seimbang: ';
        span.textContent = `Keduanya lunas dalam ${formatDuration(avalanche.months)} dengan total bunga ${formatRupiah(avalanche.totalInterest)}.`;
      }

      if (state.lumpSumAmount > 0) {
        const lumpNote = document.createElement('span');
        lumpNote.textContent = ` (Termasuk bonus sekali waktu ${formatRupiah(state.lumpSumAmount)} di bulan ke-${state.lumpSumMonth}.)`;
        diffBox.append(strong, span, lumpNote);
      } else {
        diffBox.append(strong, span);
      }
    }
  }

  /**
   * Render Reverse Estimator (Target Waktu Lunas) with memoization.
   */
  function renderEstimator() {
    const estSig = JSON.stringify({
      debts: state.debts,
      lumpSumAmount: state.lumpSumAmount,
      lumpSumMonth: state.lumpSumMonth,
      targetMonths: estimatorState.targetMonths,
      strategy: estimatorState.strategy
    });

    if (estSig === lastEstimatorSignature) {
      return;
    }
    lastEstimatorSignature = estSig;

    const resultEl = getEl('estimator-result');
    if (!resultEl) {
      return;
    }

    // Highlight active preset button
    document.querySelectorAll('.target-preset-btn').forEach((btn) => {
      const m = Number(btn.getAttribute('data-months'));
      btn.classList.toggle('btn-active', m === estimatorState.targetMonths);
    });

    if (state.debts.length === 0) {
      resultEl.innerHTML = '<p class="helper-text">Tambahkan minimal 1 kewajiban untuk menghitung estimasi target.</p>';
      return;
    }

    const est = estimateExtraForTarget(
      state.debts,
      estimatorState.targetMonths,
      estimatorState.strategy,
      {
        lumpSumAmount: state.lumpSumAmount,
        lumpSumMonth: state.lumpSumMonth
      }
    );

    if (!est) {
      resultEl.innerHTML = '<p class="helper-text">Masukkan target durasi antara 1 hingga 600 bulan.</p>';
      return;
    }

    resultEl.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'estimator-highlight';

    const textWrap = document.createElement('div');
    const p = document.createElement('p');

    if (est.alreadyAchieved) {
      p.innerHTML = 'Tanpa dana ekstra pun sudah lunas dalam <strong></strong>.';
      p.querySelector('strong').textContent = formatDuration(est.estimatedMonths);
      textWrap.appendChild(p);
      wrap.appendChild(textWrap);
    } else {
      const label = document.createElement('div');
      label.textContent = `Estimasi ekstra per bulan untuk target ${estimatorState.targetMonths} bulan:`;
      const valueStrong = document.createElement('strong');
      valueStrong.textContent = `${formatRupiah(est.neededExtra)} / bln`;
      const subNote = document.createElement('div');
      subNote.className = 'field-hint';
      subNote.textContent = `Perkiraan lunas aktual: ${formatDuration(est.estimatedMonths)}`;

      textWrap.append(label, valueStrong, subNote);

      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'btn btn-primary btn-sm';
      applyBtn.textContent = 'Terapkan';
      applyBtn.addEventListener('click', () => {
        state.extraMonthly = est.neededExtra;
        saveToStorage();
        syncControls();
        renderSummary();
        renderComparison();
        showFeedback(`Dana ekstra diatur ke ${formatRupiah(est.neededExtra)}/bln sesuai target.`);
      });

      wrap.append(textWrap, applyBtn);
    }

    resultEl.appendChild(wrap);
  }

  /**
   * Sync extra payment, lump sum, and estimator inputs with current state.
   */
  function syncControls() {
    const inputEl = getEl('extra-amount-input');
    const sliderEl = getEl('extra-amount-slider');

    if (inputEl && Number(inputEl.value) !== state.extraMonthly) {
      inputEl.value = String(state.extraMonthly);
    }

    if (sliderEl) {
      const targetMax = Math.max(SLIDER_DEFAULT_MAX, state.extraMonthly);
      if (Number(sliderEl.max) !== targetMax) {
        sliderEl.max = String(targetMax);
      }
      sliderEl.value = String(state.extraMonthly);
    }

    const lumpAmountEl = getEl('lump-sum-amount');
    if (lumpAmountEl && Number(lumpAmountEl.value) !== state.lumpSumAmount) {
      lumpAmountEl.value = String(state.lumpSumAmount);
    }

    const lumpMonthEl = getEl('lump-sum-month');
    if (lumpMonthEl && Number(lumpMonthEl.value) !== state.lumpSumMonth) {
      lumpMonthEl.value = String(state.lumpSumMonth);
    }
  }

  /**
   * Re-render the entire UI.
   */
  function renderAll() {
    syncControls();
    renderSummary();
    renderDebtList();
    renderComparison();
    renderEstimator();
  }

  /**
   * Copy text to clipboard with fallback for older browsers.
   * @param {string} text
   * @returns {Promise<boolean>}
   */
  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fallback below
      }
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch (_err) {
      return false;
    }
  }

  /**
   * Build plain-text summary formatted for WhatsApp/notes.
   * @returns {string}
   */
  function buildTextSummary() {
    const totalBalance = state.debts.reduce((sum, d) => sum + d.balance, 0);
    const totalMin = state.debts.reduce((sum, d) => sum + d.minPayment, 0);
    const lines = [
      '*Ringkasan Simulasi LunasCepat*',
      `Jumlah Kewajiban: ${state.debts.length} item`,
      `Total Sisa Tagihan: ${formatRupiah(totalBalance)}`,
      `Cicilan Minimum/Bln: ${formatRupiah(totalMin)}`,
      `Bayar Ekstra/Bln: ${formatRupiah(state.extraMonthly)}`
    ];

    if (state.lumpSumAmount > 0) {
      lines.push(`Bonus Sekali Waktu: ${formatRupiah(state.lumpSumAmount)} (Bulan ke-${state.lumpSumMonth})`);
    }
    lines.push('');

    if (lastComparison) {
      const appendSection = (num, title, res) => {
        lines.push(`*${num}. ${title}*`);
        lines.push(`- Estimasi Lunas: ${res.stalled ? `> ${MAX_MONTHS} bulan` : formatDuration(res.months)}`);
        lines.push(`- Total Bunga/Biaya: ${formatRupiah(res.totalInterest)}`);
        lines.push(`- Total Dana Keluar: ${formatRupiah(res.totalPaid)}`);
        lines.push(`- Urutan: ${res.paidOffOrder.map((o, i) => `${i + 1}. ${o.name}`).join(', ')}`);
        lines.push('');
      };

      appendSection(1, 'Metode Snowball (Tagihan Terkecil)', lastComparison.snowball);
      appendSection(2, 'Metode Avalanche (Bunga Tertinggi)', lastComparison.avalanche);
      appendSection(3, 'Metode Kustom (Urutan Manual)', lastComparison.custom);
    }

    return lines.join('\n').trim();
  }

  /**
   * Handle debt form submission (add or edit).
   * @param {SubmitEvent} event
   */
  function handleFormSubmit(event) {
    event.preventDefault();

    const idInput = getEl('debt-id');
    const nameInput = getEl('debt-name');
    const balanceInput = getEl('debt-balance');
    const minInput = getEl('debt-min-payment');
    const interestInput = getEl('debt-interest');

    const name = nameInput ? nameInput.value.trim() : '';
    const balance = balanceInput ? Number(balanceInput.value) : NaN;
    const minPayment = minInput ? Number(minInput.value) : NaN;
    const rawInterest = interestInput ? interestInput.value.trim() : '';
    const annualRate = rawInterest === '' ? 0 : Number(rawInterest);

    if (!name) {
      setFormError('Nama kewajiban tidak boleh kosong.');
      return;
    }
    if (!Number.isFinite(balance) || balance <= 0) {
      setFormError('Sisa tagihan harus berupa angka lebih dari 0.');
      return;
    }
    if (!Number.isFinite(minPayment) || minPayment <= 0) {
      setFormError('Cicilan minimum per bulan harus berupa angka lebih dari 0.');
      return;
    }
    if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 500) {
      setFormError('Bunga/biaya per tahun (APR) harus antara 0% hingga 500%.');
      return;
    }

    const editId = idInput ? idInput.value.trim() : '';
    const cleanItem = sanitizeDebt({
      id: editId || createId(),
      name,
      balance,
      minPayment,
      annualRate
    });

    if (!cleanItem) {
      setFormError('Data tidak valid. Periksa kembali angka yang dimasukkan.');
      return;
    }

    if (editId) {
      const idx = state.debts.findIndex((d) => d.id === editId);
      if (idx !== -1) {
        state.debts[idx] = cleanItem;
      } else {
        state.debts.push(cleanItem);
      }
    } else {
      state.debts.push(cleanItem);
    }

    saveToStorage();
    resetForm();
    renderAll();
  }

  /**
   * Handle extra payment changes from input or slider.
   * @param {string} rawValue
   */
  function handleExtraChange(rawValue) {
    const parsed = Number(rawValue);
    state.extraMonthly = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
    saveToStorage();
    syncControls();
    renderSummary();
    renderComparison();
  }

  /**
   * Toggle JSON import panel visibility.
   * @param {boolean} show
   */
  function toggleImportPanel(show) {
    setHidden('json-import-panel', !show);
    const btn = getEl('btn-toggle-import');
    if (btn) {
      btn.setAttribute('aria-expanded', String(Boolean(show)));
    }
    if (show) {
      const textarea = getEl('json-import-input');
      if (textarea && typeof textarea.focus === 'function') {
        textarea.focus();
      }
    }
  }

  /**
   * Wire up all DOM event listeners safely.
   */
  function bindEvents() {
    const form = getEl('debt-form');
    if (form) {
      form.addEventListener('submit', handleFormSubmit);
    }

    const cancelBtn = getEl('btn-cancel-edit');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', resetForm);
    }

    const extraInput = getEl('extra-amount-input');
    if (extraInput) {
      extraInput.addEventListener('input', (e) => {
        const target = e.target;
        handleExtraChange(target && 'value' in target ? target.value : '0');
      });
    }

    const extraSlider = getEl('extra-amount-slider');
    if (extraSlider) {
      extraSlider.addEventListener('input', (e) => {
        const target = e.target;
        handleExtraChange(target && 'value' in target ? target.value : '0');
      });
    }

    const lumpAmountEl = getEl('lump-sum-amount');
    if (lumpAmountEl) {
      lumpAmountEl.addEventListener('input', (e) => {
        const val = Number(e.target && 'value' in e.target ? e.target.value : 0);
        state.lumpSumAmount = Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
        saveToStorage();
        renderComparison();
        renderEstimator();
      });
    }

    const lumpMonthEl = getEl('lump-sum-month');
    if (lumpMonthEl) {
      lumpMonthEl.addEventListener('change', (e) => {
        const val = Number(e.target && 'value' in e.target ? e.target.value : 1);
        state.lumpSumMonth = Number.isFinite(val) && val >= 1 && val <= MAX_MONTHS ? Math.floor(val) : 1;
        saveToStorage();
        renderComparison();
        renderEstimator();
      });
    }

    // Reverse Estimator controls
    document.querySelectorAll('.target-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const months = Number(btn.getAttribute('data-months'));
        if (Number.isFinite(months) && months >= 1) {
          estimatorState.targetMonths = months;
          const targetInput = getEl('target-months-input');
          if (targetInput) {
            targetInput.value = String(months);
          }
          renderEstimator();
        }
      });
    });

    const targetMonthsInput = getEl('target-months-input');
    if (targetMonthsInput) {
      targetMonthsInput.addEventListener('input', (e) => {
        const val = Number(e.target && 'value' in e.target ? e.target.value : 12);
        estimatorState.targetMonths =
          Number.isFinite(val) && val >= 1 ? Math.min(MAX_MONTHS, Math.floor(val)) : 12;
        renderEstimator();
      });
    }

    const targetStrategySelect = getEl('target-strategy-select');
    if (targetStrategySelect) {
      targetStrategySelect.addEventListener('change', (e) => {
        const val = e.target && 'value' in e.target ? e.target.value : 'avalanche';
        if (val === 'snowball' || val === 'avalanche' || val === 'custom') {
          estimatorState.strategy = val;
          renderEstimator();
        }
      });
    }

    const loadSampleBtn = getEl('btn-load-sample');
    if (loadSampleBtn) {
      loadSampleBtn.addEventListener('click', () => {
        if (
          state.debts.length > 0 &&
          !window.confirm('Daftar kewajiban saat ini akan diganti dengan data contoh. Lanjutkan?')
        ) {
          return;
        }
        state.debts = SAMPLE_DEBTS.map((item) => ({ ...item, id: createId() }));
        state.extraMonthly = 500000;
        state.lumpSumAmount = 0;
        state.lumpSumMonth = 1;
        saveToStorage();
        resetForm();
        renderAll();
        showFeedback('Data contoh berhasil dimuat.');
      });
    }

    const resetAllBtn = getEl('btn-reset-all');
    if (resetAllBtn) {
      resetAllBtn.addEventListener('click', () => {
        if (!window.confirm('Hapus semua data kewajiban dan atur ulang simulasi?')) {
          return;
        }
        state = { debts: [], extraMonthly: 0, lumpSumAmount: 0, lumpSumMonth: 1 };
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch (_err) {
          // Ignore safely
        }
        if (window.location.hash) {
          try {
            history.replaceState(null, '', window.location.pathname + window.location.search);
          } catch (_err) {
            // Ignore safely
          }
        }
        resetForm();
        renderAll();
        showFeedback('Semua data berhasil direset.');
      });
    }

    const copySummaryBtn = getEl('btn-copy-summary');
    if (copySummaryBtn) {
      copySummaryBtn.addEventListener('click', async () => {
        if (state.debts.length === 0) {
          showFeedback('Tambahkan minimal 1 kewajiban sebelum menyalin ringkasan.', true);
          return;
        }
        const ok = await copyTextToClipboard(buildTextSummary());
        showFeedback(
          ok ? 'Ringkasan berhasil disalin ke clipboard!' : 'Gagal menyalin ringkasan secara otomatis.',
          !ok
        );
      });
    }

    const copyLinkBtn = getEl('btn-copy-link');
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', async () => {
        try {
          const encoded = encodeBase64Utf8(state);
          const url = new URL(window.location.href);
          url.hash = `data=${encoded}`;
          try {
            history.replaceState(null, '', url.toString());
          } catch (_err) {
            window.location.hash = `data=${encoded}`;
          }
          const ok = await copyTextToClipboard(url.toString());
          showFeedback(
            ok ? 'Link simulasi berhasil disalin ke clipboard!' : 'Link simulasi diperbarui di address bar.',
            !ok
          );
        } catch (_err) {
          showFeedback('Gagal membuat link berbagi.', true);
        }
      });
    }

    const copyJsonBtn = getEl('btn-copy-json');
    if (copyJsonBtn) {
      copyJsonBtn.addEventListener('click', async () => {
        try {
          const jsonText = JSON.stringify(state);
          const ok = await copyTextToClipboard(jsonText);
          showFeedback(
            ok ? 'Data JSON berhasil disalin ke clipboard!' : 'Gagal menyalin JSON secara otomatis.',
            !ok
          );
        } catch (_err) {
          showFeedback('Gagal mengekspor data JSON.', true);
        }
      });
    }

    const toggleImportBtn = getEl('btn-toggle-import');
    if (toggleImportBtn) {
      toggleImportBtn.addEventListener('click', () => {
        const panel = getEl('json-import-panel');
        const isHidden = panel ? panel.hidden : true;
        toggleImportPanel(isHidden);
      });
    }

    const closeImportBtn = getEl('btn-close-import');
    if (closeImportBtn) {
      closeImportBtn.addEventListener('click', () => toggleImportPanel(false));
    }

    const applyJsonBtn = getEl('btn-apply-json');
    if (applyJsonBtn) {
      applyJsonBtn.addEventListener('click', () => {
        const textarea = getEl('json-import-input');
        const rawText = textarea ? textarea.value.trim() : '';
        if (!rawText) {
          showFeedback('Tempel data JSON terlebih dahulu sebelum menerapkan.', true);
          return;
        }
        try {
          const parsed = JSON.parse(rawText);
          const sanitized = sanitizeState(parsed);
          if (!sanitized) {
            showFeedback('Format JSON tidak valid. Pastikan berisi array "debts" yang benar.', true);
            return;
          }
          state = sanitized;
          saveToStorage();
          resetForm();
          renderAll();
          toggleImportPanel(false);
          if (textarea) {
            textarea.value = '';
          }
          showFeedback(`Impor JSON berhasil (${state.debts.length} kewajiban dimuat).`);
        } catch (_err) {
          showFeedback('Gagal membaca JSON: pastikan sintaks JSON valid.', true);
        }
      });
    }
  }

  /**
   * Initialize application state and UI.
   */
  function init() {
    const hashState = loadFromUrlHash();
    if (hashState) {
      state = hashState;
      saveToStorage();
    } else {
      const storedState = loadFromStorage();
      if (storedState) {
        state = storedState;
      }
    }

    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
