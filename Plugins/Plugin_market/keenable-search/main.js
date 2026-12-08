/**
 * Keenable Web Search Plugin for ChatRaw
 * Web search with no API key, through Keenable's public endpoint
 * (POST https://api.keenable.ai/v1/search/public, https://docs.keenable.ai)
 *
 * Privacy: Keenable logs search requests (query, results, IP, user agent)
 * on its default policy. https://docs.keenable.ai/data-privacy
 *
 * @version 1.0.0
 * @author ChatRaw
 * @license MIT
 */
(function(ChatRaw) {
    'use strict';

    if (!ChatRaw || !ChatRaw.hooks) {
        console.error('[KeenableSearch] ChatRawPlugin not available');
        return;
    }

    const PLUGIN_ID = 'keenable-search';
    // No key is stored for this service, so the proxy adds no Authorization header.
    const SERVICE_ID = 'keenable';
    const API_URL = 'https://api.keenable.ai/v1/search/public';
    const MAX_SNIPPET = 600;

    let pluginSettings = {
        maxResults: '5'
    };

    const i18n = {
        en: {
            searchResults: 'Web Search Results',
            source: 'Source',
            title: 'Keenable Web Search',
            hint: 'No API key needed. Each message you send while this plugin is enabled is sent to Keenable as a search query. Keenable logs queries on its default policy.',
            privacyLink: 'Keenable data privacy',
            maxResults: 'Max Results',
            cancel: 'Cancel',
            save: 'Save',
            settingsSaved: 'Settings saved',
            saveFailed: 'Save failed'
        },
        zh: {
            searchResults: '网络搜索结果',
            source: '来源',
            title: 'Keenable 联网搜索',
            hint: '无需 API Key。启用本插件后，您发送的每条消息都会作为搜索词发送给 Keenable。Keenable 默认会记录查询。',
            privacyLink: 'Keenable 数据隐私说明',
            maxResults: '结果数量',
            cancel: '取消',
            save: '保存',
            settingsSaved: '设置已保存',
            saveFailed: '保存失败'
        }
    };

    function t(key) {
        const lang = ChatRaw.utils?.getLanguage?.() || 'en';
        return i18n[lang]?.[key] || i18n.en[key] || key;
    }

    // ============ Settings ============

    async function getPluginStatus() {
        try {
            const res = await fetch('/api/plugins');
            if (res.ok) {
                const plugins = await res.json();
                const plugin = plugins.find(p => p.id === PLUGIN_ID);
                if (plugin) {
                    return { enabled: plugin.enabled, settings: plugin.settings_values || {} };
                }
            }
        } catch (e) {
            console.error('[KeenableSearch] Failed to get plugin status:', e);
        }
        return { enabled: false, settings: {} };
    }

    async function loadSettings() {
        const { settings } = await getPluginStatus();
        pluginSettings = { ...pluginSettings, ...settings };
    }

    async function saveSettings() {
        try {
            const res = await fetch(`/api/plugins/${encodeURIComponent(PLUGIN_ID)}/settings`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ settings: pluginSettings })
            });
            if (res.ok) {
                ChatRaw.utils?.showToast?.(t('settingsSaved'), 'success');
                return true;
            }
            const errorData = await res.json().catch(() => ({}));
            throw new Error(errorData.error || 'Save failed');
        } catch (e) {
            console.error('[KeenableSearch] Failed to save settings:', e);
            ChatRaw.utils?.showToast?.(t('saveFailed') + ': ' + e.message, 'error');
            return false;
        }
    }

    // ============ Search ============

    function formatSearchResults(data) {
        const results = (data && Array.isArray(data.results) ? data.results : [])
            .filter(item => item && item.url);
        if (results.length === 0) {
            return '';
        }
        const lines = [`## ${t('searchResults')}\n`];
        results.forEach((item, index) => {
            lines.push(`### ${index + 1}. ${item.title || 'Untitled'}`);
            const snippet = (item.snippet || item.description || '').trim();
            if (snippet) {
                lines.push(snippet.length > MAX_SNIPPET ? snippet.slice(0, MAX_SNIPPET) + '…' : snippet);
            }
            let domain = item.url;
            try {
                domain = new URL(item.url).hostname;
            } catch (e) { /* keep the raw URL */ }
            lines.push(`*${t('source')}: ${domain} | [Link](${item.url})*`);
            lines.push('');
        });
        return lines.join('\n');
    }

    async function performSearch(query, settings) {
        try {
            const result = await ChatRaw.proxy.request({
                serviceId: SERVICE_ID,
                url: API_URL,
                method: 'POST',
                headers: { 'X-Keenable-Title': 'ChatRaw' },
                body: {
                    query: query,
                    max_results: parseInt(settings.maxResults) || 5
                }
            });
            if (result.success && result.data) {
                return formatSearchResults(result.data);
            }
            console.warn('[KeenableSearch] API error:', result.error);
            return '';
        } catch (e) {
            console.error('[KeenableSearch] Search failed:', e);
            return '';
        }
    }

    // ============ Settings UI ============

    function createSettingsUI() {
        const options = ['3', '5', '10'].map(v =>
            `<option value="${v}" ${pluginSettings.maxResults === v ? 'selected' : ''}>${v}</option>`
        ).join('');
        return `
            <div class="keenable-settings" style="display:flex; flex-direction:column; height:100%; max-height:70vh;">
                <div style="flex:1; overflow-y:auto; min-height:0;">
                    <div style="padding:20px 24px; border-bottom:1px solid var(--border-color);">
                        <h3 style="margin:0 0 12px 0; font-size:1rem; font-weight:600;">${t('title')}</h3>
                        <p style="margin:0 0 8px 0; font-size:0.85rem; color:var(--text-secondary);">${t('hint')}</p>
                        <a href="https://docs.keenable.ai/data-privacy" target="_blank" rel="noopener noreferrer"
                            style="font-size:0.85rem;">${t('privacyLink')}</a>
                    </div>
                    <div style="padding:20px 24px; border-bottom:1px solid var(--border-color);">
                        <label style="display:block; margin-bottom:8px; font-weight:500;">${t('maxResults')}</label>
                        <select id="keenable-max-results" class="input-minimal"
                            onchange="window._keenablePlugin.updateSetting('maxResults', this.value)"
                            style="width:100%; padding:10px 12px; border:1px solid var(--border-color); border-radius:var(--radius-sm); background:var(--bg-primary);">
                            ${options}
                        </select>
                    </div>
                </div>
                <div style="flex-shrink:0; display:flex; justify-content:flex-end; gap:12px; padding:16px 24px; border-top:1px solid var(--border-color); background:var(--bg-primary);">
                    <button class="btn-secondary" onclick="window._keenablePlugin.closeSettings()"
                        style="padding:10px 24px; border:1px solid var(--border-color); border-radius:var(--radius-sm); background:transparent; cursor:pointer;">
                        ${t('cancel')}
                    </button>
                    <button class="btn-primary" onclick="window._keenablePlugin.saveAllSettings()"
                        style="padding:10px 24px; background:var(--text-primary); color:var(--bg-primary); border:none; border-radius:var(--radius-sm); cursor:pointer; font-weight:500;">
                        ${t('save')}
                    </button>
                </div>
            </div>
        `;
    }

    function closeSettings() {
        const app = document.querySelector('[x-data]');
        if (app && app.__x) {
            app.__x.$data.showPluginSettings = false;
        } else if (app && app._x_dataStack) {
            app._x_dataStack[0].showPluginSettings = false;
        }
    }

    async function saveAllSettings() {
        if (await saveSettings()) {
            closeSettings();
        }
    }

    window._keenablePlugin = {
        updateSetting: (key, value) => {
            pluginSettings[key] = value;
        },
        closeSettings,
        saveAllSettings
    };

    function setupSettingsListener() {
        window.addEventListener('plugin-settings-open', async (event) => {
            if (event.detail?.pluginId === PLUGIN_ID) {
                await loadSettings();
                setTimeout(() => {
                    const container = document.getElementById('plugin-custom-settings-area');
                    if (container) {
                        container.innerHTML = createSettingsUI();
                    }
                }, 100);
            }
        });
    }

    // ============ Hooks ============

    ChatRaw.hooks.register('before_send', {
        priority: 1,
        handler: async (body) => {
            try {
                const { enabled, settings } = await getPluginStatus();
                if (!enabled) {
                    return { success: false };
                }
                const message = body.message;
                if (!message || message.trim().length < 2) {
                    return { success: false };
                }
                const searchContent = await performSearch(message, { ...pluginSettings, ...settings });
                if (!searchContent) {
                    return { success: false };
                }
                return {
                    success: true,
                    body: {
                        web_content: body.web_content
                            ? body.web_content + '\n\n---\n\n' + searchContent
                            : searchContent,
                        web_url: body.web_url ? body.web_url + ', Keenable Search' : 'Keenable Search'
                    }
                };
            } catch (e) {
                console.error('[KeenableSearch] Hook error:', e);
                return { success: false };
            }
        }
    });

    loadSettings();
    setupSettingsListener();
    console.log('[KeenableSearch] Plugin loaded');
})(window.ChatRawPlugin);
