// Time Scrubber Background Service Worker - v1.3.0
// Integrated rate limiting and smart caching

'use strict';

// Load API key from gitignored config file
// To set up: Copy config.local.example.js to config.local.js and add your key
try {
    importScripts('config.local.js');
} catch (e) {
    console.warn('⚠️ config.local.js not found. Copy config.local.example.js to config.local.js and add your Google Maps API key.');
}

// ============================================================================
// CONFIGURATION
// ============================================================================

function getApiKey() {
    try {
        const key = typeof GOOGLE_MAPS_API_KEY !== 'undefined' ? GOOGLE_MAPS_API_KEY : null;
        if (!key || key === 'YOUR_API_KEY_HERE') {
            console.warn('⚠️ API key not configured. Copy config.local.example.js to config.local.js and add your key.');
            return null;
        }
        return key;
    } catch (error) {
        console.error('Failed to retrieve API key:', error);
        return null;
    }
}

// Rate limiting configuration
const RATE_LIMITS = {
    DAILY_LIMIT: 15,
    WEEKLY_LIMIT: 75,
    BURST_LIMIT: 5,
    BURST_WINDOW: 60000,
    COOLDOWN_DURATION: 300000
};

// Cache configuration
const CACHE_CONFIG = {
    TTL: 3600000,           // 1 hour
    CLEANUP_INTERVAL: 7200000, // 2 hours
    TIME_GRANULARITY: 900000   // 15 minutes
};

// API configuration
const API_CONFIG = {
    TIMEOUT: 10000,
    MAX_STRING_LENGTH: 2000,
    ALLOWED_ORIGINS: ['https://maps.google.com', 'https://www.google.com']
};

// ============================================================================
// STATE MANAGEMENT
// ============================================================================

const AppState = {
    totalRequests: 0,
    cacheHits: 0,
    rateLimitHits: 0,
    errorCount: 0,
    startTime: Date.now()
};

// ============================================================================
// LOGGING
// ============================================================================

const Logger = {
    info: (msg, data = {}) => console.log(`🗺️ [INFO] ${msg}`, data),
    warn: (msg, data = {}) => console.warn(`🗺️ [WARN] ${msg}`, data),
    error: (msg, data = {}) => console.error(`🗺️ [ERROR] ${msg}`, data)
};

// ============================================================================
// UTILITIES
// ============================================================================

function sanitizeString(input, maxLength = API_CONFIG.MAX_STRING_LENGTH) {
    if (typeof input !== 'string') return '';
    return input.slice(0, maxLength).trim();
}

function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function getNextMidnight() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    return tomorrow.getTime();
}

function getNextMonday() {
    const now = new Date();
    const daysUntilMonday = (8 - now.getDay()) % 7 || 7;
    const nextMonday = new Date(now);
    nextMonday.setDate(nextMonday.getDate() + daysUntilMonday);
    nextMonday.setHours(0, 0, 0, 0);
    return nextMonday.getTime();
}

// ============================================================================
// RATE LIMITING
// ============================================================================

async function getUserId() {
    const result = await chrome.storage.local.get(['userId']);
    if (result.userId) return result.userId;

    const userId = generateUUID();
    await chrome.storage.local.set({ userId });
    Logger.info('Generated new user ID:', { id: userId.substring(0, 8) + '...' });
    return userId;
}

async function getUsageStats() {
    const result = await chrome.storage.local.get([
        'dailyCount', 'weeklyCount', 'dailyResetTime', 'weeklyResetTime',
        'burstRequests', 'cooldownUntil'
    ]);

    return {
        dailyCount: result.dailyCount || 0,
        weeklyCount: result.weeklyCount || 0,
        dailyResetTime: result.dailyResetTime || getNextMidnight(),
        weeklyResetTime: result.weeklyResetTime || getNextMonday(),
        burstRequests: result.burstRequests || [],
        cooldownUntil: result.cooldownUntil || 0
    };
}

