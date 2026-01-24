// Google Maps Time Scrubber - Fixed Content Script
console.log('🗺️ Maps Time Scrubber loading...');

// Global state
let lastRouteInfo = null;
let cachedDurations = new Map();
let isInitialized = false; // Prevent multiple initializations

// Get current time as slider value (minutes from midnight)
function getCurrentTimeValue() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

// Create slider HTML
function createSliderHTML() {
  const currentTimeValue = getCurrentTimeValue();
  const currentTimeDisplay = sliderValueToTime(currentTimeValue);

  return `
    <div id="maps-time-scrubber-container" class="maps-time-scrubber-container maps-fixed-position">
      <div class="maps-time-scrubber" id="time-scrubber-widget">
        <div class="time-scrubber-toggle" id="scrubber-toggle">
          <span>🕐 Time Scrubber</span>
          <span class="toggle-icon">▼</span>
        </div>

        <div class="time-scrubber-content" id="scrubber-content">
          <div class="time-scrubber-header">
            <span class="time-scrubber-label">Departure Time</span>
            <span class="time-scrubber-current-time" id="current-time">${currentTimeDisplay}</span>
          </div>

          <div class="time-scrubber-slider-container">
            <input type="range" id="time-slider" class="time-scrubber-slider"
                   min="0" max="1439" value="${currentTimeValue}" step="15">
            <div class="time-scrubber-labels">
              <span>12 AM</span>
              <span>6 AM</span>
              <span>12 PM</span>
              <span>6 PM</span>
              <span>12 AM</span>
            </div>
          </div>

          <div class="time-scrubber-duration">
            <span>Duration:</span>
            <span id="scrubbed-duration">Loading...</span>
            <button class="data-source-indicator" id="data-source-indicator" type="button" title="Data source">?</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// Convert slider value to time
function sliderValueToTime(value) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours === 0 ? 12 : (hours > 12 ? hours - 12 : hours);
  return `${displayHours}:${minutes.toString().padStart(2, '0')} ${period}`;
}

// Convert minutes to readable duration (e.g., 104 → "1 hr 44 min")
function formatDuration(totalMinutes) {
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  
  if (minutes === 0) {
    return `${hours} hr`;
  }
  
  return `${hours} hr ${minutes} min`;
}

// Extract route info AND current Google Maps duration
function extractRouteInfo() {
  try {
    let origin = null, destination = null, currentDuration = null;
    
    // Method 1: From URL
    const url = window.location.href;
    const dirMatch = url.match(/\/dir\/([^/]+)\/([^/]+)/);
    if (dirMatch) {
      origin = decodeURIComponent(dirMatch[1].replace(/\+/g, ' '));
      destination = decodeURIComponent(dirMatch[2].replace(/\+/g, ' '));
    }
    
    // Method 2: From search inputs if URL method failed
    if (!origin || !destination) {
      const inputs = document.querySelectorAll('input[role="combobox"]');
      if (inputs.length >= 2) {
        origin = inputs[0].value || inputs[0].getAttribute('aria-label');
        destination = inputs[1].value || inputs[1].getAttribute('aria-label');
      }
    }
    
    // Extract current duration from Google Maps UI
    const durationSelectors = [
      '[data-id="trip-summary-title"]',
      '.section-directions-trip-duration', 
      '[data-value*="min"]',
      '[data-value*="hr"]',
      'div[jsaction*="directions"] span[role="text"]'
    ];
    
    for (const selector of durationSelectors) {
      const elements = document.querySelectorAll(selector);
      for (const element of elements) {
        const text = element.textContent.trim();
        
        // Handle "1 hr 44 min", "2 hours 15 minutes", etc.
        const hourMinMatch = text.match(/(\d+)\s*(?:hr|hour)s?\s*(\d+)\s*(?:min|minute)s?/i);
        if (hourMinMatch) {
          currentDuration = parseInt(hourMinMatch[1]) * 60 + parseInt(hourMinMatch[2]);
          console.log('🗺️ Found duration (hr+min):', currentDuration, 'minutes from:', text);
          break;
        }
        
        // Handle "44 min", "15 minutes", etc.
        const minOnlyMatch = text.match(/(\d+)\s*(?:min|minute)s?/i);
        if (minOnlyMatch) {
          currentDuration = parseInt(minOnlyMatch[1]);
          console.log('🗺️ Found duration (min only):', currentDuration, 'minutes from:', text);
          break;
        }
        
        // Handle "2 hr", "1 hour", etc.
        const hourOnlyMatch = text.match(/(\d+)\s*(?:hr|hour)s?(?!\s*\d)/i);
        if (hourOnlyMatch) {
          currentDuration = parseInt(hourOnlyMatch[1]) * 60;
          console.log('🗺️ Found duration (hr only):', currentDuration, 'minutes from:', text);
          break;
        }
      }
      if (currentDuration) break;
    }
    
    // Fallback: look for any element containing time patterns
    if (!currentDuration) {
      const allElements = document.querySelectorAll('*');
      for (const element of allElements) {
        if (element.children.length === 0) { // Only leaf nodes
          const text = element.textContent.trim();
          
          // Try all patterns on leaf nodes
          const hourMinMatch = text.match(/^(\d+)\s*(?:hr|hour)s?\s*(\d+)\s*(?:min|minute)s?$/i);
          if (hourMinMatch) {
            currentDuration = parseInt(hourMinMatch[1]) * 60 + parseInt(hourMinMatch[2]);
            console.log('🗺️ Found duration via fallback (hr+min):', currentDuration, 'from:', text);
            break;
          }
          
          const minOnlyMatch = text.match(/^(\d+)\s*(?:min|minute)s?$/i);
          if (minOnlyMatch) {
            currentDuration = parseInt(minOnlyMatch[1]);
            console.log('🗺️ Found duration via fallback (min):', currentDuration, 'from:', text);
            break;
          }
        }
      }
    }
    
    if (!currentDuration) {
      console.warn('🗺️ WARNING: Could not extract duration from Google Maps UI');
      console.log('🗺️ Tried selectors:', {
        'data-id="trip-summary-title"': document.querySelectorAll('[data-id="trip-summary-title"]').length,
        '.section-directions-trip-duration': document.querySelectorAll('.section-directions-trip-duration').length,
        '[data-value*="min"]': document.querySelectorAll('[data-value*="min"]').length
      });
    } else {
      console.log('🗺️ ✓ Successfully extracted duration:', currentDuration, 'minutes');
    }

    console.log('🗺️ Extracted:', { origin, destination, currentDuration });
    return { origin, destination, currentDuration };
  } catch (error) {
    console.error('🗺️ Error extracting route:', error);
    return { origin: null, destination: null, currentDuration: null };
  }
}

// Show rate limit banner when limits are hit
function showRateLimitBanner(message, resetTime) {
    console.log('🗺️ Showing rate limit banner:', message);

    const existing = document.getElementById('rate-limit-banner');
    if (existing) existing.remove();

    const banner = document.createElement('div');
    banner.id = 'rate-limit-banner';
    banner.className = 'rate-limit-banner';

    const resetDate = new Date(resetTime);
    const timeString = resetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    banner.innerHTML = `
        <div class="rate-limit-content">
            <span class="rate-limit-icon">⏱️</span>
            <span class="rate-limit-message">${message} <span style="font-size: 11px; opacity: 0.9;">(Resets at ${timeString})</span></span>
            <button class="rate-limit-close" id="close-rate-limit" type="button">×</button>
        </div>
    `;

    const sliderContent = document.getElementById('scrubber-content');
    if (sliderContent) {
        sliderContent.insertBefore(banner, sliderContent.firstChild);
    }

    const closeBtn = document.getElementById('close-rate-limit');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => banner.remove());
    }

    setTimeout(() => {
        if (banner && banner.parentNode) {
            banner.style.opacity = '0';
            setTimeout(() => banner.remove(), 300);
        }
    }, 12000);
}

// Check if route has changed
function hasRouteChanged() {
  const currentRoute = extractRouteInfo();
  const routeKey = `${currentRoute.origin}|${currentRoute.destination}`;
  const lastRouteKey = lastRouteInfo ? `${lastRouteInfo.origin}|${lastRouteInfo.destination}` : null;

  console.log('🗺️ Checking route:', { current: routeKey, last: lastRouteKey });

  // If we can't extract route info, don't consider it changed
  if (!currentRoute.origin || !currentRoute.destination) {
    console.log('🗺️ No valid route found yet');
    return false;
  }

  if (routeKey !== lastRouteKey) {
    console.log('🗺️ Route changed from', lastRouteKey, 'to', routeKey);
    lastRouteInfo = currentRoute;
    cachedDurations.clear(); // Clear cache for new route
    return true;
  }

  // Check if duration changed (Google Maps updated)
  if (currentRoute.currentDuration && lastRouteInfo &&
      currentRoute.currentDuration !== lastRouteInfo.currentDuration) {
    console.log('🗺️ Duration changed from', lastRouteInfo.currentDuration, 'to', currentRoute.currentDuration);
    lastRouteInfo = currentRoute;
    cachedDurations.clear();
    return true;
  }

  return false;
}

// Get duration for specific departure time using Google Maps baseline
async function getRealDuration(sliderValue) {
  const routeInfo = extractRouteInfo();
  const { origin, destination, currentDuration } = routeInfo;

  console.log('🗺️ getRealDuration called with:', { sliderValue, origin, destination, currentDuration });

  if (!origin || !destination) {
    return 'No route found';
  }

  if (!currentDuration) {
    console.warn('🗺️ Warning: No current duration found from Google Maps');
  }
  
  // Check for cached result first
  const cacheKey = `${origin}|${destination}|${sliderValue}`;
  if (cachedDurations.has(cacheKey)) {
    return cachedDurations.get(cacheKey);
  }

  // Always use API call for accurate traffic data (real or demo)
  const now = new Date();
  const departureDate = new Date(now);
  const hours = Math.floor(sliderValue / 60);
  const minutes = sliderValue % 60;
  departureDate.setHours(hours, minutes, 0, 0);
  
  if (departureDate < now) {
    departureDate.setDate(departureDate.getDate() + 1);
  }
  
  console.log('🗺️ Getting API data for:', { origin, destination, time: departureDate, currentDuration });

  try {
    const result = await new Promise((resolve) => {
      chrome.runtime.sendMessage({
        action: 'getRouteData',
        origin,
        destination,
        departureTime: departureDate.getTime(),
        currentDuration: currentDuration // Pass Google Maps baseline
      }, (response) => {
        if (chrome.runtime.lastError || !response) {
          console.error('🗺️ Background error:', chrome.runtime.lastError?.message);
          resolve('Error');
        } else {
          console.log('🗺️ API data received:', response);
          if (response.success) {
            let text = response.duration;

            if (response.rateLimited) {
              text += ' (simulated)';
              console.log('🗺️ Rate limited:', response.rateLimitReason);
              if (response.rateLimitMessage && response.resetTime) {
                showRateLimitBanner(response.rateLimitMessage, response.resetTime);
              }
            } else if (response.mock) {
              text += ' (simulated)';
            } else if (response.cached) {
              text += ' (cached)';
            }

            resolve(text);
          } else {
            resolve('Error');
          }
        }
      });
    });

    // Cache the result
    cachedDurations.set(cacheKey, result);
    return result;
  } catch (error) {
    console.error('🗺️ Error getting API data:', error);
    return 'Error';
  }
}

// Initialize slider functionality
function initSlider() {
  console.log('🗺️ ===== INITIALIZING SLIDER =====');

  const slider = document.getElementById('time-slider');
  const currentTime = document.getElementById('current-time');
  const duration = document.getElementById('scrubbed-duration');
  const toggle = document.getElementById('scrubber-toggle');
  const widget = document.getElementById('time-scrubber-widget');
  const container = document.getElementById('maps-time-scrubber-container');
  const indicator = document.getElementById('data-source-indicator');

  console.log('🗺️ Elements found:', {
    slider: !!slider,
    currentTime: !!currentTime,
    duration: !!duration,
    toggle: !!toggle,
    widget: !!widget,
    container: !!container,
    indicator: !!indicator
  });

  if (!slider || !currentTime || !duration || !toggle || !widget || !container) {
    console.error('🗺️ ERROR: Required elements not found, aborting initialization');
    return;
  }
  
  // Drag functionality
  let isDragging = false;
  let dragOffset = { x: 0, y: 0 };
  
  toggle.addEventListener('mousedown', (e) => {
    // Check if this is a simple click (not a drag)
    const startX = e.clientX;
    const startY = e.clientY;
    const startTime = Date.now();
    
    const rect = container.getBoundingClientRect();
    dragOffset.x = e.clientX - rect.left;
    dragOffset.y = e.clientY - rect.top;
    
    isDragging = true;
    widget.classList.add('dragging');
    
    const handleMouseMove = (e) => {
      if (!isDragging) return;
      
      e.preventDefault();
      const newX = e.clientX - dragOffset.x;
      const newY = e.clientY - dragOffset.y;
      
      // Keep within viewport bounds
      const maxX = window.innerWidth - container.offsetWidth;
      const maxY = window.innerHeight - container.offsetHeight;
      
      const boundedX = Math.max(0, Math.min(newX, maxX));
      const boundedY = Math.max(0, Math.min(newY, maxY));
      
      container.style.left = boundedX + 'px';
      container.style.top = boundedY + 'px';
      container.style.right = 'auto'; // Override CSS right positioning
    };
    
    const handleMouseUp = (e) => {
      const endTime = Date.now();
      const distance = Math.sqrt(Math.pow(e.clientX - startX, 2) + Math.pow(e.clientY - startY, 2));
      const duration = endTime - startTime;
      
      // If it was a quick click with minimal movement, treat as toggle
      if (duration < 300 && distance < 10) {
        widget.classList.toggle('collapsed');
        console.log('🗺️ Scrubber toggled:', widget.classList.contains('collapsed') ? 'collapsed' : 'expanded');
      }
      
      isDragging = false;
      widget.classList.remove('dragging');
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  });

  let debounceTimer;

  function updateDataSourceIndicator(durationText) {
    const indicator = document.getElementById('data-source-indicator');
    if (!indicator) {
      console.error('🗺️ ERROR: data-source-indicator not found in DOM!');
      return;
    }

    console.log('🗺️ updateDataSourceIndicator called with:', durationText);

    const isSimulated = durationText.includes('(simulated)');
    const isCached = durationText.includes('(cached)');

    if (isSimulated) {
      console.log('🗺️ Setting up SIMULATED indicator with click handler');
      indicator.textContent = '📊';
      indicator.setAttribute('title', 'SIMULATED traffic data - Click to add API key for real Google Maps predictions');
      indicator.style.color = '#ff9800';
      indicator.style.borderColor = 'rgba(255, 152, 0, 0.3)';

      // Indicator is informational only
      indicator.style.cursor = 'help';
      indicator.onclick = null;
    } else if (isCached) {
      indicator.textContent = '💾';
      indicator.setAttribute('title', 'Real Google Maps traffic data (cached, up to 20 min old)');
      indicator.style.color = '#2196f3';
      indicator.style.borderColor = 'transparent';
      indicator.onclick = null;
    } else {
      indicator.textContent = '✓';
      indicator.setAttribute('title', 'Real Google Maps traffic predictions (live)');
      indicator.style.color = '#4caf50';
      indicator.style.borderColor = 'transparent';
      indicator.onclick = null;
    }

    console.log('🗺️ Indicator updated successfully');
  }

  async function updateDisplay() {
    console.log('🗺️ ===== UPDATE DISPLAY CALLED =====');
    const time = sliderValueToTime(parseInt(slider.value));
    currentTime.textContent = time;
    console.log('🗺️ Current time set to:', time);

    // Show loading state
    duration.textContent = '...';
    const indicator = document.getElementById('data-source-indicator');
    if (indicator) {
      indicator.textContent = '';
      indicator.title = '';
    }

    try {
      // Get real duration data
      console.log('🗺️ Calling getRealDuration...');
      const realDuration = await getRealDuration(parseInt(slider.value));
      console.log('🗺️ Got duration:', realDuration);

      duration.textContent = realDuration;
      updateDataSourceIndicator(realDuration);

      console.log('🗺️ Display updated successfully');
    } catch (error) {
      console.error('🗺️ Error updating duration:', error);
      duration.textContent = 'Error';
    }
  }
  
  // Debounced update to avoid too many API calls
  function debouncedUpdate() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(updateDisplay, 500);
  }
  
  // Initial display
  updateDisplay();
  
  // Update on slider change with debouncing
  slider.addEventListener('input', () => {
    // Immediate time update
    const time = sliderValueToTime(parseInt(slider.value));
    currentTime.textContent = time;
    
    // Debounced duration update
    debouncedUpdate();
  });
  
  // Monitor for route changes with multiple methods
  
  // Method 1: Periodic check (backup)
  const routeMonitor = setInterval(() => {
    if (hasRouteChanged()) {
      console.log('🗺️ Route changed via periodic check');
      updateDisplay();
    }
  }, 3000);
  
  // Method 2: Targeted DOM observer (much lighter)
  const observer = new MutationObserver(() => {
    // Throttle the checks to avoid excessive calls
    clearTimeout(observer.checkTimeout);
    observer.checkTimeout = setTimeout(() => {
      if (hasRouteChanged()) {
        console.log('🗺️ Route changed via DOM observer');
        updateDisplay();
      }
    }, 2000); // Increased from 500ms to 2s
  });
  
  // Only observe specific containers, not entire body
  const targetContainers = [
    document.querySelector('#content'),
    document.querySelector('[role="main"]'),
    document.querySelector('[data-value="Directions"]')
  ].filter(Boolean);
  
  if (targetContainers.length > 0) {
    targetContainers.forEach(container => {
      observer.observe(container, {
        childList: true,
        subtree: false // Only direct children, not deep subtree
      });
    });
  } else {
    // Fallback to body but with limited scope
    observer.observe(document.body, {
      childList: true,
      subtree: false
    });
  }
  
  // Method 3: URL change detection - aggressive for better responsiveness
  let lastUrl = window.location.href;
  const urlMonitor = setInterval(() => {
    const currentUrl = window.location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      console.log('🗺️ URL changed to:', currentUrl);

      // Clear cache and force update on URL change
      cachedDurations.clear();
      lastRouteInfo = null;

      // Give Google Maps time to render, then update
      setTimeout(() => {
        console.log('🗺️ Updating after URL change');
        updateDisplay();
      }, 1500);
    }
  }, 500); // Check every 500ms for faster detection
  
  // Store cleanup functions
  slider.routeMonitorInterval = routeMonitor;
  slider.domObserver = observer;
  slider.urlMonitorInterval = urlMonitor;
  
  console.log('🗺️ ===== SLIDER FULLY INITIALIZED =====');
  console.log('🗺️ Route monitoring active');
  console.log('🗺️ Indicator button:', indicator ? 'READY' : 'NOT FOUND');
}

// Modal functions (removed - extension works out of the box)
function showModal() {
    console.log('ℹ️ Extension configured automatically - no setup needed');
}

// Initialize modal (removed - no longer needed)
function initModal() {
  // No-op - modal removed from extension
}

// Check if on directions page
function isDirectionsPage() {
  const url = window.location.href;
  return url.includes('/dir/') || url.includes('directions') || 
         document.querySelector('[data-value="Directions"]') !== null;
}

// Inject slider and modal
function injectSlider() {
  console.log('🗺️ ===== INJECTING SLIDER =====');

  // Remove existing slider
  const existing = document.getElementById('maps-time-scrubber-container');
  if (existing) {
    console.log('🗺️ Removing existing slider');
    existing.remove();
  }

  // Create new slider
  const container = document.createElement('div');
  const html = createSliderHTML();
  console.log('🗺️ Created HTML (length):', html.length);
  container.innerHTML = html;
  document.body.appendChild(container.firstElementChild);

  console.log('🗺️ Slider DOM injected, waiting 100ms before init');

  // Initialize functionality
  setTimeout(() => {
    console.log('🗺️ Calling initSlider...');
    initSlider();
  }, 100);

  console.log('🗺️ Slider injection complete');
}

// Main function
function init() {
  if (isInitialized) {
    console.log('🗺️ Already initialized, skipping');
    return;
  }

  console.log('🗺️ Initializing...');
  isInitialized = true;

  // Wait for page to be ready, then inject once
  setTimeout(() => {
    if (isDirectionsPage()) {
      console.log('🗺️ Directions page detected, injecting slider');
      injectSlider();
    } else {
      console.log('🗺️ Not a directions page, waiting...');
      // Watch for navigation to directions
      watchForDirections();
    }
  }, 2000);
}

// Watch for navigation to directions page (only once)
function watchForDirections() {
  let lastUrl = window.location.href;
  const checkInterval = setInterval(() => {
    const currentUrl = window.location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      if (isDirectionsPage() && !document.getElementById('maps-time-scrubber-container')) {
        console.log('🗺️ Navigated to directions, injecting slider');
        injectSlider();
        clearInterval(checkInterval);
      }
    }
  }, 1000);
}

// Debug tools
window.mapsTimeScrubber = {
  inject: injectSlider,
  test: function() {
    console.log('🗺️ ===== RUNNING TEST =====');
    const slider = document.getElementById('time-slider');
    const indicator = document.getElementById('data-source-indicator');
    console.log('🗺️ Slider exists:', !!slider);
    console.log('🗺️ Indicator exists:', !!indicator);

    if (indicator) {
      console.log('🗺️ Indicator text:', indicator.textContent);
      console.log('🗺️ Indicator title:', indicator.title);
      console.log('🗺️ Indicator has click listeners:', indicator.onclick !== null);
    }

    return {
      slider: !!slider,
      indicator: !!indicator
    };
  },
  checkRoute: function() {
    const route = extractRouteInfo();
    console.log('🗺️ Route extracted:', route);
    return route;
  },
  checkApiKey: async function() {
    const result = await chrome.storage.sync.get(['googleApiKey']);
    console.log('🗺️ API Key stored:', {
      hasKey: !!result.googleApiKey,
      keyLength: result.googleApiKey ? result.googleApiKey.length : 0,
      keyStart: result.googleApiKey ? result.googleApiKey.substring(0, 10) + '...' : 'none'
    });
    return result.googleApiKey;
  },
  findDurations: function() {
    console.log('🗺️ ===== SEARCHING FOR DURATION IN DOM =====');

    // Search all elements containing time patterns
    const allElements = document.querySelectorAll('*');
    const durations = [];

    for (const el of allElements) {
      const text = el.textContent;
      if (el.children.length === 0 && text) { // Leaf nodes only
        if (/\d+\s*(hr|hour|min|minute)/.test(text)) {
          durations.push({
            text: text.trim(),
            tagName: el.tagName,
            className: el.className,
            id: el.id
          });
        }
      }
    }

    console.log('🗺️ Found', durations.length, 'elements with duration patterns');
    console.table(durations.slice(0, 20)); // Show first 20
    return durations;
  },
  testReal: async function() {
    const duration = await getRealDuration(720); // 12:00 PM
    console.log('🗺️ Real duration for 12 PM:', duration);
  },
  clickIndicator: function() {
    console.log('🗺️ Simulating indicator click...');
    const indicator = document.getElementById('data-source-indicator');
    if (indicator) {
      indicator.click();
    } else {
      console.error('🗺️ Indicator not found!');
    }
  },
  clearCache: function() {
    console.log('🗺️ Clearing cache and forcing update');
    cachedDurations.clear();
    lastRouteInfo = null;
    const slider = document.getElementById('time-slider');
    if (slider) {
      const event = new Event('input', { bubbles: true });
      slider.dispatchEvent(event);
    }
  }
};

// Start
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

console.log('🗺️ Debug: mapsTimeScrubber.inject(), .test()');