// Background script for Maps Time Scrubber - Production Version
// Enterprise-grade security and error handling

'use strict';

// Security configuration
const SECURITY_CONFIG = {
    CACHE_DURATION: 20 * 60 * 1000, // 20 minutes (for fresher traffic data)
    RATE_LIMIT_WINDOW: 60000, // 1 minute
    MAX_REQUESTS_PER_MINUTE: 10,
    MAX_CACHE_SIZE: 1000,
    MAX_STRING_LENGTH: 2000,
    API_TIMEOUT: 10000, // 10 seconds
    ALLOWED_ORIGINS: ['https://maps.google.com', 'https://www.google.com'],
    REQUIRED_PERMISSIONS: ['storage']
};

// Production state management
const AppState = {
    isInitialized: false,
    totalRequests: 0,
    errorCount: 0,
    lastCleanup: Date.now(),
    version: '1.0.0'
};

// Secure caching system
const secureCache = new Map();
const rateLimiter = new Map();

// Production logging system
const Logger = {
    levels: { ERROR: 0, WARN: 1, INFO: 2, DEBUG: 3 },
    currentLevel: 2, // INFO in production

    log(level, message, data = {}) {
        if (this.levels[level] <= this.currentLevel) {
            try {
                const timestamp = new Date().toISOString();
                const sanitizedData = this.sanitizeLogData(data);
                console[level.toLowerCase()](`🗺️ [${timestamp}] [${level}] ${message}`, sanitizedData);
            } catch (error) {
                console.error('🗺️ Logging failed:', error.message);
            }
        }
    },

    sanitizeLogData(data) {
        const result = {};
        for (const [key, value] of Object.entries(data)) {
            if (typeof value === 'string') {
                result[key] = value.slice(0, 100);
            } else if (typeof value === 'object' && value !== null) {
                result[key] = '[Object]';
            } else {
                result[key] = value;
            }
        }
        return result;
    },

    error: (msg, data) => Logger.log('ERROR', msg, data),
    warn: (msg, data) => Logger.log('WARN', msg, data),
    info: (msg, data) => Logger.log('INFO', msg, data),
    debug: (msg, data) => Logger.log('DEBUG', msg, data)
};

// Input validation and sanitization
const SecurityUtils = {
    validateString(input, maxLength = SECURITY_CONFIG.MAX_STRING_LENGTH) {
        return typeof input === 'string' && input.length <= maxLength && input.trim().length > 0;
    },

    sanitizeString(input) {
        if (typeof input !== 'string') return '';
        return input.slice(0, SECURITY_CONFIG.MAX_STRING_LENGTH).trim();
    },

    validateRequest(request) {
        try {
            if (!request || typeof request !== 'object') return false;

            // Allow openOptions and health actions without additional validation
            if (request.action === 'openOptions' || request.action === 'health') {
                return true;
            }

            if (request.action === 'getRouteData') {
                const valid = this.validateString(request.origin) &&
                       this.validateString(request.destination) &&
                       typeof request.departureTime === 'number' &&
                       request.departureTime > 0;

                // currentDuration is optional but must be a number if provided
                if (request.currentDuration !== undefined && request.currentDuration !== null) {
                    return valid && typeof request.currentDuration === 'number' && request.currentDuration > 0;
                }

                return valid;
            }

            return false;
        } catch (error) {
            Logger.error('Request validation failed', { error: error.message });
            return false;
        }
    },

    validateOrigin(sender) {
        try {
            // Allow messages from extension popup (no tab)
            if (!sender?.tab) {
                return true; // Extension popup/options page
            }

            // Validate tab URLs
            if (!sender.tab.url) return false;
            const url = new URL(sender.tab.url);
            return SECURITY_CONFIG.ALLOWED_ORIGINS.some(origin => url.origin === origin);
        } catch (error) {
            Logger.warn('Origin validation failed', { error: error.message });
            return false;
        }
    }
};

