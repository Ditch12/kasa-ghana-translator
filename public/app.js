import { LANGUAGES, LIVE_CODES, getLanguage } from '/data/languages.js?v=4';
import {
  PHRASE_CATEGORIES,
  PHRASES,
} from '/data/phrasebook.js?v=4';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const STORAGE_KEYS = {
  theme: 'kasa.theme',
  history: 'kasa.history',
  phraseLanguage: 'kasa.phraseLanguage',
  phraseCategory: 'kasa.phraseCategory',
};

const LIVE_GHANAIAN = LANGUAGES.filter(
  (language) => language.live && language.code !== 'en',
);
const LIVE_SET = new Set(LIVE_CODES);

const ATLAS_FILTERS = [
  { id: 'all', label: 'All languages', test: () => true },
  { id: 'live', label: 'Live now', test: (language) => language.live },
  {
    id: 'akan',
    label: 'Akan & Tano',
    test: (language) => /Tano|Akan/.test(language.group || ''),
  },
  {
    id: 'gur',
    label: 'Gur & north',
    test: (language) =>
      language.family === 'Gur' || /Oti–Volta|Gurunsi/.test(language.group || ''),
  },
  {
    id: 'gtm',
    label: 'Volta & GTM',
    test: (language) => /Ghana–Togo/.test(language.group || ''),
  },
  {
    id: 'guang',
    label: 'Guang',
    test: (language) => /Guang/.test(language.group || ''),
  },
  {
    id: 'mande',
    label: 'Mande',
    test: (language) => language.family === 'Mande',
  },
  {
    id: 'sign',
    label: 'Sign & pidgin',
    test: (language) => /Sign|Creole/.test(language.family || ''),
  },
];

const ATLAS_PAGE_SIZE = 12;

const state = {
  source: 'en',
  target: 'twi',
  theme: 'light',
  config: null,
  history: loadHistory(),
  atlasFilter: 'all',
  atlasQuery: '',
  atlasExpanded: false,
  category: localStorage.getItem(STORAGE_KEYS.phraseCategory) || 'greetings',
  phraseLanguage:
    localStorage.getItem(STORAGE_KEYS.phraseLanguage) || 'twi',
  pickerSide: 'source',
  pickerScope: 'live',
  speakingCode: null,
  audio: null,
  audioUrl: null,
  requestId: 0,
  controller: null,
  autoTimer: null,
  lastResult: null,
  feedbackRating: null,
};

if (!PHRASE_CATEGORIES.some((category) => category.id === state.category)) {
  state.category = 'greetings';
}
if (!LIVE_GHANAIAN.some((language) => language.code === state.phraseLanguage)) {
  state.phraseLanguage = 'twi';
}

