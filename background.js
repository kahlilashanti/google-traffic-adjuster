// Background script for Maps Time Scrubber
console.log('🗺️ Maps Time Scrubber: Background script loaded');

// Import config if available
try {
  importScripts('config.js');
} catch (e) {
  console.log('🗺️ Config.js not found, using storage only');
}

// Cache for route data (key: origin|destination|departureTime)
const routeCache = new Map();
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour

// Rate limiting
const rateLimiter = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const MAX_REQUESTS_PER_MINUTE = 10;

chrome.runtime.onInstalled.addListener(() => {
    console.log('🗺️ Maps Time Scrubber extension installed');
    
    // Clear old cache on install
    chrome.storage.local.clear();
});

// Message handler for content script communication
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getRouteData') {
        console.log('🗺️ Background: Route data requested:', request);
        handleRouteDataRequest(request, sendResponse);
        return true; // Keep message channel open for async response
    }

    if (request.action === 'cacheRouteData') {
        console.log('🗺️ Background: Caching route data');
        cacheRouteData(request.data);
    }

    if (request.action === 'getApiKey') {
        // In production, this would come from storage or user input
        sendResponse({ apiKey: null }); // User needs to add their own API key
    }
});

// Rate limiting check
function checkRateLimit(clientId) {
    const now = Date.now();
    const clientRequests = rateLimiter.get(clientId) || [];
    
    // Remove old requests outside the window
    const recentRequests = clientRequests.filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW);
    
    if (recentRequests.length >= MAX_REQUESTS_PER_MINUTE) {
        return false; // Rate limited
    }
    
    recentRequests.push(now);
    rateLimiter.set(clientId, recentRequests);
    return true;
}

async function handleRouteDataRequest(request, sendResponse) {
    try {
        const { origin, destination, departureTime } = request;
        
        if (!origin || !destination) {
            sendResponse({ 
                success: false, 
                error: 'Missing origin or destination' 
            });
            return;
        }
        
        // Rate limiting check
        const clientId = 'global'; // Could use sender.tab.id for per-tab limiting
        if (!checkRateLimit(clientId)) {
            console.log('🗺️ Rate limit exceeded, using cached/mock data');
            const mockData = generateMockRouteData(departureTime);
            sendResponse({
                success: true,
                ...mockData,
                mock: true,
                rateLimited: true
            });
            return;
        }

        // Check cache first
        const cacheKey = `${origin}|${destination}|${Math.floor(departureTime / 300000)}`; // 5-minute buckets
        const cached = await getCachedData(cacheKey);
        
        if (cached) {
            console.log('🗺️ Returning cached data for:', cacheKey);
            sendResponse({
                success: true,
                ...cached,
                cached: true
            });
            return;
        }

        // Get API key from storage or config
        const result = await chrome.storage.sync.get(['googleApiKey']);
        let apiKey = result.googleApiKey;
        
        // Fallback to hardcoded config if no stored key
        if (!apiKey) {
            // Try to load from config.js if available
            try {
                if (typeof CONFIG !== 'undefined' && CONFIG.GOOGLE_MAPS_API_KEY && CONFIG.GOOGLE_MAPS_API_KEY !== 'YOUR_API_KEY_HERE') {
                    apiKey = CONFIG.GOOGLE_MAPS_API_KEY;
                    console.log('🗺️ Using API key from config');
                }
            } catch (e) {
                console.log('🗺️ Config not available');
            }
        }

        if (!apiKey) {
            console.log('🗺️ No API key configured');
            // Return mock data for demo purposes
            const mockData = generateMockRouteData(departureTime);
            sendResponse({
                success: true,
                ...mockData,
                mock: true
            });
            return;
        }

        // Make actual API call
        const routeData = await fetchRouteData(origin, destination, departureTime, apiKey);
        
        // Cache the result
        setCachedData(cacheKey, routeData);
        
        sendResponse({
            success: true,
            ...routeData
        });

    } catch (error) {
        console.error('🗺️ Error fetching route data:', error);
        
        // Fallback to mock data
        const mockData = generateMockRouteData(request.departureTime);
        sendResponse({
            success: true,
            ...mockData,
            mock: true,
            error: error.message
        });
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

    const route = data.routes[0];
    const leg = route.legs[0];

    return {
        duration: leg.duration_in_traffic ? 
            leg.duration_in_traffic.text : 
            leg.duration.text,
        durationValue: leg.duration_in_traffic ? 
            leg.duration_in_traffic.value : 
            leg.duration.value,
        distance: leg.distance.text,
        distanceValue: leg.distance.value
    };
}

function generateMockRouteData(departureTime) {
    // Generate realistic mock data based on time of day
    const hour = new Date(departureTime).getHours();
    
    // Rush hour simulation (7-9 AM, 5-7 PM get longer times)
    let baseDuration = 25; // minutes
    let trafficMultiplier = 1;
    
    if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
        trafficMultiplier = 1.4; // 40% longer in rush hour
    } else if ((hour >= 6 && hour <= 10) || (hour >= 16 && hour <= 20)) {
        trafficMultiplier = 1.2; // 20% longer in moderate traffic
    } else if (hour >= 22 || hour <= 5) {
        trafficMultiplier = 0.85; // 15% faster late night/early morning
    }
    
    // Add some randomness
    const randomFactor = 0.9 + (Math.random() * 0.2); // ±10%
    const finalDuration = Math.round(baseDuration * trafficMultiplier * randomFactor);
    
    return {
        duration: `${finalDuration} min`,
        durationValue: finalDuration * 60,
        distance: '26.3 km',
        distanceValue: 26300
    };
}

async function getCachedData(key) {
    try {
        const result = await chrome.storage.local.get([key]);
        const cached = result[key];
        
        if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
            return cached.data;
        }
        
        // Remove expired cache
        if (cached) {
            chrome.storage.local.remove([key]);
        }
        
        return null;
    } catch (error) {
        console.error('🗺️ Cache read error:', error);
        return null;
    }
}

async function setCachedData(key, data) {
    try {
        await chrome.storage.local.set({
            [key]: {
                data: data,
                timestamp: Date.now()
            }
        });
    } catch (error) {
        console.error('🗺️ Cache write error:', error);
    }
}