// Production-ready cache management
const CacheManager = {
    get(key) {
        try {
            const cached = secureCache.get(key);
            if (cached && Date.now() - cached.timestamp < SECURITY_CONFIG.CACHE_DURATION) {
                return cached.data;
            }

            if (cached) {
                secureCache.delete(key);
            }

            return null;
        } catch (error) {
            Logger.error('Cache read error', { error: error.message });
            return null;
        }
    },

    set(key, data) {
        try {
            // Enforce cache size limits
            if (secureCache.size >= SECURITY_CONFIG.MAX_CACHE_SIZE) {
                const oldestKey = secureCache.keys().next().value;
                if (oldestKey) {
                    secureCache.delete(oldestKey);
                }
            }

            secureCache.set(key, {
                data: data,
                timestamp: Date.now()
            });
        } catch (error) {
            Logger.error('Cache write error', { error: error.message });
        }
    },

    clear() {
        secureCache.clear();
        Logger.info('Cache cleared');
    },

    cleanup() {
        const now = Date.now();
        for (const [key, value] of secureCache.entries()) {
            if (now - value.timestamp > SECURITY_CONFIG.CACHE_DURATION) {
                secureCache.delete(key);
            }
        }
    }
};

// Enhanced rate limiting with security
const RateLimiter = {
    check(clientId) {
        try {
            const now = Date.now();
            const clientRequests = rateLimiter.get(clientId) || [];

            // Remove old requests outside the window
            const recentRequests = clientRequests.filter(
                timestamp => now - timestamp < SECURITY_CONFIG.RATE_LIMIT_WINDOW
            );

            if (recentRequests.length >= SECURITY_CONFIG.MAX_REQUESTS_PER_MINUTE) {
                Logger.warn('Rate limit exceeded', { clientId, requests: recentRequests.length });
                return false;
            }

            recentRequests.push(now);
            rateLimiter.set(clientId, recentRequests);
            return true;
        } catch (error) {
            Logger.error('Rate limiting failed', { error: error.message });
            return false;
        }
    },

    cleanup() {
        const now = Date.now();
        for (const [clientId, requests] of rateLimiter.entries()) {
            const recentRequests = requests.filter(
                timestamp => now - timestamp < SECURITY_CONFIG.RATE_LIMIT_WINDOW
            );

            if (recentRequests.length === 0) {
                rateLimiter.delete(clientId);
            } else {
                rateLimiter.set(clientId, recentRequests);
            }
        }
    }
};

// Extension lifecycle management
chrome.runtime.onInstalled.addListener(async (details) => {
    try {
        Logger.info('Extension installed/updated', {
            reason: details.reason,
            version: AppState.version
        });

        // Clear old cache on install/update
        if (details.reason === 'install' || details.reason === 'update') {
            await chrome.storage.local.clear();
            CacheManager.clear();
            Logger.info('Cache cleared on install/update');
        }

        AppState.isInitialized = true;
    } catch (error) {
        Logger.error('Installation handler failed', { error: error.message });
    }
});

// Secure message handler
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    try {
        // Validate request origin
        if (!SecurityUtils.validateOrigin(sender)) {
            Logger.warn('Invalid origin', { origin: sender?.tab?.url });
            sendResponse({ success: false, error: 'Invalid origin' });
            return false;
        }

        // Validate request structure
        if (!SecurityUtils.validateRequest(request)) {
            Logger.warn('Invalid request', { action: request?.action });
            sendResponse({ success: false, error: 'Invalid request' });
            return false;
        }

        AppState.totalRequests++;

        // Route data requests
        if (request.action === 'getRouteData') {
            Logger.info('Route data requested', {
                hasOrigin: !!request.origin,
                hasDestination: !!request.destination
            });

            handleRouteDataRequest(request, sendResponse);
            return true; // Keep message channel open for async response
        }

        // Health check
        if (request.action === 'health') {
            sendResponse({
                success: true,
                health: 'ok',
                version: AppState.version,
                uptime: Date.now() - AppState.lastCleanup
            });
            return false;
        }

        // Open options page
        if (request.action === 'openOptions') {
            Logger.info('Opening options page');
            try {
                chrome.runtime.openOptionsPage(() => {
                    if (chrome.runtime.lastError) {
                        Logger.error('Failed to open options page', { error: chrome.runtime.lastError.message });
                        sendResponse({ success: false, error: chrome.runtime.lastError.message });
                    } else {
                        Logger.info('Options page opened successfully');
                        sendResponse({ success: true });
                    }
                });
                return true; // Keep channel open for async response
            } catch (error) {
                Logger.error('Exception opening options page', { error: error.message });
                sendResponse({ success: false, error: error.message });
                return false;
            }
        }

        // Unknown action
        Logger.warn('Unknown action', { action: request.action });
        sendResponse({ success: false, error: 'Unknown action' });
        return false;

    } catch (error) {
        Logger.error('Message handler failed', { error: error.message });
        AppState.errorCount++;
        sendResponse({ success: false, error: 'Internal error' });
        return false;
    }
});