/* ============================================================
   Small utilities
   ============================================================ */

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatSpeakers(count) {
  if (!count) return 'Unknown';
  if (count >= 1_000_000) {
    const value = (count / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${value} million`;
  }
  if (count >= 1_000) {
    const value = (count / 1_000).toFixed(0);
    return `${value},000`;
  }
  return count.toLocaleString();
}

function timeAgo(timestamp) {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function loadHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.history) || '[]');
    if (!Array.isArray(stored)) return [];
    return stored
      .filter(
        (entry) =>
          entry &&
          typeof entry.text === 'string' &&
          typeof entry.translation === 'string' &&
          getLanguage(entry.source) &&
          getLanguage(entry.target),
      )
      .slice(0, 14);
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify(state.history.slice(0, 14)),
    );
  } catch {
    /* Storage is optional; the translator keeps working without it. */
  }
}

function toast(message, kind = 'info') {
  const region = $('#toastRegion');
  if (!region) return;
  const element = document.createElement('div');
  element.className = `toast${kind === 'error' ? ' toast-error' : ''}`;
  element.textContent = message;
  region.append(element);
  requestAnimationFrame(() => element.classList.add('is-visible'));
  setTimeout(() => {
    element.classList.remove('is-visible');
    setTimeout(() => element.remove(), 300);
  }, 3600);
}

function accentFor(language) {
  if (language.accent) return language.accent;
  const group = language.group || '';
  if (/Gur|Oti|Gurunsi/.test(group) || language.family === 'Gur') return '#c4822e';
  if (/Guang/.test(group)) return '#7d6b3f';
  if (/Ghana–Togo/.test(group)) return '#5b8f4e';
  if (/Tano|Akan/.test(group)) return '#e8a621';
  if (/Ga–Dangme/.test(group)) return '#2b6f8f';
  if (/Sign/.test(language.family || '')) return '#6c5b8f';
  if (/Creole/.test(language.family || '')) return '#b54f3d';
  if (language.family === 'Mande') return '#8a6b3c';
  return '#17634a';
}

function setBusy(isBusy) {
  const button = $('#translateButton');
  button.disabled = isBusy;
  $('.translate-button-label', button).textContent = isBusy
    ? 'Translating…'
    : 'Translate';
}

function showResultState(which) {
  const map = {
    empty: '#resultEmpty',
    loading: '#resultLoading',
    content: '#resultContent',
    error: '#resultError',
  };
  for (const [key, selector] of Object.entries(map)) {
    const element = $(selector);
    if (element) element.hidden = key !== which;
  }
}

/* ============================================================
   Theme
   ============================================================ */

function readStoredTheme() {
  try {
    return localStorage.getItem(STORAGE_KEYS.theme);
  } catch {
    return null;
  }
}

function applyTheme(theme, persist = true) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.colorScheme = state.theme;
  $('#themeToggle').setAttribute(
    'aria-label',
    state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
  );
  $('meta[name="theme-color"]').setAttribute(
    'content',
    state.theme === 'dark' ? '#12110d' : '#f6f1e6',
  );
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    } catch {
      /* ignore */
    }
  }
}

function initTheme() {
  const stored = readStoredTheme();
  const preferred = window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
  applyTheme(stored || preferred, false);

  $('#themeToggle').addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = (event) => {
    if (!readStoredTheme()) applyTheme(event.matches ? 'dark' : 'light', false);
  };
  if (media.addEventListener) media.addEventListener('change', onChange);
}

/* ============================================================
   Language state & static rendering
   ============================================================ */

function updateLanguageUI() {
  const source = getLanguage(state.source);
  const target = getLanguage(state.target);
  if (!source || !target) return;

  $('#sourceName').textContent = source.name;
  $('#sourceMeta').textContent = source.alt || source.group;
  $('#targetName').textContent = target.name;
  $('#targetMeta').textContent = target.alt || target.group;
  $('#sourcePaneLabel').textContent = source.name;
  $('#targetPaneLabel').textContent = target.name;

  $('#wordCardLanguage').textContent = target.name;
  $('#wordCardWord').textContent =
    target.greeting || (target.code === 'en' ? 'Welcome' : target.name);
  $('#wordCardMeaning').textContent =
    target.greetingMeaning || (target.code === 'en' ? 'welcome' : target.group || '');

  state.speakingCode = null;
  resetListenButton();
}

function renderLiveChips() {
  const container = $('#liveChips');
  container.innerHTML = LIVE_GHANAIAN.map(
    (language) => `
      <button
        class="live-chip"
        type="button"
        data-language="${escapeHtml(language.code)}"
        title="Translate into ${escapeHtml(language.name)}"
      >${escapeHtml(language.name)}</button>
    `,
  ).join('');

  container.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-language]');
    if (!chip) return;
    const code = chip.dataset.language;
    if (state.target === code) {
      $('#sourceText').focus();
      return;
    }
    if (state.source === code) {
      state.source = state.source === 'en' ? state.target : 'en';
    }
    state.target = code;
    updateLanguageUI();
    if (state.source === state.target) {
      state.source = 'en';
      updateLanguageUI();
    }
    scheduleTranslation(0);
    $('#sourceText').focus();
  });
}

function renderPhrasebookSelect() {
  const select = $('#phraseLanguageSelect');
  select.innerHTML = LIVE_GHANAIAN.map(
    (language) =>
      `<option value="${escapeHtml(language.code)}">${escapeHtml(language.name)} — ${escapeHtml(language.native)}</option>`,
  ).join('');
  select.value = state.phraseLanguage;
}

function renderCategoryTabs() {
  const container = $('#categoryTabs');
  container.innerHTML = PHRASE_CATEGORIES.map(
    (category) => `
      <button
        type="button"
        class="category-tab${category.id === state.category ? ' is-active' : ''}"
        data-category="${escapeHtml(category.id)}"
        role="tab"
        aria-selected="${category.id === state.category}"
      >
        <span aria-hidden="true">${escapeHtml(category.symbol)}</span>
        ${escapeHtml(category.name)}
      </button>
    `,
  ).join('');
}

function renderPhrasebook() {
  const language = getLanguage(state.phraseLanguage) || getLanguage('twi');
  const category =
    PHRASE_CATEGORIES.find((item) => item.id === state.category) ||
    PHRASE_CATEGORIES[0];
  const phrases = PHRASES.filter(
    (phrase) => phrase.category === category.id,
  );

  $('#categoryTitle').textContent = category.name;
  $('#categoryDescription').textContent = category.description;

  $$('#categoryTabs .category-tab').forEach((tab) => {
    const active = tab.dataset.category === category.id;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  $('#phraseGrid').innerHTML = phrases
    .map((phrase, index) => {
      const translation = phrase.translations?.[language.code] || '';
      return `
        <article class="phrase-card" style="animation-delay:${index * 24}ms">
          <div class="phrase-card-head">
            <span class="phrase-lang">${escapeHtml(language.name)}</span>
            <span class="phrase-en">${escapeHtml(phrase.en)}</span>
          </div>
          <p class="phrase-translation" lang="${escapeHtml(language.iso || language.code)}">${escapeHtml(translation || '—')}</p>
          <div class="phrase-actions">
            <button class="phrase-action" type="button" data-action="listen" data-phrase="${escapeHtml(phrase.id)}">
              <svg aria-hidden="true"><use href="#icon-speaker" /></svg>
              Listen
            </button>
            <button class="phrase-action" type="button" data-action="copy" data-phrase="${escapeHtml(phrase.id)}">
              <svg aria-hidden="true"><use href="#icon-copy" /></svg>
              Copy
            </button>
            <button class="phrase-action" type="button" data-action="use" data-phrase="${escapeHtml(phrase.id)}">
              Translate
              <svg aria-hidden="true"><use href="#icon-arrow" /></svg>
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  $('#phraseGrid').onclick = (event) => {
    const action = event.target.closest('[data-action]');
    if (!action) return;
    const phrase = PHRASES.find((item) => item.id === action.dataset.phrase);
    if (!phrase) return;
    const translation = phrase.translations?.[state.phraseLanguage] || '';
    const actionName = action.dataset.action;

    if (actionName === 'listen') {
      speak(translation, state.phraseLanguage, action);
    }
    if (actionName === 'copy') {
      copyText(translation, `${language.name} phrase copied.`);
    }
    if (actionName === 'use') {
      usePhrase(phrase.en, state.phraseLanguage);
    }
  };
}

function usePhrase(text, languageCode) {
  state.source = 'en';
  state.target = languageCode;
  updateLanguageUI();
  const input = $('#sourceText');
  input.value = text;
  handleInput();
  $('#translator').scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => input.focus(), 420);
  scheduleTranslation(120);
}

/* ============================================================
   Atlas
   ============================================================ */

function renderAtlasFilters() {
  $('#atlasFilters').innerHTML = ATLAS_FILTERS.map(
    (filter) => `
      <button
        type="button"
        class="filter-chip${filter.id === state.atlasFilter ? ' is-active' : ''}"
        data-filter="${escapeHtml(filter.id)}"
        aria-pressed="${filter.id === state.atlasFilter}"
      >${escapeHtml(filter.label)}</button>
    `,
  ).join('');
}

function atlasResults() {
  const activeFilter =
    ATLAS_FILTERS.find((filter) => filter.id === state.atlasFilter) ||
    ATLAS_FILTERS[0];
  const query = state.atlasQuery.trim().toLowerCase();
  return LANGUAGES.filter((language) => {
    if (!activeFilter.test(language)) return false;
    if (!query) return true;
    const haystack = [
      language.name,
      language.native,
      language.alt,
      language.code,
      language.iso,
      language.group,
      language.family,
      language.greeting,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  }).sort((a, b) => {
    if (a.live !== b.live) return a.live ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function renderAtlas() {
  const results = atlasResults();
  const expanded =
    state.atlasExpanded || Boolean(state.atlasQuery.trim());
  const visible = expanded ? results : results.slice(0, ATLAS_PAGE_SIZE);
  const grid = $('#atlasGrid');

  grid.innerHTML = visible.length
    ? visible
        .map((language, index) => {
          const accent = accentFor(language);
          return `
            <button
              type="button"
              class="atlas-card"
              style="--accent:${accent};animation-delay:${Math.min(index, 14) * 18}ms"
              data-language="${escapeHtml(language.code)}"
              aria-label="${escapeHtml(language.name)} — ${language.live ? 'live translation available' : 'language details'}"
            >
              <span class="atlas-card-top">
                <span class="atlas-code">${escapeHtml(language.iso || language.code)}</span>
                <span class="${language.live ? 'atlas-live' : 'atlas-atlas'}">${language.live ? 'Live' : 'Atlas'}</span>
              </span>
              <span class="atlas-name">${escapeHtml(language.name)}</span>
              <span class="atlas-native">${escapeHtml(language.native || language.name)}</span>
              <span class="atlas-meta">
                <span>${escapeHtml(language.group || language.family)}</span>
                <strong>${language.speakers ? `${formatSpeakers(language.speakers)} speakers` : 'Speakers unknown'}</strong>
              </span>
            </button>
          `;
        })
        .join('')
    : `<p class="atlas-empty">No language matches “${escapeHtml(state.atlasQuery)}” in this part of the atlas. Try another spelling or clear the filters.</p>`;

  $$('#atlasFilters .filter-chip').forEach((chip) => {
    const active = chip.dataset.filter === state.atlasFilter;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  });

  const countLine = $('#atlasResultsCount');
  if (results.length === 0) {
    countLine.textContent = 'No languages found';
  } else if (expanded) {
    countLine.textContent = `Showing all ${results.length} ${
      results.length === 1 ? 'language' : 'languages'
    }`;
  } else {
    countLine.textContent = `Showing ${visible.length} of ${results.length} languages`;
  }

  const reset = $('#atlasResetButton');
  reset.hidden = state.atlasFilter === 'all' && !state.atlasQuery;

  const moreButton = $('#atlasMoreButton');
  moreButton.hidden = results.length <= ATLAS_PAGE_SIZE || Boolean(state.atlasQuery);
  if (!moreButton.hidden) {
    const label = state.atlasExpanded
      ? `Show fewer languages`
      : `Show all ${results.length} languages`;
    moreButton.innerHTML = `${escapeHtml(label)}
      <svg aria-hidden="true"><use href="#icon-arrow" /></svg>`;
    moreButton.setAttribute('aria-expanded', String(state.atlasExpanded));
  }

  grid.onclick = (event) => {
    const card = event.target.closest('[data-language]');
    if (!card) return;
    const language = getLanguage(card.dataset.language);
    if (language) openLanguageDetail(language);
  };
}

function initAtlas() {
  renderAtlasFilters();
  renderAtlas();

  $('#atlasFilters').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-filter]');
    if (!chip) return;
    state.atlasFilter = chip.dataset.filter;
    state.atlasExpanded = false;
    renderAtlas();
  });

  let searchTimer;
  $('#atlasSearch').addEventListener('input', (event) => {
    state.atlasQuery = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.atlasExpanded = false;
      renderAtlas();
    }, 130);
  });

  $('#atlasResetButton').addEventListener('click', () => {
    state.atlasFilter = 'all';
    state.atlasQuery = '';
    state.atlasExpanded = false;
    $('#atlasSearch').value = '';
    renderAtlas();
  });

  $('#atlasMoreButton').addEventListener('click', () => {
    state.atlasExpanded = !state.atlasExpanded;
    renderAtlas();
  });

  $$('[data-footer-filter]').forEach((link) => {
    link.addEventListener('click', () => {
      state.atlasFilter = link.dataset.footerFilter === 'live' ? 'live' : 'all';
      state.atlasQuery = '';
      state.atlasExpanded = true;
      $('#atlasSearch').value = '';
      renderAtlas();
    });
  });
}

