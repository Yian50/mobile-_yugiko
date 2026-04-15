(function (global) {
  'use strict';

  const DEFAULT_TIMEOUT = 15000;
  const VALID_APPS = new Set([
    'messages',
    'shop',
    'task',
    'forum',
    'weibo',
    'live',
    'backpack',
    'api',
    'profile',
    'settings',
    'status',
    'diary',
    'watch-live',
    'parallel-events',
  ]);

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function isMobilePhoneReady() {
    return !!(global.mobilePhone && typeof global.mobilePhone.showPhone === 'function');
  }

  async function waitForMobilePhone(timeoutMs = DEFAULT_TIMEOUT) {
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      if (isMobilePhoneReady()) {
        return global.mobilePhone;
      }
      await sleep(200);
    }

    throw new Error('未检测到小手机插件，请先确认 mobile 扩展已经安装并启用。');
  }

  function normalizeAppName(appName) {
    if (!appName) {
      return null;
    }

    const normalized = String(appName).trim().toLowerCase();
    return VALID_APPS.has(normalized) ? normalized : null;
  }

  async function showMobilePhone() {
    const mobilePhone = await waitForMobilePhone();
    mobilePhone.showPhone();
    return mobilePhone;
  }

  async function openMobilePhoneApp(appName = 'profile') {
    const targetApp = normalizeAppName(appName) || 'profile';
    const mobilePhone = await showMobilePhone();
    await sleep(120);
    mobilePhone.openApp(targetApp);
    return targetApp;
  }

  async function openGallery() {
    return openMobilePhoneApp('profile');
  }

  async function toggleMobilePhone() {
    const mobilePhone = await waitForMobilePhone();
    mobilePhone.togglePhone();
    return mobilePhone.isVisible;
  }

  global.MobilePhoneTavernHelper = {
    waitForMobilePhone,
    showMobilePhone,
    openMobilePhoneApp,
    openGallery,
    toggleMobilePhone,
    validApps: Array.from(VALID_APPS),
  };
})(window);