// Secure route data request handler
async function handleRouteDataRequest(request, sendResponse) {
    try {
        const { origin, destination, departureTime, currentDuration } = request;

        // Sanitize inputs
        const cleanOrigin = SecurityUtils.sanitizeString(origin);
        const cleanDestination = SecurityUtils.sanitizeString(destination);

        if (!cleanOrigin || !cleanDestination) {
            Logger.warn('Invalid route parameters');
            sendResponse({
                success: false,
                error: 'Invalid route parameters'
            });
            return;
        }

        // Enhanced rate limiting
        const clientId = `global-${Date.now() % 1000}`; // Simple client identification
        if (!RateLimiter.check(clientId)) {
            Logger.warn('Rate limit exceeded, returning mock data');
            const mockData = generateSecureMockData(departureTime, currentDuration);
            sendResponse({
                success: true,
                ...mockData,
                mock: true,
                rateLimited: true
            });
            return;
        }

        // Secure cache lookup
        const cacheKey = `${cleanOrigin}|${cleanDestination}|${Math.floor(departureTime / 300000)}`;
        const cached = CacheManager.get(cacheKey);

        if (cached) {
            Logger.info('Returning cached data');
            sendResponse({
                success: true,
                ...cached,
                cached: true
            });
            return;
        }

        // Secure API key retrieval
        const apiKey = await getSecureApiKey();

        if (!apiKey) {
            Logger.info('No API key configured, using demo data', { currentDuration });
            const mockData = generateSecureMockData(departureTime, currentDuration);
            Logger.info('Generated mock data', mockData);
            sendResponse({
                success: true,
                ...mockData,
                mock: true
            });
            return;
        }

        // Make secure API call
        Logger.info('Calling Google Maps API');
        const routeData = await fetchSecureRouteData(cleanOrigin, cleanDestination, departureTime, apiKey);
        Logger.info('API call successful', { duration: routeData.duration });

        // Cache the result
        CacheManager.set(cacheKey, routeData);

        sendResponse({
            success: true,
            ...routeData,
            mock: false
        });

    } catch (error) {
        Logger.error('Route data request failed', { error: error.message });
        AppState.errorCount++;

        // Secure fallback to mock data
        const mockData = generateSecureMockData(request.departureTime || Date.now(), request.currentDuration);
        sendResponse({
            success: true,
            ...mockData,
            mock: true,
            error: 'Fallback to demo data'
        });
    }
}

// Secure API key retrieval
async function getSecureApiKey() {
    try {
        const result = await chrome.storage.sync.get(['googleApiKey']);
        const apiKey = result.googleApiKey;

        Logger.info('API key check', {
            hasKey: !!apiKey,
            keyLength: apiKey ? apiKey.length : 0
        });

        if (!apiKey || typeof apiKey !== 'string' || apiKey.length < 10) {
            Logger.info('No valid API key found');
            return null;
        }

        // Basic API key format validation
        if (!/^AIza[0-9A-Za-z-_]{35}$/.test(apiKey)) {
            Logger.warn('Invalid API key format');
            return null;
        }

        Logger.info('Valid API key found');
        return apiKey;
    } catch (error) {
        Logger.error('Failed to retrieve API key', { error: error.message });
        return null;
    }
}