/* ============================================================
   Language picker & detail
   ============================================================ */

function pickerLanguages() {
  const list =
    state.pickerScope === 'live'
      ? LANGUAGES.filter((language) => language.live)
      : LANGUAGES;
  const query = ($('#languageSearch').value || '').trim().toLowerCase();
  return list
    .filter((language) => {
      if (!query) return true;
      return [language.name, language.native, language.alt, language.code, language.iso]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) => {
      if (a.live !== b.live) return a.live ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

function renderPicker() {
  const list = $('#languageList');
  const languages = pickerLanguages();
  const current = state.pickerSide === 'source' ? state.source : state.target;
  const bridgeEnabled = Boolean(state.config?.ai?.enabled);

  $('#languageDialogKicker').textContent =
    state.pickerSide === 'source' ? 'Translate from' : 'Translate into';
  $('#languageDialogTitle').textContent =
    state.pickerSide === 'source' ? 'Choose the source language' : 'Choose the target language';

  const liveTab = $('[data-scope="live"]');
  const allTab = $('[data-scope="all"]');
  liveTab.innerHTML = `Live now <span>${LANGUAGES.filter((language) => language.live).length}</span>`;
  allTab.innerHTML = `All languages <span>${LANGUAGES.length}</span>`;
  liveTab.classList.toggle('is-active', state.pickerScope === 'live');
  allTab.classList.toggle('is-active', state.pickerScope === 'all');
  liveTab.setAttribute('aria-selected', String(state.pickerScope === 'live'));
  allTab.setAttribute('aria-selected', String(state.pickerScope === 'all'));

  const note = $('#languageDialogNote');
  if (state.pickerScope === 'all' && !bridgeEnabled) {
    note.hidden = false;
    note.textContent =
      'Atlas-only languages have no machine translation model connected yet. Open one to see its details or request a model.';
  } else if (state.pickerScope === 'all' && bridgeEnabled) {
    note.hidden = false;
    note.textContent =
      'The AI bridge can translate atlas languages, but quality varies. Treat the result as a first draft.';
  } else {
    note.hidden = true;
  }

  if (!languages.length) {
    list.innerHTML = `<p class="atlas-empty">No language matches that search.</p>`;
    return;
  }

  list.innerHTML = languages
    .map((language) => {
      const selected = language.code === current;
      const available = language.live || bridgeEnabled;
      return `
        <button
          type="button"
          class="language-option${selected ? ' is-selected' : ''}${available ? '' : ' is-disabled'}"
          data-pick="${escapeHtml(language.code)}"
          role="option"
          aria-selected="${selected}"
          title="${available ? `Use ${escapeHtml(language.name)}` : `${escapeHtml(language.name)} has no live engine yet`}"
        >
          <span class="language-option-letter" aria-hidden="true">${escapeHtml(
            language.native?.[0] || language.name[0] || '?',
          )}</span>
          <span class="language-option-main">
            <span class="language-option-name">
              ${escapeHtml(language.name)}
              ${language.code === 'en' ? '' : ''}
            </span>
            <span class="language-option-native">${escapeHtml(language.native || '')}${
              language.alt ? ` · ${escapeHtml(language.alt)}` : ''
            }</span>
          </span>
          <span class="language-option-meta">${
            language.live ? 'Live' : available ? 'AI bridge' : 'Atlas'
          }</span>
        </button>
      `;
    })
    .join('');

  list.onclick = (event) => {
    const option = event.target.closest('[data-pick]');
    if (!option) return;
    const language = getLanguage(option.dataset.pick);
    if (!language) return;

    if (!language.live && !bridgeEnabled) {
      closeLanguagePicker();
      openLanguageDetail(language);
      return;
    }

    if (state.pickerSide === 'source') {
      if (language.code === state.target) {
        state.target = state.source;
      }
      state.source = language.code;
    } else {
      if (language.code === state.source) {
        state.source = state.target;
      }
      state.target = language.code;
    }

    updateLanguageUI();
    closeLanguagePicker();
    if ($('#sourceText').value.trim()) scheduleTranslation(0);
    $('#sourceText').focus();
  };
}

function openLanguagePicker(side) {
  state.pickerSide = side;
  state.pickerScope = 'live';
  $('#languageSearch').value = '';
  renderPicker();
  document.body.classList.add('modal-open');
  $('#languageDialog').showModal();
  setTimeout(() => $('#languageSearch').focus(), 80);
}

function closeLanguagePicker() {
  const dialog = $('#languageDialog');
  if (dialog.open) dialog.close();
}

function languageStatus(language) {
  if (language.live) {
    return {
      className: 'detail-status is-live',
      text: 'Live translation',
    };
  }
  return {
    className: 'detail-status',
    text: 'Atlas only',
  };
}

function openLanguageDetail(language) {
  const status = languageStatus(language);
  const statusElement = $('#languageDetailStatus');
  statusElement.className = status.className;
  statusElement.textContent = status.text;

  $('#languageDetailNative').textContent = language.native || '';
  $('#languageDetailTitle').textContent = language.name;
  $('#languageDetailDescription').textContent =
    language.description ||
    `${language.name} is documented in Kasa's atlas of Ghanaian languages.`;
  $('#languageDetailIso').textContent = language.iso || '—';
  $('#languageDetailFamily').textContent = language.family || '—';
  $('#languageDetailSpeakers').textContent = language.speakers
    ? formatSpeakers(language.speakers)
    : 'Unknown';

  const callout = $('#languageDetailCallout');
  callout.classList.toggle('is-live', Boolean(language.live));
  callout.innerHTML = language.live
    ? `<strong>Machine translation is live.</strong> Kasa can translate between English and ${escapeHtml(
        language.name,
      )} right now, with ${escapeHtml(language.name)} ↔ English and cross-language routes through English.`
    : `<strong>No machine translation model yet.</strong> ${escapeHtml(
        language.name,
      )} is documented here so it stays on the map. Request a model and it joins the queue for future coverage.`;

  const primary = $('#requestLanguageButton');
  const secondary = $('#detailSecondaryButton');

  if (language.live) {
    primary.innerHTML = `Use ${escapeHtml(language.name)} in the translator
      <svg aria-hidden="true"><use href="#icon-arrow" /></svg>`;
    primary.dataset.action = 'use';
    primary.dataset.language = language.code;
    secondary.textContent = 'Close';
    secondary.dataset.action = 'close';
  } else {
    primary.innerHTML = `Request this language
      <svg aria-hidden="true"><use href="#icon-arrow" /></svg>`;
    primary.dataset.action = 'request';
    primary.dataset.language = language.code;
    secondary.textContent = 'Close';
    secondary.dataset.action = 'close';
  }

  const dialog = $('#languageDetailDialog');
  document.body.classList.add('modal-open');
  if (!dialog.open) dialog.showModal();
}

function useLanguageFromDetail(code) {
  if (code === 'en') {
    state.source = 'en';
    if (state.target === 'en') state.target = 'twi';
  } else {
    state.source = 'en';
    state.target = code;
  }
  updateLanguageUI();
  $('#languageDetailDialog').close();
  $('#translator').scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => $('#sourceText').focus(), 420);
}

async function requestLanguage(language) {
  const button = $('#requestLanguageButton');
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Saving request…';
  try {
    const response = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'language-request',
        language: language.code,
        message: `Requested machine translation for ${language.name}.`,
      }),
    });
    if (!response.ok) throw new Error('Request failed');
    toast(`Request for ${language.name} saved. Thank you.`);
    button.innerHTML = 'Request saved · Thank you';
    setTimeout(() => {
      button.innerHTML = original;
      button.disabled = false;
    }, 2400);
  } catch {
    toast('Could not save the request. Please try again.', 'error');
    button.innerHTML = original;
    button.disabled = false;
  }
}

