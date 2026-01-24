// Configuration for Time Scrubber Extension
// IMPORTANT: Replace YOUR_API_KEY_HERE with your actual Google Maps API key

// Simple obfuscation - not secure but makes it non-obvious
// To update: btoa('YOUR_ACTUAL_KEY') and paste the result here
const obfuscatedKey = btoa('YOUR_API_KEY_HERE');

// Rate limiting configuration
const RATE_LIMITS = {
    DAILY_LIMIT: 15,        // Maximum requests per day
    WEEKLY_LIMIT: 75,       // Maximum requests per week
    BURST_LIMIT: 5,         // Maximum requests per minute
    BURST_WINDOW: 60000,    // 1 minute in milliseconds
    COOLDOWN_DURATION: 300000 // 5 minutes in milliseconds
};

// Cache configuration
const CACHE_CONFIG = {
    TTL: 3600000,           // 1 hour in milliseconds
    CLEANUP_INTERVAL: 7200000, // 2 hours in milliseconds
    TIME_GRANULARITY: 900000   // 15 minutes in milliseconds (for rounding departure times)
};

// Get the API key (basic deobfuscation)
function getApiKey() {
    try {
        const key = atob(obfuscatedKey);
        // Don't return placeholder
        if (key === 'YOUR_API_KEY_HERE') {
            console.warn('⚠️ API key not configured. Using simulated mode.');
            return null;
        }
        return key;
    } catch (error) {
        console.error('Failed to retrieve API key');
        return null;
    }
}

// Export configuration
if (typeof window !== 'undefined') {
    window.CONFIG = { getApiKey, RATE_LIMITS, CACHE_CONFIG };
}