// Secure API request with timeout and validation
async function fetchSecureRouteData(origin, destination, departureTime, apiKey) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SECURITY_CONFIG.API_TIMEOUT);

    try {
        const url = new URL('https://maps.googleapis.com/maps/api/directions/json');
        url.searchParams.set('origin', origin);
        url.searchParams.set('destination', destination);
        url.searchParams.set('departure_time', Math.floor(departureTime / 1000).toString());
        url.searchParams.set('traffic_model', 'best_guess');
        url.searchParams.set('key', apiKey);

        const response = await fetch(url.toString(), {
            signal: controller.signal,
            headers: {
                'User-Agent': 'Time Scrubber Extension v1.0.0'
            }
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        if (data.status !== 'OK') {
            throw new Error(`API Error: ${data.status} - ${data.error_message || 'Unknown error'}`);
        }

        if (!data.routes || data.routes.length === 0) {
            throw new Error('No route data available');
        }

        // Parse all alternative routes
        const allRoutes = data.routes.map((route, index) => {
            const leg = route.legs?.[0];
            if (!leg) return null;

            return {
                index,
                duration: leg.duration_in_traffic ?
                    SecurityUtils.sanitizeString(leg.duration_in_traffic.text) :
                    SecurityUtils.sanitizeString(leg.duration.text),
                durationValue: leg.duration_in_traffic ?
                    leg.duration_in_traffic.value :
                    leg.duration.value,
                distance: SecurityUtils.sanitizeString(leg.distance.text),
                distanceValue: leg.distance.value,
                summary: route.summary ? SecurityUtils.sanitizeString(route.summary) : ''
            };
        }).filter(r => r !== null);

        if (allRoutes.length === 0) {
            throw new Error('No valid routes found');
        }

        // Use the fastest route as primary
        allRoutes.sort((a, b) => a.durationValue - b.durationValue);
        const fastestRoute = allRoutes[0];

        // Add alternative route info if multiple routes exist
        let durationText = fastestRoute.duration;
        if (allRoutes.length > 1) {
            const slowestRoute = allRoutes[allRoutes.length - 1];
            if (slowestRoute.durationValue !== fastestRoute.durationValue) {
                durationText += ` (${allRoutes.length} routes)`;
            }
        }

        return {
            duration: durationText,
            durationValue: fastestRoute.durationValue,
            distance: fastestRoute.distance,
            distanceValue: fastestRoute.distanceValue,
            alternativeRoutes: allRoutes.length,
            routeRange: allRoutes.length > 1 ? {
                fastest: fastestRoute.duration,
                slowest: allRoutes[allRoutes.length - 1].duration
            } : null
        };

    } catch (error) {
        clearTimeout(timeoutId);

        if (error.name === 'AbortError') {
            throw new Error('API request timeout');
        }

        throw error;
    }
}

async function fetchRouteData(origin, destination, departureTime, apiKey) {
    const url = new URL('https://maps.googleapis.com/maps/api/directions/json');
    url.searchParams.set('origin', origin);
    url.searchParams.set('destination', destination);
    url.searchParams.set('departure_time', Math.floor(departureTime / 1000));
    url.searchParams.set('traffic_model', 'best_guess');
    url.searchParams.set('key', apiKey);

    const response = await fetch(url.toString());
    const data = await response.json();

    if (data.status !== 'OK') {
        throw new Error(`API Error: ${data.status} - ${data.error_message}`);
    }

    if (!data.routes || data.routes.length === 0) {
        throw new Error('No route data available');
    }

    // Parse all alternative routes (same logic as secure version)
    const allRoutes = data.routes.map((route, index) => {
        const leg = route.legs?.[0];
        if (!leg) return null;

        return {
            index,
            duration: leg.duration_in_traffic ?
                leg.duration_in_traffic.text :
                leg.duration.text,
            durationValue: leg.duration_in_traffic ?
                leg.duration_in_traffic.value :
                leg.duration.value,
            distance: leg.distance.text,
            distanceValue: leg.distance.value
        };
    }).filter(r => r !== null);

    if (allRoutes.length === 0) {
        throw new Error('No valid routes found');
    }

    // Use the fastest route as primary
    allRoutes.sort((a, b) => a.durationValue - b.durationValue);
    const fastestRoute = allRoutes[0];

    // Add alternative route info if multiple routes exist
    let durationText = fastestRoute.duration;
    if (allRoutes.length > 1) {
        const slowestRoute = allRoutes[allRoutes.length - 1];
        if (slowestRoute.durationValue !== fastestRoute.durationValue) {
            durationText += ` (${allRoutes.length} routes)`;
        }
    }

    return {
        duration: durationText,
        durationValue: fastestRoute.durationValue,
        distance: fastestRoute.distance,
        distanceValue: fastestRoute.distanceValue,
        alternativeRoutes: allRoutes.length,
        routeRange: allRoutes.length > 1 ? {
            fastest: fastestRoute.duration,
            slowest: allRoutes[allRoutes.length - 1].duration
        } : null
    };
}

// Secure mock data generation with realistic traffic patterns
function generateSecureMockData(departureTime, currentDuration) {
    try {
        const date = new Date(departureTime);
        const hour = date.getHours();
        const dayOfWeek = date.getDay(); // 0 = Sunday, 6 = Saturday

        // Use Google Maps baseline or fallback to 25 minutes
        let baseDuration = currentDuration || 25;
        let trafficMultiplier = 1;

        // If this is for current time (within 30 min), use base with no multiplier
        const now = new Date();
        const isCurrentTime = Math.abs(date.getTime() - now.getTime()) < 30 * 60 * 1000;

        if (isCurrentTime) {
            // For current time, return the Google Maps duration as-is
            trafficMultiplier = 1;
        } else {

            // Simplified traffic patterns for demo mode
            // Note: Real API provides actual Google traffic predictions
            const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
            if (isWeekend) {
                trafficMultiplier = 0.95; // Slightly lighter traffic
            }

            // Weekday traffic patterns - simplified and less aggressive
            if (!isWeekend) {
                if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
                    trafficMultiplier = 1.25; // Peak rush hour
                } else if ((hour >= 6 && hour <= 10) || (hour >= 16 && hour <= 20)) {
                    trafficMultiplier = 1.15; // Moderate traffic
                } else if (hour >= 22 || hour <= 5) {
                    trafficMultiplier = 0.9; // Late night/early morning
                }
            }
        }

        // Add controlled randomness for realism (but less for current time)
        const seed = hour + dayOfWeek; // Deterministic based on time
        const randomFactor = isCurrentTime ? 1.0 : (0.95 + (seed % 10) / 100); // ±5% variation

        const finalDuration = Math.max(5, Math.round(baseDuration * trafficMultiplier * randomFactor));

        // Generate realistic distance based on duration (assume ~40 km/h average city speed)
        const estimatedDistance = (baseDuration / 60) * 40; // km
        const distanceVariation = 0.95 + (seed % 10) / 100;
        const finalDistance = Math.round(estimatedDistance * distanceVariation * 10) / 10;

        return {
            duration: `${finalDuration} min`,
            durationValue: finalDuration * 60,
            distance: `${finalDistance} km`,
            distanceValue: Math.round(finalDistance * 1000)
        };

    } catch (error) {
        Logger.error('Mock data generation failed', { error: error.message });

        // Fallback to safe defaults
        return {
            duration: '25 min',
            durationValue: 1500,
            distance: '26.3 km',
            distanceValue: 26300
        };
    }
}