function initLanguagePickers() {
  $('#sourceSelect').addEventListener('click', () => openLanguagePicker('source'));
  $('#targetSelect').addEventListener('click', () => openLanguagePicker('target'));

  $$('#languageDialogTabs .dialog-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.pickerScope = tab.dataset.scope;
      renderPicker();
    });
  });

  let searchTimer;
  $('#languageSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderPicker, 90);
  });

  $('#closeLanguageDialog').addEventListener('click', closeLanguagePicker);
  $('#languageDialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) closeLanguagePicker();
  });

  for (const dialog of [$('#languageDialog'), $('#languageDetailDialog')]) {
    dialog.addEventListener('close', () => {
      if (!document.querySelector('dialog[open]')) {
        document.body.classList.remove('modal-open');
      }
    });
  }

  $('#closeLanguageDetail').addEventListener('click', () => {
    $('#languageDetailDialog').close();
  });
  $('#languageDetailDialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });

  $('#requestLanguageButton').addEventListener('click', () => {
    const button = $('#requestLanguageButton');
    const code = button.dataset.language;
    const language = getLanguage(code);
    if (!language) return;
    if (button.dataset.action === 'use') {
      useLanguageFromDetail(code);
    } else {
      requestLanguage(language);
    }
  });

  $('#detailSecondaryButton').addEventListener('click', () => {
    $('#languageDetailDialog').close();
  });
}