async function canMakeRequest() {
    const stats = await getUsageStats();
    const now = Date.now();

    // Reset counters if needed
    if (now >= stats.dailyResetTime) {
        stats.dailyCount = 0;
        stats.dailyResetTime = getNextMidnight();
        Logger.info('Daily counter reset');
    }

    if (now >= stats.weeklyResetTime) {
        stats.weeklyCount = 0;
        stats.weeklyResetTime = getNextMonday();
        Logger.info('Weekly counter reset');
    }

    // Check cooldown
    if (now < stats.cooldownUntil) {
        const remainingMinutes = Math.ceil((stats.cooldownUntil - now) / 60000);
        AppState.rateLimitHits++;
        return {
            allowed: false,
            reason: 'cooldown',
            message: `Too many requests. Please wait ${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''}.`,
            resetTime: stats.cooldownUntil
        };
    }

    // Check burst rate
    stats.burstRequests = stats.burstRequests.filter(time => now - time < RATE_LIMITS.BURST_WINDOW);
    if (stats.burstRequests.length >= RATE_LIMITS.BURST_LIMIT) {
        stats.cooldownUntil = now + RATE_LIMITS.COOLDOWN_DURATION;
        await chrome.storage.local.set({ cooldownUntil: stats.cooldownUntil });
        AppState.rateLimitHits++;
        Logger.warn('Burst limit exceeded, entering cooldown');
        return {
            allowed: false,
            reason: 'burst',
            message: 'Too many requests in a short time. Please wait 5 minutes.',
            resetTime: stats.cooldownUntil
        };
    }

    // Check daily limit
    if (stats.dailyCount >= RATE_LIMITS.DAILY_LIMIT) {
        AppState.rateLimitHits++;
        return {
            allowed: false,
            reason: 'daily',
            message: `You've reached today's limit of ${RATE_LIMITS.DAILY_LIMIT} traffic checks. Resets at midnight.`,
            resetTime: stats.dailyResetTime
        };
    }

    // Check weekly limit
    if (stats.weeklyCount >= RATE_LIMITS.WEEKLY_LIMIT) {
        AppState.rateLimitHits++;
        return {
            allowed: false,
            reason: 'weekly',
            message: `You've reached this week's limit of ${RATE_LIMITS.WEEKLY_LIMIT} traffic checks. Resets on Monday.`,
            resetTime: stats.weeklyResetTime
        };
    }

    // All checks passed
    return {
        allowed: true,
        dailyRemaining: RATE_LIMITS.DAILY_LIMIT - stats.dailyCount,
        weeklyRemaining: RATE_LIMITS.WEEKLY_LIMIT - stats.weeklyCount
    };
}

async function recordRequest() {
    const stats = await getUsageStats();
    const now = Date.now();

    stats.dailyCount++;
    stats.weeklyCount++;
    stats.burstRequests.push(now);

    await chrome.storage.local.set({
        dailyCount: stats.dailyCount,
        weeklyCount: stats.weeklyCount,
        dailyResetTime: stats.dailyResetTime,
        weeklyResetTime: stats.weeklyResetTime,
        burstRequests: stats.burstRequests
    });

    Logger.info('Request recorded', {
        daily: `${stats.dailyCount}/${RATE_LIMITS.DAILY_LIMIT}`,
        weekly: `${stats.weeklyCount}/${RATE_LIMITS.WEEKLY_LIMIT}`
    });
}

// ============================================================================
// SMART CACHING
// ============================================================================

function roundToGranularity(timestamp) {
    return Math.floor(timestamp / CACHE_CONFIG.TIME_GRANULARITY) * CACHE_CONFIG.TIME_GRANULARITY;
}

function generateCacheKey(origin, destination, departureTime) {
    const roundedTime = roundToGranularity(departureTime);
    const cleanOrigin = origin.toLowerCase().trim().replace(/\s+/g, '_');
    const cleanDestination = destination.toLowerCase().trim().replace(/\s+/g, '_');
    return `route_${cleanOrigin}_${cleanDestination}_${roundedTime}`;
}

async function getFromCache(origin, destination, departureTime) {
    try {
        const key = generateCacheKey(origin, destination, departureTime);
        const result = await chrome.storage.local.get([key]);

        if (!result[key]) return null;

        const cached = result[key];
        const age = Date.now() - cached.timestamp;

        if (age > CACHE_CONFIG.TTL) {
            await chrome.storage.local.remove([key]);
            return null;
        }

        AppState.cacheHits++;
        Logger.info('Cache hit', { key, ageMinutes: Math.floor(age / 60000) });
        return cached.data;
    } catch (error) {
        Logger.error('Cache get error:', error);
        return null;
    }
}

