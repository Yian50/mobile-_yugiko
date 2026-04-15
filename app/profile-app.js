// ==SillyTavern Gallery Timeline App==
// @name         Gallery Timeline App for Mobile Extension
// @version      2.0.0
// @description  Collects CGs from chat image links, matches cached image-bed links, and provides a calendar timeline with persistent todos.

if (typeof window.ProfileApp === 'undefined') {
  class ProfileApp {
    constructor() {
      this.storagePrefix = 'mobile-gallery-app';
      this.firstEnterChats = new Set();
      this.eventListenersSetup = false;
      this.collectionSummary = this.createEmptyCollection();
      this.previewImageId = null;
      this.activeChatKey = '';
      this.state = this.createDefaultState('default-chat');

      this.handleMessageEvent = this.handleMessageEvent.bind(this);
      this.handleChatChanged = this.handleChatChanged.bind(this);

      this.init();
    }

    init() {
      this.loadStateForCurrentChat(true);
      this.collectionSummary = this.buildCollectionSummary();
      this.setupEventListeners();
    }

    setupEventListeners() {
      if (this.eventListenersSetup) {
        return;
      }

      const eventSource = window.eventSource;
      const eventTypes = window.event_types;

      if (!eventSource || !eventTypes) {
        setTimeout(() => this.setupEventListeners(), 3000);
        return;
      }

      if (eventTypes.MESSAGE_RECEIVED) {
        eventSource.on(eventTypes.MESSAGE_RECEIVED, this.handleMessageEvent);
      }

      if (eventTypes.CHAT_CHANGED) {
        eventSource.on(eventTypes.CHAT_CHANGED, this.handleChatChanged);
      }

      this.eventListenersSetup = true;
      console.log('[Profile App] Event listeners ready');
    }

    handleMessageEvent() {
      setTimeout(() => {
        this.refreshCollection({ silent: true, rerender: this.isCurrentlyActive() });
      }, 400);
    }

    handleChatChanged() {
      setTimeout(() => {
        this.loadStateForCurrentChat(true);
        this.collectionSummary = this.buildCollectionSummary();

        if (this.isCurrentlyActive()) {
          this.renderIntoAppContent();
        }
      }, 400);
    }

    isCurrentlyActive() {
      const appContent = document.getElementById('app-content');
      return !!appContent && !!appContent.querySelector('.cg-app');
    }

    getAppContent() {
      this.loadStateForCurrentChat();

      if (!this.collectionSummary.chatKey || this.collectionSummary.chatKey !== this.activeChatKey) {
        this.collectionSummary = this.buildCollectionSummary();
      }

      const html = this.renderApp();
      setTimeout(() => this.afterRender(), 0);
      return html;
    }

    afterRender() {
      if (!this.firstEnterChats.has(this.activeChatKey)) {
        this.firstEnterChats.add(this.activeChatKey);
        this.syncCalendarForFirstEnter();
        this.refreshCollection({ silent: true, rerender: true });
      }
    }

    renderIntoAppContent() {
      const appContent = document.getElementById('app-content');
      if (!appContent) {
        return;
      }

      appContent.innerHTML = this.getAppContent();
    }

    createDefaultState(chatKey) {
      const today = this.getTodayISO();
      return {
        chatKey,
        selectedDate: today,
        monthAnchor: this.getMonthAnchor(today),
        todos: [],
        lastEnteredAt: null,
        lastManualRefreshAt: null,
      };
    }

    createEmptyCollection() {
      return {
        chatKey: '',
        chatTitle: '当前会话',
        entries: [],
        cachedImageCount: 0,
        total: 0,
        unlocked: 0,
        locked: 0,
        lastScannedAt: null,
      };
    }

    loadStateForCurrentChat(force = false) {
      const chatContext = this.resolveChatContext();
      if (!force && chatContext.chatKey === this.activeChatKey) {
        return;
      }

      this.activeChatKey = chatContext.chatKey;
      const stored = this.readJson(this.getStateStorageKey(chatContext.chatKey));
      this.state = this.sanitizeState(stored, chatContext.chatKey);
      this.collectionSummary = this.collectionSummary.chatKey === chatContext.chatKey
        ? this.collectionSummary
        : this.createEmptyCollection();
    }

    sanitizeState(value, chatKey) {
      const state = {
        ...this.createDefaultState(chatKey),
        ...(value || {}),
      };

      if (!Array.isArray(state.todos)) {
        state.todos = [];
      }

      state.todos = state.todos
        .filter(item => item && typeof item.text === 'string')
        .map(item => ({
          id: item.id || this.createId('todo'),
          text: item.text.trim(),
          createdAt: item.createdAt || new Date().toISOString(),
        }))
        .filter(item => item.text.length > 0);

      if (!this.isIsoDate(state.selectedDate)) {
        state.selectedDate = this.getTodayISO();
      }

      if (!this.isIsoDate(state.monthAnchor)) {
        state.monthAnchor = this.getMonthAnchor(state.selectedDate);
      }

      state.chatKey = chatKey;
      return state;
    }

    saveState() {
      this.writeJson(this.getStateStorageKey(this.activeChatKey), this.state);
    }

    syncCalendarForFirstEnter() {
      const today = this.getTodayISO();

      if (!this.state.selectedDate || !this.isIsoDate(this.state.selectedDate)) {
        this.state.selectedDate = today;
      }

      if (!this.state.monthAnchor || !this.isIsoDate(this.state.monthAnchor)) {
        this.state.monthAnchor = this.getMonthAnchor(this.state.selectedDate);
      }

      this.state.lastEnteredAt = new Date().toISOString();
      this.saveState();
    }

    refreshCollection({ silent = false, rerender = false } = {}) {
      this.loadStateForCurrentChat();
      this.collectionSummary = this.buildCollectionSummary();
      this.state.lastManualRefreshAt = new Date().toISOString();
      this.saveState();

      if (rerender && this.isCurrentlyActive()) {
        this.renderIntoAppContent();
      }

      if (!silent) {
        this.showToast(
          `相册已刷新，已解锁 ${this.collectionSummary.unlocked}/${this.collectionSummary.total} 张 CG`,
          'success',
        );
      }
    }

    refreshFromUi() {
      this.refreshCollection({ silent: false, rerender: true });
    }

    buildCollectionSummary() {
      const chatContext = this.resolveChatContext();
      const chatEntries = this.extractChatImageEntries();
      const cachedUrls = this.extractCachedImageUrls();
      const cacheIndex = this.createCacheIndex(cachedUrls);

      const entries = chatEntries
        .map(entry => {
          const matches = this.findCacheMatches(entry, cacheIndex);
          return {
            ...entry,
            unlocked: matches.length > 0,
            matchedCache: matches,
          };
        })
        .sort((left, right) => right.orderScore - left.orderScore);

      const unlocked = entries.filter(item => item.unlocked).length;

      return {
        chatKey: chatContext.chatKey,
        chatTitle: chatContext.chatTitle,
        entries,
        cachedImageCount: cachedUrls.length,
        total: entries.length,
        unlocked,
        locked: Math.max(entries.length - unlocked, 0),
        lastScannedAt: new Date().toISOString(),
      };
    }

    renderApp() {
      const summary = this.collectionSummary;
      const selectedDateLabel = this.formatDate(summary.chatKey ? this.state.selectedDate : this.getTodayISO());
      const monthTitle = this.formatMonth(this.state.monthAnchor);
      const preview = this.previewImageId ? summary.entries.find(item => item.id === this.previewImageId) : null;

      return `
        <div class="cg-app">
          <section class="cg-hero">
            <div>
              <div class="cg-eyebrow">CG Collection</div>
              <h2>相册</h2>
              <p>从聊天图片链接中收集 CG，并与本地缓存图床链接自动匹配解锁。</p>
              <div class="cg-chat-name">${this.escapeHtml(summary.chatTitle)}</div>
            </div>
            <div class="cg-hero-actions">
              <button class="cg-action-button" onclick="window.profileApp.refreshFromUi()">刷新相册</button>
              <button class="cg-action-button cg-action-button-secondary" onclick="window.profileApp.jumpToToday()">今天</button>
            </div>
          </section>

          <section class="cg-stats">
            <div class="cg-stat-card">
              <span class="cg-stat-label">收集进度</span>
              <strong>${summary.unlocked}/${summary.total || 0}</strong>
            </div>
            <div class="cg-stat-card">
              <span class="cg-stat-label">已锁定</span>
              <strong>${summary.locked}</strong>
            </div>
            <div class="cg-stat-card">
              <span class="cg-stat-label">缓存图链</span>
              <strong>${summary.cachedImageCount}</strong>
            </div>
          </section>

          <section class="cg-panel cg-calendar-panel">
            <div class="cg-panel-header">
              <div>
                <div class="cg-panel-title">日历栏</div>
                <div class="cg-panel-subtitle">首次进入自动刷新，可手动推进剧情时间线。</div>
              </div>
              <div class="cg-inline-actions">
                <button class="cg-mini-button" onclick="window.profileApp.shiftMonth(-1)">&lt;</button>
                <span class="cg-month-title">${this.escapeHtml(monthTitle)}</span>
                <button class="cg-mini-button" onclick="window.profileApp.shiftMonth(1)">&gt;</button>
              </div>
            </div>

            <div class="cg-timeline-bar">
              <button class="cg-mini-button" onclick="window.profileApp.shiftSelectedDate(-1)">前一天</button>
              <div class="cg-selected-date">${this.escapeHtml(selectedDateLabel)}</div>
              <button class="cg-mini-button" onclick="window.profileApp.shiftSelectedDate(1)">后一天</button>
            </div>

            <div class="cg-calendar-grid">
              ${this.renderWeekdayHeaders()}
              ${this.renderMonthDays()}
            </div>
          </section>

          <section class="cg-panel cg-todo-panel">
            <div class="cg-panel-header">
              <div>
                <div class="cg-panel-title">待办事项</div>
                <div class="cg-panel-subtitle">按当前会话保存，可添加和删除。</div>
              </div>
            </div>

            <div class="cg-todo-input-row">
              <input id="cg-todo-input" class="cg-text-input" type="text" placeholder="输入新的剧情待办..." />
              <button class="cg-action-button" onclick="window.profileApp.addTodoFromInput()">添加</button>
            </div>

            <div class="cg-todo-list">
              ${this.renderTodoList()}
            </div>
          </section>

          <section class="cg-panel cg-gallery-panel">
            <div class="cg-panel-header">
              <div>
                <div class="cg-panel-title">CG 相册</div>
                <div class="cg-panel-subtitle">聊天中识别到的图片链接会出现在这里，匹配到本地缓存图链后自动解锁。</div>
              </div>
            </div>

            <div class="cg-gallery-grid">
              ${this.renderGalleryEntries()}
            </div>
          </section>

          ${preview ? this.renderPreview(preview) : ''}
        </div>
      `;
    }

    renderWeekdayHeaders() {
      return ['一', '二', '三', '四', '五', '六', '日']
        .map(day => `<div class="cg-weekday">${day}</div>`)
        .join('');
    }

    renderMonthDays() {
      const monthDays = this.getMonthGrid(this.state.monthAnchor);
      return monthDays
        .map(day => {
          const classes = ['cg-day'];
          if (!day.isCurrentMonth) {
            classes.push('is-outside');
          }
          if (day.iso === this.state.selectedDate) {
            classes.push('is-selected');
          }
          if (day.iso === this.getTodayISO()) {
            classes.push('is-today');
          }

          return `
            <button class="${classes.join(' ')}" onclick="window.profileApp.selectDate('${day.iso}')">
              <span>${day.day}</span>
            </button>
          `;
        })
        .join('');
    }

    renderTodoList() {
      if (!this.state.todos.length) {
        return `
          <div class="cg-empty-state">
            <div class="cg-empty-title">还没有待办</div>
            <div class="cg-empty-subtitle">可以把剧情节点、约会安排或分支提示记在这里。</div>
          </div>
        `;
      }

      return this.state.todos
        .map(todo => `
          <div class="cg-todo-item">
            <div>
              <div class="cg-todo-text">${this.escapeHtml(todo.text)}</div>
              <div class="cg-todo-meta">创建于 ${this.escapeHtml(this.formatDisplayTime(todo.createdAt))}</div>
            </div>
            <button class="cg-delete-button" onclick="window.profileApp.deleteTodo('${todo.id}')">删除</button>
          </div>
        `)
        .join('');
    }

    renderGalleryEntries() {
      if (!this.collectionSummary.entries.length) {
        return `
          <div class="cg-empty-state cg-gallery-empty">
            <div class="cg-empty-title">还没有识别到聊天图片</div>
            <div class="cg-empty-subtitle">发送或接收带图片链接的消息后，点一次“刷新相册”就会收录。</div>
          </div>
        `;
      }

      return this.collectionSummary.entries
        .map(entry => {
          const classes = ['cg-card'];
          if (!entry.unlocked) {
            classes.push('is-locked');
          }

          const thumb = entry.unlocked
            ? `<img src="${this.escapeAttribute(entry.url)}" alt="${this.escapeAttribute(entry.basename || 'CG')}" />`
            : `<div class="cg-card-placeholder">LOCKED</div>`;

          const status = entry.unlocked ? '已解锁' : '待匹配';
          const cacheText = entry.unlocked
            ? `${entry.matchedCache.length} 个缓存命中`
            : '未匹配到本地缓存图链';

          return `
            <button class="${classes.join(' ')}" onclick="window.profileApp.openPreview('${entry.id}')">
              <div class="cg-card-image">${thumb}</div>
              <div class="cg-card-body">
                <div class="cg-card-status">${status}</div>
                <div class="cg-card-name">${this.escapeHtml(entry.basename || '未命名 CG')}</div>
                <div class="cg-card-meta">${this.escapeHtml(entry.sourceLabel)} · ${this.escapeHtml(entry.displayTime)}</div>
                <div class="cg-card-cache">${this.escapeHtml(cacheText)}</div>
              </div>
            </button>
          `;
        })
        .join('');
    }

    renderPreview(entry) {
      const cacheRows = entry.matchedCache.length
        ? entry.matchedCache
            .map(match => `
              <div class="cg-preview-cache-row">
                <span>${this.escapeHtml(match.storageKey)}</span>
                <code>${this.escapeHtml(match.storagePath)}</code>
              </div>
            `)
            .join('')
        : '<div class="cg-preview-empty">当前还没有找到对应缓存图链。</div>';

      return `
        <div class="cg-preview-overlay" onclick="window.profileApp.closePreview()">
          <div class="cg-preview-dialog" onclick="event.stopPropagation()">
            <button class="cg-preview-close" onclick="window.profileApp.closePreview()">×</button>
            <div class="cg-preview-media">
              ${
                entry.unlocked
                  ? `<img src="${this.escapeAttribute(entry.url)}" alt="${this.escapeAttribute(entry.basename || 'CG 预览')}" />`
                  : '<div class="cg-preview-locked">LOCKED</div>'
              }
            </div>
            <div class="cg-preview-content">
              <div class="cg-preview-title">${this.escapeHtml(entry.basename || '未命名 CG')}</div>
              <div class="cg-preview-meta">${this.escapeHtml(entry.sourceLabel)} · ${this.escapeHtml(entry.displayTime)}</div>
              <div class="cg-preview-url">${this.escapeHtml(entry.url)}</div>
              <div class="cg-preview-section-title">缓存匹配</div>
              <div class="cg-preview-cache-list">${cacheRows}</div>
            </div>
          </div>
        </div>
      `;
    }

    openPreview(entryId) {
      this.previewImageId = entryId;
      this.renderIntoAppContent();
    }

    closePreview() {
      this.previewImageId = null;
      this.renderIntoAppContent();
    }

    addTodoFromInput() {
      const input = document.getElementById('cg-todo-input');
      if (!input) {
        return;
      }

      const text = input.value.trim();
      if (!text) {
        this.showToast('请输入待办内容', 'warning');
        return;
      }

      this.state.todos.unshift({
        id: this.createId('todo'),
        text,
        createdAt: new Date().toISOString(),
      });
      this.saveState();
      this.renderIntoAppContent();
      this.showToast('待办已添加', 'success');
    }

    deleteTodo(todoId) {
      const nextTodos = this.state.todos.filter(item => item.id !== todoId);
      if (nextTodos.length === this.state.todos.length) {
        return;
      }

      this.state.todos = nextTodos;
      this.saveState();
      this.renderIntoAppContent();
      this.showToast('待办已删除', 'success');
    }

    selectDate(isoDate) {
      if (!this.isIsoDate(isoDate)) {
        return;
      }

      this.state.selectedDate = isoDate;
      this.state.monthAnchor = this.getMonthAnchor(isoDate);
      this.saveState();
      this.renderIntoAppContent();
    }

    shiftSelectedDate(deltaDays) {
      const nextDate = this.addDays(this.state.selectedDate, deltaDays);
      this.state.selectedDate = nextDate;
      this.state.monthAnchor = this.getMonthAnchor(nextDate);
      this.saveState();
      this.renderIntoAppContent();
    }

    shiftMonth(deltaMonths) {
      this.state.monthAnchor = this.addMonths(this.state.monthAnchor, deltaMonths);
      this.saveState();
      this.renderIntoAppContent();
    }

    jumpToToday() {
      const today = this.getTodayISO();
      this.state.selectedDate = today;
      this.state.monthAnchor = this.getMonthAnchor(today);
      this.saveState();
      this.renderIntoAppContent();
    }

    extractChatImageEntries() {
      const messages = this.collectChatMessages();
      const entries = new Map();

      messages.forEach((message, messageIndex) => {
        const sender = message?.name || (message?.is_user ? '我' : '对方');
        const timestamp = message?.send_date || message?.timestamp || null;
        const urls = new Set();

        this.extractUrlsFromUnknown(message?.mes, urls);
        this.extractUrlsFromUnknown(message?.extra, urls);
        this.extractUrlsFromUnknown(message?.message, urls);
        this.extractUrlsFromUnknown(message?.content, urls);
        this.extractUrlsFromUnknown(message?.attachments, urls);

        Array.from(urls)
          .filter(url => this.isImageLikeUrl(url))
          .forEach((url, urlIndex) => {
            const absoluteUrl = this.toAbsoluteUrl(url);
            const normalizedUrl = this.normalizeUrl(absoluteUrl);

            if (!normalizedUrl || entries.has(normalizedUrl)) {
              return;
            }

            const orderScore = Number(new Date(timestamp || 0).getTime()) || messageIndex * 100 + urlIndex;
            entries.set(normalizedUrl, {
              id: this.createStableId(normalizedUrl),
              url: absoluteUrl,
              normalizedUrl,
              basename: this.getBaseName(absoluteUrl),
              pathSignature: this.getPathSignature(absoluteUrl),
              sender,
              timestamp,
              displayTime: this.formatDisplayTime(timestamp),
              sourceLabel: this.getSourceLabel(message),
              messageIndex,
              orderScore,
            });
          });
      });

      this.extractDomImageEntries().forEach(entry => {
        if (!entries.has(entry.normalizedUrl)) {
          entries.set(entry.normalizedUrl, entry);
        }
      });

      return Array.from(entries.values());
    }

    collectChatMessages() {
      try {
        if (window.SillyTavern && typeof window.SillyTavern.getContext === 'function') {
          const context = window.SillyTavern.getContext();
          if (context && Array.isArray(context.chat)) {
            return context.chat;
          }
        }
      } catch (error) {
        console.warn('[Profile App] Failed to read SillyTavern context chat', error);
      }

      if (Array.isArray(window.chat)) {
        return window.chat;
      }

      if (window.context && Array.isArray(window.context.chat)) {
        return window.context.chat;
      }

      return [];
    }

    extractDomImageEntries() {
      const entries = [];
      const images = document.querySelectorAll('img.mes_img, .mes img[src], .message img[src]');

      images.forEach((imageElement, index) => {
        const src = imageElement.getAttribute('src') || '';
        if (!this.isImageLikeUrl(src)) {
          return;
        }

        const absoluteUrl = this.toAbsoluteUrl(src);
        const normalizedUrl = this.normalizeUrl(absoluteUrl);
        if (!normalizedUrl) {
          return;
        }

        entries.push({
          id: this.createStableId(normalizedUrl),
          url: absoluteUrl,
          normalizedUrl,
          basename: this.getBaseName(absoluteUrl),
          pathSignature: this.getPathSignature(absoluteUrl),
          sender: '聊天图像',
          timestamp: null,
          displayTime: 'DOM 捕获',
          sourceLabel: '聊天气泡',
          messageIndex: index,
          orderScore: index,
        });
      });

      return entries;
    }

    extractCachedImageUrls() {
      const results = [];
      const seen = new Set();

      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key) {
          continue;
        }

        try {
          const rawValue = localStorage.getItem(key);
          this.extractUrlsFromStorageValue(rawValue, key, results, seen);
        } catch (error) {
          console.warn('[Profile App] Failed to inspect localStorage key', key, error);
        }
      }

      return results;
    }

    extractUrlsFromStorageValue(rawValue, key, results, seen, path = key) {
      if (rawValue == null) {
        return;
      }

      let parsed = rawValue;
      if (typeof rawValue === 'string') {
        const trimmed = rawValue.trim();
        if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
          try {
            parsed = JSON.parse(trimmed);
          } catch (error) {
            parsed = rawValue;
          }
        }
      }

      if (typeof parsed === 'string') {
        const urls = this.extractUrlsFromString(parsed).filter(url => this.isImageLikeUrl(url));
        urls.forEach(url => {
          const absoluteUrl = this.toAbsoluteUrl(url);
          const normalizedUrl = this.normalizeUrl(absoluteUrl);

          if (!normalizedUrl || seen.has(normalizedUrl)) {
            return;
          }

          seen.add(normalizedUrl);
          results.push({
            url: absoluteUrl,
            normalizedUrl,
            basename: this.getBaseName(absoluteUrl),
            pathSignature: this.getPathSignature(absoluteUrl),
            storageKey: key,
            storagePath: path,
          });
        });
        return;
      }

      if (Array.isArray(parsed)) {
        parsed.forEach((item, index) => {
          this.extractUrlsFromStorageValue(item, key, results, seen, `${path}[${index}]`);
        });
        return;
      }

      if (parsed && typeof parsed === 'object') {
        Object.entries(parsed).forEach(([childKey, childValue]) => {
          this.extractUrlsFromStorageValue(childValue, key, results, seen, `${path}.${childKey}`);
        });
      }
    }

    createCacheIndex(cachedUrls) {
      const exact = new Map();
      const signature = new Map();

      cachedUrls.forEach(item => {
        if (!exact.has(item.normalizedUrl)) {
          exact.set(item.normalizedUrl, []);
        }
        exact.get(item.normalizedUrl).push(item);

        if (item.pathSignature) {
          if (!signature.has(item.pathSignature)) {
            signature.set(item.pathSignature, []);
          }
          signature.get(item.pathSignature).push(item);
        }
      });

      return { exact, signature };
    }

    findCacheMatches(entry, cacheIndex) {
      const exactMatches = cacheIndex.exact.get(entry.normalizedUrl) || [];
      if (exactMatches.length > 0) {
        return exactMatches.slice(0, 3);
      }

      const signatureMatches = cacheIndex.signature.get(entry.pathSignature) || [];
      return signatureMatches
        .filter(candidate => candidate.basename === entry.basename)
        .slice(0, 3);
    }

    resolveChatContext() {
      const fallbackTitle = '当前会话';
      let chatTitle = fallbackTitle;
      let chatKey = 'default-chat';

      try {
        if (window.SillyTavern && typeof window.SillyTavern.getContext === 'function') {
          const context = window.SillyTavern.getContext();
          const name = context?.name2 || context?.characterName || context?.chatId || fallbackTitle;
          const chatId = context?.chatId || context?.groupId || name;
          chatTitle = String(name || fallbackTitle);
          chatKey = this.slugify(String(chatId || chatTitle));
        }
      } catch (error) {
        console.warn('[Profile App] Failed to resolve SillyTavern chat context', error);
      }

      if (chatKey === 'default-chat') {
        const nameFromWindow = window.name2 || window.selected_character || window.character_name || fallbackTitle;
        chatTitle = String(nameFromWindow || fallbackTitle);
        chatKey = this.slugify(chatTitle);
      }

      return {
        chatKey: chatKey || 'default-chat',
        chatTitle: chatTitle || fallbackTitle,
      };
    }

    getMonthGrid(anchorIso) {
      const startOfMonth = new Date(`${anchorIso}T00:00:00`);
      const startWeekDay = (startOfMonth.getDay() + 6) % 7;
      const gridStart = new Date(startOfMonth);
      gridStart.setDate(startOfMonth.getDate() - startWeekDay);

      const days = [];
      for (let index = 0; index < 42; index += 1) {
        const current = new Date(gridStart);
        current.setDate(gridStart.getDate() + index);
        days.push({
          iso: this.formatIsoDate(current),
          day: current.getDate(),
          isCurrentMonth: current.getMonth() === startOfMonth.getMonth(),
        });
      }

      return days;
    }

    extractUrlsFromUnknown(value, collector, depth = 0) {
      if (value == null || depth > 4) {
        return;
      }

      if (typeof value === 'string') {
        this.extractUrlsFromString(value).forEach(url => collector.add(url));
        return;
      }

      if (Array.isArray(value)) {
        value.forEach(item => this.extractUrlsFromUnknown(item, collector, depth + 1));
        return;
      }

      if (typeof value === 'object') {
        Object.values(value).forEach(item => this.extractUrlsFromUnknown(item, collector, depth + 1));
      }
    }

    extractUrlsFromString(text) {
      if (!text || typeof text !== 'string') {
        return [];
      }

      const matches = text.match(/https?:\/\/[^\s"'<>\\)\]]+/g) || [];
      const markdownMatches = Array.from(text.matchAll(/\((https?:\/\/[^\s"'<>]+)\)/g)).map(match => match[1]);
      const imageTagMatches = Array.from(text.matchAll(/src=["']([^"']+)["']/g)).map(match => match[1]);

      return [...matches, ...markdownMatches, ...imageTagMatches];
    }

    isImageLikeUrl(url) {
      if (!url || typeof url !== 'string') {
        return false;
      }

      const absoluteUrl = this.toAbsoluteUrl(url);
      const lowered = absoluteUrl.toLowerCase();

      return (
        /\.(png|jpg|jpeg|gif|webp|bmp|svg)(\?|#|$)/i.test(lowered) ||
        lowered.includes('/user/images/') ||
        lowered.includes('/thumbnail') ||
        lowered.includes('image') ||
        lowered.includes('img')
      );
    }

    toAbsoluteUrl(url) {
      try {
        return new URL(url, window.location.origin).href;
      } catch (error) {
        return url;
      }
    }

    normalizeUrl(url) {
      try {
        const parsed = new URL(this.toAbsoluteUrl(url));
        parsed.hash = '';
        parsed.search = '';
        return decodeURIComponent(parsed.href);
      } catch (error) {
        return '';
      }
    }

    getBaseName(url) {
      try {
        const parsed = new URL(this.toAbsoluteUrl(url));
        const parts = parsed.pathname.split('/').filter(Boolean);
        return parts.length ? decodeURIComponent(parts[parts.length - 1]) : parsed.hostname;
      } catch (error) {
        return 'image';
      }
    }

    getPathSignature(url) {
      try {
        const parsed = new URL(this.toAbsoluteUrl(url));
        const parts = parsed.pathname.split('/').filter(Boolean);
        return parts.slice(-2).join('/').toLowerCase();
      } catch (error) {
        return '';
      }
    }

    getSourceLabel(message) {
      if (message?.is_user) {
        return '我方消息';
      }

      if (message?.extra) {
        return '消息附件';
      }

      return '聊天文本';
    }

    createStableId(text) {
      let hash = 0;
      for (let index = 0; index < text.length; index += 1) {
        hash = (hash << 5) - hash + text.charCodeAt(index);
        hash |= 0;
      }
      return `cg-${Math.abs(hash)}`;
    }

    createId(prefix) {
      return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    getStateStorageKey(chatKey) {
      return `${this.storagePrefix}:state:${chatKey}`;
    }

    readJson(key) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (error) {
        console.warn('[Profile App] Failed to read JSON from localStorage', key, error);
        return null;
      }
    }

    writeJson(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (error) {
        console.warn('[Profile App] Failed to write JSON to localStorage', key, error);
      }
    }

    getTodayISO() {
      return this.formatIsoDate(new Date());
    }

    getMonthAnchor(isoDate) {
      return `${isoDate.slice(0, 7)}-01`;
    }

    addDays(isoDate, deltaDays) {
      const date = new Date(`${isoDate}T00:00:00`);
      date.setDate(date.getDate() + deltaDays);
      return this.formatIsoDate(date);
    }

    addMonths(isoDate, deltaMonths) {
      const date = new Date(`${this.getMonthAnchor(isoDate)}T00:00:00`);
      date.setMonth(date.getMonth() + deltaMonths);
      date.setDate(1);
      return this.formatIsoDate(date);
    }

    formatIsoDate(date) {
      const year = date.getFullYear();
      const month = `${date.getMonth() + 1}`.padStart(2, '0');
      const day = `${date.getDate()}`.padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    isIsoDate(value) {
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    }

    formatDate(isoDate) {
      try {
        return new Date(`${isoDate}T00:00:00`).toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'short',
        });
      } catch (error) {
        return isoDate;
      }
    }

    formatMonth(isoDate) {
      try {
        return new Date(`${isoDate}T00:00:00`).toLocaleDateString('zh-CN', {
          year: 'numeric',
          month: 'long',
        });
      } catch (error) {
        return isoDate.slice(0, 7);
      }
    }

    formatDisplayTime(value) {
      if (!value) {
        return '刚刚';
      }

      try {
        return new Date(value).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch (error) {
        return String(value);
      }
    }

    slugify(text) {
      return String(text || 'default-chat')
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'default-chat';
    }

    escapeHtml(text) {
      return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    escapeAttribute(text) {
      return this.escapeHtml(text);
    }

    showToast(message, type = 'info') {
      if (window.showMobileToast) {
        window.showMobileToast(message, type);
        return;
      }

      const toast = document.createElement('div');
      toast.className = `profile-toast profile-toast-${type}`;
      toast.textContent = message;

      Object.assign(toast.style, {
        position: 'fixed',
        top: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        padding: '12px 18px',
        borderRadius: '18px',
        color: '#fff',
        fontSize: '13px',
        background: type === 'success' ? '#1f8f62' : type === 'warning' ? '#dd8a1f' : '#2444c2',
        zIndex: '100000',
        boxShadow: '0 12px 28px rgba(0, 0, 0, 0.28)',
        opacity: '0',
        transition: 'opacity 0.2s ease',
      });

      document.body.appendChild(toast);

      requestAnimationFrame(() => {
        toast.style.opacity = '1';
      });

      setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 200);
      }, 2200);
    }
  }

  window.ProfileApp = ProfileApp;
  window.profileApp = new ProfileApp();
  console.log('[Profile App] Gallery timeline app created');
}