// Periodic cleanup and maintenance
setInterval(() => {
    try {
        CacheManager.cleanup();
        RateLimiter.cleanup();

        // Log health metrics periodically
        if (AppState.totalRequests % 50 === 0 && AppState.totalRequests > 0) {
            Logger.info('Health check', {
                totalRequests: AppState.totalRequests,
                errorCount: AppState.errorCount,
                cacheSize: secureCache.size,
                rateLimiterSize: rateLimiter.size
            });
        }
    } catch (error) {
        Logger.error('Cleanup failed', { error: error.message });
    }
}, 5 * 60 * 1000); // Every 5 minutes

// Initialize the background script
(function initialize() {
    try {
        Logger.info('Background script initialized', {
            version: AppState.version,
            timestamp: new Date().toISOString()
        });

        // Perform initial cleanup
        CacheManager.cleanup();
        RateLimiter.cleanup();

    } catch (error) {
        Logger.error('Initialization failed', { error: error.message });
    }
})();

// Export for debugging (production-safe)
if (typeof globalThis !== 'undefined') {
    globalThis.TimeScrubberBackground = {
        getStats: () => ({
            version: AppState.version,
            initialized: AppState.isInitialized,
            totalRequests: AppState.totalRequests,
            errorCount: AppState.errorCount,
            cacheSize: secureCache.size,
            rateLimiterSize: rateLimiter.size
        }),
        clearCache: () => CacheManager.clear(),
        health: () => 'OK'
    };
}