async function saveToCache(origin, destination, departureTime, data) {
    try {
        const key = generateCacheKey(origin, destination, departureTime);
        const entry = {
            data,
            timestamp: Date.now(),
            origin,
            destination,
            departureTime
        };

        await chrome.storage.local.set({ [key]: entry });
        Logger.info('Cached', { key });
    } catch (error) {
        Logger.error('Cache set error:', error);
    }
}

async function cleanupCache() {
    try {
        const all = await chrome.storage.local.get(null);
        const now = Date.now();
        const expiredKeys = [];

        for (const [key, value] of Object.entries(all)) {
            if (!key.startsWith('route_')) continue;
            if (value.timestamp && now - value.timestamp > CACHE_CONFIG.CLEANUP_INTERVAL) {
                expiredKeys.push(key);
            }
        }

        if (expiredKeys.length > 0) {
            await chrome.storage.local.remove(expiredKeys);
            Logger.info('Cleaned up cache', { removed: expiredKeys.length });
        }
    } catch (error) {
        Logger.error('Cache cleanup error:', error);
    }
}

// ============================================================================
// GOOGLE MAPS API
// ============================================================================

async function fetchRouteData(origin, destination, departureTime, apiKey) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT);

    try {
        const url = new URL('https://maps.googleapis.com/maps/api/directions/json');
        url.searchParams.set('origin', origin);
        url.searchParams.set('destination', destination);
        url.searchParams.set('departure_time', Math.floor(departureTime / 1000).toString());
        url.searchParams.set('traffic_model', 'best_guess');
        url.searchParams.set('key', apiKey);

        const response = await fetch(url.toString(), {
            signal: controller.signal,
            headers: { 'User-Agent': 'Time Scrubber Extension v1.2.0' }
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        if (data.status !== 'OK') {
            throw new Error(`API Error: ${data.status}`);
        }

        if (!data.routes || data.routes.length === 0) {
            throw new Error('No routes found');
        }

        // Parse fastest route
        const allRoutes = data.routes.map(route => {
            const leg = route.legs?.[0];
            if (!leg) return null;

            return {
                duration: leg.duration_in_traffic?.text || leg.duration.text,
                durationValue: leg.duration_in_traffic?.value || leg.duration.value,
                distance: leg.distance.text,
                distanceValue: leg.distance.value
            };
        }).filter(r => r !== null);

        allRoutes.sort((a, b) => a.durationValue - b.durationValue);
        const fastest = allRoutes[0];

        return {
            duration: fastest.duration,
            durationValue: fastest.durationValue,
            distance: fastest.distance,
            distanceValue: fastest.distanceValue
        };

    } catch (error) {
        clearTimeout(timeoutId);
        throw error;
    }
}

// ============================================================================
// MOCK DATA (FALLBACK)
// ============================================================================

function generateMockData(departureTime, currentDuration) {
    const date = new Date(departureTime);
    const hour = date.getHours();
    const dayOfWeek = date.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    let baseDuration = currentDuration || 25;
    let multiplier = 1;

    if (!isWeekend) {
        if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
            multiplier = 1.25; // Rush hour
        } else if ((hour >= 6 && hour <= 10) || (hour >= 16 && hour <= 20)) {
            multiplier = 1.15; // Moderate traffic
        } else if (hour >= 22 || hour <= 5) {
            multiplier = 0.9; // Late night
        }
    } else {
        multiplier = 0.95;
    }

    const finalDuration = Math.max(5, Math.round(baseDuration * multiplier));
    const estimatedDistance = (baseDuration / 60) * 40;

    return {
        duration: `${finalDuration} min`,
        durationValue: finalDuration * 60,
        distance: `${estimatedDistance.toFixed(1)} km`,
        distanceValue: Math.round(estimatedDistance * 1000)
    };
}