/* ============================================================
   Translation
   ============================================================ */

function handleInput() {
  const input = $('#sourceText');
  const length = input.value.length;
  $('#charCount').textContent = `${length.toLocaleString()} / 1,000`;

  if (state.lastResult && input.value.trim() !== state.lastResult.sourceText) {
    state.lastResult = null;
    showResultState('empty');
    resetFeedback();
  }

  if (!input.value.trim()) {
    if (state.controller) {
      state.controller.abort();
      state.controller = null;
      state.requestId += 1;
    }
    state.lastResult = null;
    showResultState('empty');
    setBusy(false);
    resetFeedback();
    return;
  }

  scheduleTranslation(1000);
}

function scheduleTranslation(delay = 900) {
  clearTimeout(state.autoTimer);
  if (!state.controller && !$('#sourceText').value.trim()) return;
  state.autoTimer = setTimeout(() => {
    if ($('#sourceText').value.trim()) translate();
  }, delay);
}

async function translate() {
  clearTimeout(state.autoTimer);
  const input = $('#sourceText');
  const text = input.value.trim();

  if (!text) {
    showResultState('empty');
    input.focus();
    return;
  }

  if (state.source === state.target) {
    state.target = state.target === 'en' ? 'twi' : 'en';
    updateLanguageUI();
  }

  if (state.controller) state.controller.abort();
  const controller = new AbortController();
  state.controller = controller;
  const requestId = ++state.requestId;

  setBusy(true);
  showResultState('loading');

  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        source: state.source,
        target: state.target,
      }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (requestId !== state.requestId) return;

    if (!response.ok) {
      const message =
        data?.error?.message ||
        'The translation engine is not responding right now.';
      showError(message, data?.error);
      return;
    }

    renderTranslation(data, text);
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (requestId !== state.requestId) return;
    showError(
      'We could not reach the translation engine. Check your connection and try again.',
    );
  } finally {
    if (requestId === state.requestId) {
      setBusy(false);
      state.controller = null;
    }
  }
}

