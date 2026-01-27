// Production Popup Script for Time Scrubber
// Enterprise-grade security and user experience

'use strict';

// Security configuration
const SECURITY_CONFIG = {
    MAX_RETRIES: 3,
    TIMEOUT: 5000,
    ALLOWED_PROTOCOLS: ['https:', 'chrome-extension:']
};

// Application state
const AppState = {
    isLoaded: false,
    healthStatus: null,
    apiConfigured: false,
    currentTab: null
};

// Security utilities
const SecurityUtils = {
    sanitizeString(input) {
        if (typeof input !== 'string') return '';
        return input.replace(/[<>'"&]/g, (char) => {
            const entities = { '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '&': '&amp;' };
            return entities[char] || char;
        });
    },

    validateUrl(url) {
        try {
            const urlObj = new URL(url);
            return SECURITY_CONFIG.ALLOWED_PROTOCOLS.includes(urlObj.protocol);
        } catch {
            return false;
        }
    }
};

// Production logging
const Logger = {
    log(level, message, data = {}) {
        try {
            const timestamp = new Date().toISOString();
            console[level](`🗺️ [POPUP] [${timestamp}] ${message}`, data);
        } catch (error) {
            console.error('🗺️ Popup logging failed:', error.message);
        }
    },

    info: (msg, data) => Logger.log('log', msg, data),
    warn: (msg, data) => Logger.log('warn', msg, data),
    error: (msg, data) => Logger.log('error', msg, data)
};

// UI Management
const UI = {
    elements: {},

    init() {
        this.elements = {
            loading: document.getElementById('loading'),
            mainContent: document.getElementById('main-content'),
            extensionStatus: document.getElementById('extension-status'),
            apiStatus: document.getElementById('api-status'),
            securityStatus: document.getElementById('security-status'),
            pageStatus: document.getElementById('page-status'),
            openOptions: document.getElementById('open-options'),
            testExtension: document.getElementById('test-extension'),
            openMaps: document.getElementById('open-maps'),
            helpLink: document.getElementById('help-link'),
            privacyLink: document.getElementById('privacy-link'),
            feedbackLink: document.getElementById('feedback-link')
        };

        this.attachEventListeners();
        Logger.info('UI initialized');
    },

    showLoading(show = true) {
        if (this.elements.loading && this.elements.mainContent) {
            this.elements.loading.style.display = show ? 'block' : 'none';
            this.elements.mainContent.style.display = show ? 'none' : 'block';
        }
    },

    updateStatus(element, text, type = 'success') {
        if (!element) return;

        element.textContent = SecurityUtils.sanitizeString(text);
        element.className = `status-value ${type}`;
    },

    showError(message) {
        Logger.error('UI Error', { message });

        if (this.elements.mainContent) {
            this.elements.mainContent.innerHTML = `
                <div style="text-align: center; padding: 20px;">
                    <div style="color: #d33b2c; font-size: 16px; margin-bottom: 10px;">⚠️</div>
                    <div style="color: #d33b2c; font-size: 14px;">${SecurityUtils.sanitizeString(message)}</div>
                    <button onclick="location.reload()" style="margin-top: 15px; padding: 8px 16px; border: none; background: #1a73e8; color: white; border-radius: 4px; cursor: pointer;">
                        Retry
                    </button>
                </div>
            `;
        }
    },

    attachEventListeners() {
        // Settings button
        if (this.elements.openOptions) {
            this.elements.openOptions.addEventListener('click', () => {
                chrome.runtime.openOptionsPage();
                window.close();
            });
        }

        // Test extension button
        if (this.elements.testExtension) {
            this.elements.testExtension.addEventListener('click', () => {
                this.testExtension();
            });
        }

        // Open Google Maps button
        if (this.elements.openMaps) {
            this.elements.openMaps.addEventListener('click', () => {
                this.openGoogleMaps();
            });
        }

        // Footer links
        if (this.elements.helpLink) {
            this.elements.helpLink.addEventListener('click', (e) => {
                e.preventDefault();
                this.openHelp();
            });
        }

        if (this.elements.privacyLink) {
            this.elements.privacyLink.addEventListener('click', (e) => {
                e.preventDefault();
                this.openPrivacy();
            });
        }

        if (this.elements.feedbackLink) {
            this.elements.feedbackLink.addEventListener('click', (e) => {
                e.preventDefault();
                this.openFeedback();
            });
        }
    },

    async testExtension() {
        try {
            this.elements.testExtension.textContent = 'Testing...';
            this.elements.testExtension.disabled = true;

            // Test background script health
            const response = await chrome.runtime.sendMessage({ action: 'health' });

            if (response && response.success) {
                this.elements.testExtension.textContent = '✅ Working';
                this.elements.testExtension.style.background = '#34a853';

                setTimeout(() => {
                    this.elements.testExtension.textContent = '🧪 Test Extension';
                    this.elements.testExtension.style.background = '';
                    this.elements.testExtension.disabled = false;
                }, 2000);
            } else {
                throw new Error('Health check failed');
            }
        } catch (error) {
            Logger.error('Extension test failed', { error: error.message });
            this.elements.testExtension.textContent = '❌ Error';
            this.elements.testExtension.style.background = '#ea4335';

            setTimeout(() => {
                this.elements.testExtension.textContent = '🧪 Test Extension';
                this.elements.testExtension.style.background = '';
                this.elements.testExtension.disabled = false;
            }, 3000);
        }
    },

    async openGoogleMaps() {
        try {
            const url = 'https://maps.google.com/';
            await chrome.tabs.create({ url });
            window.close();
        } catch (error) {
            Logger.error('Failed to open Google Maps', { error: error.message });
        }
    },

    openHelp() {
        chrome.tabs.create({
            url: 'https://github.com/anthropics/claude-code/blob/main/README.md'
        });
        window.close();
    },

    openPrivacy() {
        chrome.tabs.create({
            url: 'https://github.com/anthropics/claude-code/blob/main/PRIVACY.md'
        });
        window.close();
    },

    openFeedback() {
        chrome.tabs.create({
            url: 'https://github.com/anthropics/claude-code/issues'
        });
        window.close();
    }
};

// Status checker
const StatusChecker = {
    async checkAll() {
        try {
            await Promise.all([
                this.checkExtensionHealth(),
                this.checkApiConfiguration(),
                this.checkCurrentPage()
            ]);
        } catch (error) {
            Logger.error('Status check failed', { error: error.message });
            throw error;
        }
    },

    async checkExtensionHealth() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'health' });

            if (response && response.success) {
                UI.updateStatus(UI.elements.extensionStatus, 'Active', 'success');
                AppState.healthStatus = 'healthy';
                Logger.info('Extension health check passed');
            } else {
                throw new Error('Health check returned invalid response');
            }
        } catch (error) {
            UI.updateStatus(UI.elements.extensionStatus, 'Error', 'error');
            AppState.healthStatus = 'unhealthy';
            Logger.error('Extension health check failed', { error: error.message });
        }
    },

    async checkApiConfiguration() {
        try {
            const result = await chrome.storage.sync.get(['googleApiKey']);
            const hasApiKey = result.googleApiKey && result.googleApiKey.length > 10;

            if (hasApiKey) {
                // Validate API key format
                const isValidFormat = /^AIza[0-9A-Za-z-_]{35}$/.test(result.googleApiKey);

                if (isValidFormat) {
                    UI.updateStatus(UI.elements.apiStatus, 'Configured', 'success');
                    AppState.apiConfigured = true;
                } else {
                    UI.updateStatus(UI.elements.apiStatus, 'Invalid Key', 'error');
                    AppState.apiConfigured = false;
                }
            } else {
                UI.updateStatus(UI.elements.apiStatus, 'Demo Mode', 'warning');
                AppState.apiConfigured = false;
            }

            Logger.info('API configuration checked', { configured: AppState.apiConfigured });
        } catch (error) {
            UI.updateStatus(UI.elements.apiStatus, 'Error', 'error');
            Logger.error('API configuration check failed', { error: error.message });
        }
    },

    async checkCurrentPage() {
        try {
            const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
            AppState.currentTab = tabs[0];

            if (!AppState.currentTab) {
                UI.updateStatus(UI.elements.pageStatus, 'Unknown', 'warning');
                return;
            }

            const url = AppState.currentTab.url;

            if (!SecurityUtils.validateUrl(url)) {
                UI.updateStatus(UI.elements.pageStatus, 'Invalid URL', 'error');
                return;
            }

            if (url.includes('maps.google.com')) {
                if (url.includes('/dir/') || url.includes('directions')) {
                    UI.updateStatus(UI.elements.pageStatus, 'Ready', 'success');
                } else {
                    UI.updateStatus(UI.elements.pageStatus, 'Need Directions', 'warning');
                }
            } else {
                UI.updateStatus(UI.elements.pageStatus, 'Not Google Maps', 'warning');
            }

            Logger.info('Page compatibility checked', {
                url: url.slice(0, 50) + '...',
                isGoogleMaps: url.includes('maps.google.com')
            });

        } catch (error) {
            UI.updateStatus(UI.elements.pageStatus, 'Error', 'error');
            Logger.error('Page check failed', { error: error.message });
        }
    }
};