// ============================================================================
// MESSAGE HANDLERS
// ============================================================================

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // Validate origin
    if (sender.tab && !API_CONFIG.ALLOWED_ORIGINS.some(origin => sender.tab.url?.startsWith(origin))) {
        sendResponse({ success: false, error: 'Invalid origin' });
        return false;
    }

    if (request.action === 'getRouteData') {
        handleRouteDataRequest(request, sendResponse);
        return true; // Keep channel open for async response
    }

    if (request.action === 'getAnalytics') {
        handleAnalyticsRequest(sendResponse);
        return true;
    }

    if (request.action === 'health') {
        sendResponse({ success: true, health: 'ok', version: '1.2.0' });
        return false;
    }

    sendResponse({ success: false, error: 'Unknown action' });
    return false;
});

async function handleRouteDataRequest(request, sendResponse) {
    try {
        AppState.totalRequests++;

        const { origin, destination, departureTime, currentDuration } = request;
        const cleanOrigin = sanitizeString(origin);
        const cleanDestination = sanitizeString(destination);

        if (!cleanOrigin || !cleanDestination) {
            sendResponse({ success: false, error: 'Invalid parameters' });
            return;
        }

        // Check rate limit
        const rateLimitCheck = await canMakeRequest();
        if (!rateLimitCheck.allowed) {
            Logger.warn('Rate limit exceeded', { reason: rateLimitCheck.reason });

            // Return simulated data with rate limit info
            const mockData = generateMockData(departureTime, currentDuration);
            sendResponse({
                success: true,
                ...mockData,
                mock: true,
                rateLimited: true,
                rateLimitReason: rateLimitCheck.reason,
                rateLimitMessage: rateLimitCheck.message,
                resetTime: rateLimitCheck.resetTime
            });
            return;
        }

        // Check cache
        const cached = await getFromCache(cleanOrigin, cleanDestination, departureTime);
        if (cached) {
            sendResponse({
                success: true,
                ...cached,
                cached: true
            });
            return;
        }

        // Get API key
        const apiKey = getApiKey();
        if (!apiKey) {
            Logger.info('No API key, using mock data');
            const mockData = generateMockData(departureTime, currentDuration);
            sendResponse({
                success: true,
                ...mockData,
                mock: true
            });
            return;
        }

        // Make API call
        Logger.info('Calling Google Maps API');
        const routeData = await fetchRouteData(cleanOrigin, cleanDestination, departureTime, apiKey);

        // Record request and cache result
        await recordRequest();
        await saveToCache(cleanOrigin, cleanDestination, departureTime, routeData);

        sendResponse({
            success: true,
            ...routeData,
            mock: false
        });

    } catch (error) {
        AppState.errorCount++;
        Logger.error('Route data request failed', { error: error.message });

        // Fallback to mock data
        const mockData = generateMockData(request.departureTime || Date.now(), request.currentDuration);
        sendResponse({
            success: true,
            ...mockData,
            mock: true,
            error: 'API error, using simulated data'
        });
    }
}

async function handleAnalyticsRequest(sendResponse) {
    try {
        const stats = await getUsageStats();
        const userId = await getUserId();

        sendResponse({
            success: true,
            analytics: {
                userId: userId.substring(0, 8) + '...',
                totalRequests: AppState.totalRequests,
                cacheHits: AppState.cacheHits,
                rateLimitHits: AppState.rateLimitHits,
                errorCount: AppState.errorCount,
                uptime: Math.floor((Date.now() - AppState.startTime) / 1000),
                daily: {
                    count: stats.dailyCount,
                    limit: RATE_LIMITS.DAILY_LIMIT,
                    remaining: RATE_LIMITS.DAILY_LIMIT - stats.dailyCount
                },
                weekly: {
                    count: stats.weeklyCount,
                    limit: RATE_LIMITS.WEEKLY_LIMIT,
                    remaining: RATE_LIMITS.WEEKLY_LIMIT - stats.weeklyCount
                }
            }
        });
    } catch (error) {
        sendResponse({ success: false, error: error.message });
    }
}

// ============================================================================
// INITIALIZATION & CLEANUP
// ============================================================================

chrome.runtime.onInstalled.addListener(async (details) => {
    Logger.info('Extension installed/updated', { reason: details.reason });

    // Initialize user ID
    await getUserId();

    // Set up cache cleanup alarm
    chrome.alarms.create('cache-cleanup', { periodInMinutes: 120 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'cache-cleanup') {
        cleanupCache();
    }
});

Logger.info('Background service worker initialized v1.2.0');
