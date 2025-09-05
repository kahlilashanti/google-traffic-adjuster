// Google Maps Time Scrubber - Fixed Content Script
console.log('🗺️ Maps Time Scrubber loading...');

// Global state
let lastRouteInfo = null;
let cachedDurations = new Map();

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
    
    console.log('🗺️ Extracted:', { origin, destination, currentDuration });
    return { origin, destination, currentDuration };
  } catch (error) {
    console.error('🗺️ Error extracting route:', error);
    return { origin: null, destination: null, currentDuration: null };
  }
}

// Check if route has changed
function hasRouteChanged() {
  const currentRoute = extractRouteInfo();
  const routeKey = `${currentRoute.origin}|${currentRoute.destination}`;
  const lastRouteKey = lastRouteInfo ? `${lastRouteInfo.origin}|${lastRouteInfo.destination}` : null;
  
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
  
  if (!origin || !destination) {
    return 'No route found';
  }
  
  // Check for cached result first
  const cacheKey = `${origin}|${destination}|${sliderValue}|${currentDuration}`;
  if (cachedDurations.has(cacheKey)) {
    return cachedDurations.get(cacheKey);
  }
  
  // If we have current duration from Google Maps, use it as baseline
  if (currentDuration) {
    const currentHour = new Date().getHours();
    const sliderHour = Math.floor(sliderValue / 60);
    
    // Simple traffic adjustment based on time difference
    let trafficMultiplier = 1;
    
    // Rush hour adjustments
    const isCurrentRushHour = (currentHour >= 7 && currentHour <= 9) || (currentHour >= 17 && currentHour <= 19);
    const isSliderRushHour = (sliderHour >= 7 && sliderHour <= 9) || (sliderHour >= 17 && sliderHour <= 19);
    
    if (isSliderRushHour && !isCurrentRushHour) {
      trafficMultiplier = 1.3; // 30% longer in rush hour
    } else if (!isSliderRushHour && isCurrentRushHour) {
      trafficMultiplier = 0.77; // Current is rush hour, slider time is not
    } else if (sliderHour >= 22 || sliderHour <= 5) {
      trafficMultiplier = 0.85; // 15% faster late night
    }
    
    const adjustedDuration = Math.round(currentDuration * trafficMultiplier);
    const result = `${formatDuration(adjustedDuration)} (baseline)`;
    
    // Cache the result
    cachedDurations.set(cacheKey, result);
    
    console.log('🗺️ Using Google Maps baseline:', formatDuration(currentDuration), '→', formatDuration(adjustedDuration), 'for hour', sliderHour);
    return result;
  }
  
  // Fallback to API call if no baseline duration found
  const now = new Date();
  const departureDate = new Date(now);
  const hours = Math.floor(sliderValue / 60);
  const minutes = sliderValue % 60;
  departureDate.setHours(hours, minutes, 0, 0);
  
  if (departureDate < now) {
    departureDate.setDate(departureDate.getDate() + 1);
  }
  
  console.log('🗺️ Getting API data for:', { origin, destination, time: departureDate });
  
  try {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({
        action: 'getRouteData',
        origin,
        destination,
        departureTime: departureDate.getTime()
      }, (response) => {
        if (chrome.runtime.lastError || !response) {
          console.error('🗺️ Background error:', chrome.runtime.lastError?.message);
          resolve('Error');
        } else {
          console.log('🗺️ API data received:', response);
          if (response.success) {
            let text = response.duration;
            if (response.mock) text += ' (demo)';
            if (response.cached) text += ' (cached)';
            resolve(text);
          } else {
            resolve('Error');
          }
        }
      });
    });
  } catch (error) {
    console.error('🗺️ Error getting API data:', error);
    return 'Error';
  }
}

// Initialize slider functionality  
function initSlider() {
  const slider = document.getElementById('time-slider');
  const currentTime = document.getElementById('current-time');
  const duration = document.getElementById('scrubbed-duration');
  const toggle = document.getElementById('scrubber-toggle');
  const widget = document.getElementById('time-scrubber-widget');
  const container = document.getElementById('maps-time-scrubber-container');
  
  if (!slider || !currentTime || !duration || !toggle || !widget || !container) return;
  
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
  
  async function updateDisplay() {
    const time = sliderValueToTime(parseInt(slider.value));
    currentTime.textContent = time;
    
    // Show loading state
    duration.textContent = '...';
    
    try {
      // Get real duration data
      const realDuration = await getRealDuration(parseInt(slider.value));
      duration.textContent = realDuration;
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
  
  // Method 3: URL change detection (reduced frequency)
  let lastUrl = window.location.href;
  const urlMonitor = setInterval(() => {
    const currentUrl = window.location.href;
    if (currentUrl !== lastUrl) {
      lastUrl = currentUrl;
      console.log('🗺️ URL changed, checking route');
      setTimeout(() => {
        if (hasRouteChanged()) {
          console.log('🗺️ Route changed via URL change');
          updateDisplay();
        }
      }, 2000); // Give Google Maps time to update
    }
  }, 2000); // Reduced from 1000ms to 2000ms
  
  // Store cleanup functions
  slider.routeMonitorInterval = routeMonitor;
  slider.domObserver = observer;
  slider.urlMonitorInterval = urlMonitor;
  
  console.log('🗺️ Smart slider initialized with route monitoring');
}

// Check if on directions page
function isDirectionsPage() {
  const url = window.location.href;
  return url.includes('/dir/') || url.includes('directions') || 
         document.querySelector('[data-value="Directions"]') !== null;
}

// Inject slider
function injectSlider() {
  // Remove existing slider
  const existing = document.getElementById('maps-time-scrubber-container');
  if (existing) existing.remove();
  
  // Create new slider
  const container = document.createElement('div');
  container.innerHTML = createSliderHTML();
  document.body.appendChild(container.firstElementChild);
  
  // Initialize functionality
  setTimeout(initSlider, 100);
  
  console.log('🗺️ Slider injected');
}

// Main function
function init() {
  console.log('🗺️ Initializing...');
  
  // Always inject slider for testing
  setTimeout(() => {
    injectSlider();
  }, 2000);
  
  // Also check for directions pages
  if (isDirectionsPage()) {
    setTimeout(injectSlider, 1000);
  }
}

// Debug tools
window.mapsTimeScrubber = {
  inject: injectSlider,
  test: function() {
    console.log('🗺️ Extension working');
    const slider = document.getElementById('time-slider');
    console.log('🗺️ Slider exists:', !!slider);
  },
  checkRoute: function() {
    const route = extractRouteInfo();
    console.log('🗺️ Route extracted:', route);
    return route;
  },
  testReal: async function() {
    const duration = await getRealDuration(720); // 12:00 PM
    console.log('🗺️ Real duration for 12 PM:', duration);
  }
};

// Start
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

console.log('🗺️ Debug: mapsTimeScrubber.inject(), .test()');