function renderTranslation(data, sourceText) {
  const target = getLanguage(state.target);
  const source = getLanguage(state.source);
  state.lastResult = {
    ...data,
    sourceText,
    source: state.source,
    target: state.target,
  };
  state.feedbackRating = null;
  resetFeedback();

  $('#resultText').textContent = data.translation;
  $('#resultText').setAttribute('lang', target.iso || target.code);
  $('#resultText').setAttribute('dir', 'ltr');

  const provider = data.providerLabel || 'Translation engine';
  const via = data.via ? ` · via ${data.via}` : '';
  const cached = data.cached ? ' · cached' : '';
  $('#resultProvider').textContent = data.cached ? 'Served from cache' : provider;
  $('#engineCredit').textContent = `${provider}${via}${cached}${
    data.coverage === 'demo' ? ' · preview engine' : ''
  }`;

  $('#feedbackRow').hidden = false;
  showResultState('content');

  addHistory({
    source: state.source,
    sourceName: source.name,
    target: state.target,
    targetName: target.name,
    text: sourceText,
    translation: data.translation,
    provider,
    at: Date.now(),
  });
}

function showError(message, details) {
  state.lastResult = null;
  $('#errorTitle').textContent =
    details?.code === 'LANGUAGE_NOT_LIVE'
      ? 'That language is still waiting for a voice.'
      : 'We could not translate that.';
  $('#errorMessage').textContent = message;

  const action = $('#errorAction');
  if (details?.code === 'LANGUAGE_NOT_LIVE') {
    action.textContent = 'Choose a live language';
    action.dataset.action = 'choose';
  } else {
    action.textContent = 'Try again';
    action.dataset.action = 'retry';
  }
  showResultState('error');
}

function resetFeedback() {
  $('#feedbackUp').classList.remove('is-chosen');
  $('#feedbackDown').classList.remove('is-chosen');
}

async function sendFeedback(rating) {
  if (!state.lastResult) return;
  state.feedbackRating = rating;
  resetFeedback();
  const button = rating === 'up' ? $('#feedbackUp') : $('#feedbackDown');
  button.classList.add('is-chosen');

  try {
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'translation-feedback',
        rating,
        language: state.lastResult.target,
        translation: state.lastResult.translation,
        message: state.lastResult.sourceText,
      }),
    });
    toast(
      rating === 'up'
        ? 'Thank you — feedback recorded.'
        : 'Thank you. We will flag this translation for review.',
    );
  } catch {
    toast('Feedback could not be saved, but thank you for trying.', 'error');
  }
}

/* ============================================================
   History
   ============================================================ */