// Main application
const PopupApp = {
    async init() {
        try {
            Logger.info('Popup initializing');

            // Initialize UI
            UI.init();
            UI.showLoading(true);

            // Check permissions
            const hasPermissions = await this.checkPermissions();
            if (!hasPermissions) {
                throw new Error('Required permissions not granted');
            }

            // Run status checks
            await StatusChecker.checkAll();

            // Show main content
            UI.showLoading(false);
            AppState.isLoaded = true;

            Logger.info('Popup initialized successfully');

        } catch (error) {
            Logger.error('Popup initialization failed', { error: error.message });
            UI.showError('Failed to load extension status. Please try refreshing.');
        }
    },

    async checkPermissions() {
        try {
            const permissions = await chrome.permissions.getAll();
            const requiredPermissions = ['storage'];

            const hasRequired = requiredPermissions.every(perm =>
                permissions.permissions.includes(perm)
            );

            if (!hasRequired) {
                Logger.warn('Missing required permissions', {
                    required: requiredPermissions,
                    current: permissions.permissions
                });
                return false;
            }

            return true;
        } catch (error) {
            Logger.error('Permission check failed', { error: error.message });
            return false;
        }
    }
};

// Error boundary
window.addEventListener('error', (event) => {
    Logger.error('Unhandled popup error', {
        message: event.message,
        filename: event.filename,
        lineno: event.lineno
    });
});

window.addEventListener('unhandledrejection', (event) => {
    Logger.error('Unhandled popup promise rejection', {
        reason: event.reason?.message || event.reason
    });
});

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => PopupApp.init());
} else {
    PopupApp.init();
}

// Export for debugging
window.TimeScrubberPopup = {
    getState: () => AppState,
    recheck: () => StatusChecker.checkAll(),
    test: () => UI.testExtension()
};

Logger.info('Popup script loaded');