function addHistory(entry) {
  state.history = state.history.filter(
    (item) =>
      !(
        item.source === entry.source &&
        item.target === entry.target &&
        item.text === entry.text
      ),
  );
  state.history.unshift(entry);
  state.history = state.history.slice(0, 14);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  const list = $('#historyList');
  const count = state.history.length;

  $('#historyCount').textContent = count > 9 ? '9+' : String(count);
  $('#historyCount').hidden = count === 0;

  if (!count) {
    list.innerHTML = `
      <div class="history-empty">
        <strong>No translations yet</strong>
        <p>Your recent translations will appear here, stored only in this browser.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = state.history
    .map(
      (item, index) => `
        <button class="history-item" type="button" data-history="${index}">
          <span class="history-head">
            <span class="history-pair">${escapeHtml(item.sourceName)} → ${escapeHtml(item.targetName)}</span>
            <span class="history-time">${timeAgo(item.at)}</span>
          </span>
          <span class="history-text">
            ${escapeHtml(item.text)}
            <strong>${escapeHtml(item.translation)}</strong>
          </span>
        </button>
      `,
    )
    .join('');

  list.onclick = (event) => {
    const button = event.target.closest('[data-history]');
    if (!button) return;
    const item = state.history[Number(button.dataset.history)];
    if (!item) return;
    state.source = item.source;
    state.target = item.target;
    state.lastResult = {
      translation: item.translation,
      providerLabel: item.provider,
      sourceText: item.text,
    };
    updateLanguageUI();
    $('#sourceText').value = item.text;
    $('#charCount').textContent = `${item.text.length.toLocaleString()} / 1,000`;
    $('#resultText').textContent = item.translation;
    $('#resultProvider').textContent = item.provider || 'Previous translation';
    $('#engineCredit').textContent = item.provider
      ? `Previous translation · ${item.provider}`
      : 'Previous translation';
    $('#feedbackRow').hidden = false;
    showResultState('content');
    closeHistory();
    $('#translator').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

function openHistory() {
  const drawer = $('#historyDrawer');
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  $('#drawerScrim').hidden = false;
  document.body.classList.add('drawer-open');
  renderHistory();
  setTimeout(() => $('#closeHistoryButton').focus(), 150);
}

function closeHistory() {
  const drawer = $('#historyDrawer');
  if (!drawer.classList.contains('is-open')) return;
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  $('#drawerScrim').hidden = true;
  document.body.classList.remove('drawer-open');
  $('#historyButton').focus();
}

function initHistory() {
  renderHistory();
  $('#historyButton').addEventListener('click', openHistory);
  $('#closeHistoryButton').addEventListener('click', closeHistory);
  $('#drawerScrim').addEventListener('click', closeHistory);
  $('#clearHistoryButton').addEventListener('click', () => {
    if (!state.history.length) return;
    state.history = [];
    saveHistory();
    renderHistory();
    toast('Translation history cleared.');
  });
}

/* ============================================================
   Audio
   ============================================================ */

function resetListenButton() {
  const button = $('#listenButton');
  if (!button) return;
  button.classList.remove('is-busy', 'is-speaking');
  const label = $('span:last-child', button);
  if (label) label.textContent = 'Listen';
}

function stopAudio() {
  if (state.audio) {
    state.audio.pause();
    state.audio.currentTime = 0;
    state.audio = null;
  }
  if (state.audioUrl) {
    URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = null;
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  state.speakingCode = null;
  $$('.action-button.is-speaking, .phrase-action.is-speaking').forEach((button) =>
    button.classList.remove('is-speaking'),
  );
  resetListenButton();
}

async function speak(text, languageCode, button = $('#listenButton')) {
  if (!text) return;
  if (button.classList.contains('is-speaking')) {
    stopAudio();
    return;
  }

  stopAudio();

  const language = getLanguage(languageCode);
  if (!language) return;
  const targetButton = button;
  const label = $('span:last-child', targetButton);
  const originalLabel = label?.textContent;

  targetButton.classList.add('is-busy', 'is-speaking');
  if (label) label.textContent = 'Loading';
  state.speakingCode = languageCode;

  try {
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language: languageCode }),
    });
    if (!response.ok) throw new Error('Voice unavailable');
    const blob = await response.blob();
    if (!blob.size) throw new Error('Empty audio');

    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    state.audio = audio;
    state.audioUrl = url;

    audio.addEventListener('ended', () => {
      stopAudio();
    });
    audio.addEventListener('error', () => {
      stopAudio();
      fallbackSpeech(text, language);
    });

    await audio.play();
    targetButton.classList.remove('is-busy');
    if (label) label.textContent = 'Playing';
  } catch {
    targetButton.classList.remove('is-busy');
    if (label && originalLabel) label.textContent = originalLabel;
    fallbackSpeech(text, language);
  }
}

function fallbackSpeech(text, language) {
  if (!('speechSynthesis' in window)) {
    resetListenButton();
    toast('Audio is unavailable in this browser.', 'error');
    return;
  }

  const voices = window.speechSynthesis.getVoices();
  const prefix = language.iso || language.code;
  const match = voices.find(
    (voice) =>
      voice.lang?.toLowerCase().startsWith(prefix.toLowerCase()) ||
      voice.name?.toLowerCase().includes(language.name.toLowerCase()),
  );

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = match?.lang || (language.code === 'en' ? 'en-GH' : prefix);
  if (match) utterance.voice = match;
  utterance.rate = 0.92;

  utterance.onend = () => {
    state.speakingCode = null;
    resetListenButton();
  };

  window.speechSynthesis.speak(utterance);
  $('#listenButton').classList.add('is-speaking');
  const label = $('span:last-child', $('#listenButton'));
  if (label) label.textContent = 'Playing';
  toast(
    match
      ? 'Playing with your device voice.'
      : "No recorded voice for this language yet — using your device's closest voice.",
  );
}

/* ============================================================
   Clipboard & sharing
   ============================================================ */

async function copyText(text, successMessage = 'Copied to clipboard.') {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(successMessage);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    toast(copied ? successMessage : 'Copy failed. Select the text manually.', copied ? 'info' : 'error');
  }
}

async function shareTranslation() {
  if (!state.lastResult) return;
  const source = getLanguage(state.lastResult.source || state.source);
  const target = getLanguage(state.target);
  const text = `"${state.lastResult.sourceText}" in ${target.name}: ${state.lastResult.translation}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: `Kasa — ${source.name} to ${target.name}`,
        text,
      });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  copyText(text, 'Translation copied — ready to share.');
}

/* ============================================================
   Config & status
   ============================================================ */

async function loadConfig() {
  const status = $('#engineStatus');
  const statusText = $('#engineStatusText');
  try {
    const response = await fetch('/api/config');
    if (!response.ok) throw new Error('Config unavailable');
    const config = await response.json();
    state.config = config;

    const liveCount = (config.liveCodes || []).filter((code) => code !== 'en').length;
    status.classList.add('is-online');
    statusText.textContent = `${liveCount} languages live`;
    status.title = `Khaya AI (${config.khaya?.mode || 'demo'}) · Google Translate · ${config.directoryCount} languages in the atlas`;

    $('#demoBadge').textContent =
      config.khaya?.mode === 'demo' ? 'Preview mode' : 'Khaya API connected';
    $('#heroLiveCount').textContent = String(liveCount);
    $('#heroAtlasCount').textContent = String(config.directoryCount);
    $('[data-scope="live"] span').textContent = String(
      (config.liveCodes || []).length,
    );
    $('[data-scope="all"] span').textContent = String(config.directoryCount);
    renderPicker();
  } catch {
    status.classList.add('is-offline');
    statusText.textContent = 'Engine offline';
    status.title = 'Could not reach the local Kasa server';
  }
}

/* ============================================================
   Static setup & events
   ============================================================ */

function initReveal() {
  const elements = $$('.reveal');
  if (!('IntersectionObserver' in window)) {
    elements.forEach((element) => element.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px' },
  );
  elements.forEach((element) => observer.observe(element));
}

function initMobileMenu() {
  const button = $('#menuButton');
  const menu = $('#mobileMenu');
  button.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  $$('a', menu).forEach((link) => {
    link.addEventListener('click', () => {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-label', 'Open menu');
    });
  });
}

function initTranslator() {
  const input = $('#sourceText');
  const button = $('#translateButton');

  button.addEventListener('click', translate);
  input.addEventListener('input', handleInput);

  input.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      translate();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeHistory();
    }
    const target = event.target;
    const typing =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target?.isContentEditable;
    if (
      event.key === '/' &&
      !typing &&
      !$('#languageDialog').open &&
      !$('#languageDetailDialog').open
    ) {
      event.preventDefault();
      $('#atlas').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => $('#atlasSearch').focus(), 380);
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      if (document.activeElement === input) return;
      translate();
    }
  });

  $('#swapButton').addEventListener('click', () => {
    const previousSource = state.source;
    state.source = state.target;
    state.target = previousSource;

    if (state.lastResult?.translation) {
      input.value = state.lastResult.translation;
      $('#charCount').textContent = `${input.value.length.toLocaleString()} / 1,000`;
      state.lastResult = null;
      showResultState('empty');
      resetFeedback();
    }

    updateLanguageUI();
    if (input.value.trim()) scheduleTranslation(0);
    input.focus();
  });

  $('#clearButton').addEventListener('click', () => {
    input.value = '';
    handleInput();
    state.lastResult = null;
    showResultState('empty');
    resetFeedback();
    $('#resultProvider').textContent = '';
    input.focus();
  });

  $$('.sample-link').forEach((link) => {
    link.addEventListener('click', () => {
      input.value = link.dataset.sample || '';
      handleInput();
      scheduleTranslation(120);
      input.focus();
    });
  });

  $('#copyButton').addEventListener('click', () => {
    if (state.lastResult?.translation) {
      copyText(state.lastResult.translation, 'Translation copied.');
    }
  });

  $('#shareButton').addEventListener('click', shareTranslation);

  $('#listenButton').addEventListener('click', () => {
    if (state.lastResult?.translation) {
      speak(
        state.lastResult.translation,
        state.target,
        $('#listenButton'),
      );
    }
  });

  $('#feedbackUp').addEventListener('click', () => sendFeedback('up'));
  $('#feedbackDown').addEventListener('click', () => sendFeedback('down'));

  $('#errorAction').addEventListener('click', () => {
    if ($('#errorAction').dataset.action === 'choose') {
      openLanguagePicker('target');
    } else {
      translate();
    }
  });

  $('#sourceSelect').addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openLanguagePicker('source');
    }
  });
  $('#targetSelect').addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openLanguagePicker('target');
    }
  });
}

function initPhrasebook() {
  renderPhrasebookSelect();
  renderCategoryTabs();
  renderPhrasebook();

  $('#categoryTabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-category]');
    if (!tab) return;
    state.category = tab.dataset.category;
    localStorage.setItem(STORAGE_KEYS.phraseCategory, state.category);
    renderPhrasebook();
  });

  $('#phraseLanguageSelect').addEventListener('change', (event) => {
    state.phraseLanguage = event.target.value;
    localStorage.setItem(STORAGE_KEYS.phraseLanguage, state.phraseLanguage);
    renderPhrasebook();
  });

  $('#phraseFeedbackButton').addEventListener('click', async () => {
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'phrasebook-review-request',
          language: state.phraseLanguage,
          message: `Speaker review requested for the ${state.category} phrasebook.`,
        }),
      });
      toast('Thank you — the phrasebook has been flagged for speaker review.');
    } catch {
      toast('Could not save that request. Please try again.', 'error');
    }
  });
}

function initFooter() {
  $('#footerYear').textContent = String(new Date().getFullYear());
  $('#footerRequestLanguage')?.addEventListener('click', () => {
    state.pickerScope = 'all';
    openLanguagePicker('target');
    state.pickerScope = 'all';
    renderPicker();
  });
}

function init() {
  initTheme();
  updateLanguageUI();
  renderLiveChips();
  initLanguagePickers();
  initTranslator();
  initPhrasebook();
  initAtlas();
  initHistory();
  initMobileMenu();
  initFooter();
  initReveal();
  loadConfig();
  showResultState('empty');

  const input = $('#sourceText');
  setTimeout(() => {
    if (!input.value) input.focus({ preventScroll: true });
  }, 600);
}

init();
