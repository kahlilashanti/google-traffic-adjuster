// Google Maps Time Scrubber - Content Script
console.log('🗺️ Maps Time Scrubber: Content script loading...');
console.log('🗺️ Current URL:', window.location.href);
console.log('🗺️ Document ready state:', document.readyState);

let isExtensionActive = false;
let directionsPanelObserver = null;
let urlObserver = null;
let domObserver = null;
let lastProcessedUrl = '';
let observerThrottle = false;

// Wait for DOM and Google Maps to be ready
function waitForGoogleMaps() {
  return new Promise((resolve) => {
    const checkInterval = setInterval(() => {
      // Check if Google Maps has loaded
      if (window.google && window.google.maps) {
        clearInterval(checkInterval);
        console.log('🗺️ Google Maps API detected');
        resolve();
      }
    }, 1000);
    
    // Fallback after 10 seconds
    setTimeout(() => {
      clearInterval(checkInterval);
      console.log('🗺️ Timeout waiting for Google Maps API, proceeding anyway');
      resolve();
    }, 10000);
  });
}

// Test extension is working
function showTestIndicator() {
  const testDiv = document.createElement('div');
  testDiv.id = 'maps-scrubber-test';
  testDiv.className = 'maps-test-indicator';
  testDiv.textContent = '✅ Extension Active';
  
  document.body.appendChild(testDiv);
  console.log('🗺️ Test indicator injected');
  
  // Remove after 3 seconds
  setTimeout(() => {
    if (testDiv.parentNode) {
      testDiv.parentNode.removeChild(testDiv);
    }
  }, 3000);
}

// Check if we're on a directions page
function isDirectionsPage() {
  // Check URL patterns
  const url = window.location.href;
  if (url.includes('/dir/') || url.includes('&dirflg=') || url.includes('directions')) {
    return true;
  }
  
  // Check for directions UI elements
  const selectors = [
    '[data-value="Directions"]',
    '[role="button"][data-value="Directions"]',
    '[jsaction*="directions"]',
    'div[data-id="directions"]',
    '.section-directions-trip-summary',
    '.section-directions-trip'
  ];
  
  for (const selector of selectors) {
    if (document.querySelector(selector)) {
      console.log('🗺️ Directions detected via selector:', selector);
      return true;
    }
  }
  
  // Check for route info in text content
  const textContent = document.body.textContent.toLowerCase();
  if (textContent.includes('route') && (textContent.includes('min') || textContent.includes('hour'))) {
    console.log('🗺️ Directions detected via text content');
    return true;
  }
  
  return false;
}

// Find the directions panel
function findDirectionsPanel() {
  // Try multiple selectors for the directions panel
  const selectors = [
    '[data-value="Directions"]',
    '[role="main"]',
    '#directions-searchbox-container',
    '[data-id="directions"]',
    '.directions-container',
    'div[jsaction*="directions"]'
  ];
  
  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element) {
      console.log('🗺️ Found directions panel with selector:', selector);
      return element;
    }
  }
  
  return null;
}

// Initialize the extension
async function init() {
  try {
    console.log('🗺️ Initializing Maps Time Scrubber...');
    
    // Show test indicator immediately
    showTestIndicator();
    
    // Wait for Google Maps to load
    await waitForGoogleMaps();
    
    // Start monitoring for directions
    startDirectionsMonitoring();
    
  } catch (error) {
    console.error('🗺️ Error initializing:', error);
  }
}

// Monitor for directions panel
function startDirectionsMonitoring() {
  console.log('🗺️ Starting directions monitoring...');
  
  // Check immediately
  if (isDirectionsPage()) {
    console.log('🗺️ Already on directions page');
    handleDirectionsFound();
  }
  
  // Clean up existing observers
  if (urlObserver) urlObserver.disconnect();
  if (domObserver) domObserver.disconnect();
  
  // Monitor URL changes with throttling
  lastProcessedUrl = window.location.href;
  urlObserver = new MutationObserver(() => {
    if (observerThrottle) return;
    observerThrottle = true;
    
    setTimeout(() => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastProcessedUrl) {
        lastProcessedUrl = currentUrl;
        console.log('🗺️ URL changed to:', currentUrl);
        
        // Reset extension state on URL change
        isExtensionActive = false;
        
        if (isDirectionsPage()) {
          setTimeout(handleDirectionsFound, 1500);
        }
      }
      observerThrottle = false;
    }, 1000);
  });
  
  // Only observe specific containers, not entire body
  const targetNode = document.querySelector('#content') || document.body;
  urlObserver.observe(targetNode, {
    childList: true,
    subtree: false // Reduced scope
  });
  
  // Periodic check as backup (less aggressive)
  setInterval(() => {
    if (isDirectionsPage() && !isExtensionActive) {
      handleDirectionsFound();
    }
  }, 5000); // Every 5 seconds instead of continuous monitoring
}

// Handle when directions are found
function handleDirectionsFound() {
  if (isExtensionActive) return;
  
  console.log('🗺️ Directions detected, looking for panel...');
  
  const panel = findDirectionsPanel();
  if (panel) {
    console.log('🗺️ Directions panel found, injecting time scrubber...');
    injectTimeScrubber(panel);
    isExtensionActive = true;
  } else {
    console.log('🗺️ Directions panel not found, will retry...');
  }
}

// Inject the time scrubber UI
function injectTimeScrubber(panel) {
  // Create the time scrubber container
  const scrubberContainer = document.createElement('div');
  scrubberContainer.id = 'maps-time-scrubber-container';
  scrubberContainer.className = 'maps-time-scrubber-container';
  
  scrubberContainer.innerHTML = `
    <div class="maps-time-scrubber">
      <div class="time-scrubber-header">
        <span class="time-scrubber-label">🕐 Departure Time</span>
        <span class="time-scrubber-current-time" id="current-time">12:00 PM</span>
      </div>
      
      <div class="time-scrubber-slider-container">
        <input type="range" id="time-slider" class="time-scrubber-slider" 
               min="0" max="1439" value="720" step="15">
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
        <span id="scrubbed-duration">--</span>
        <span class="loading-indicator" id="loading">⏳</span>
      </div>
    </div>
  `;
  
  // Try multiple injection strategies
  let injected = false;
  
  // Strategy 1: Insert at the very top of the directions panel
  if (panel && !injected) {
    try {
      panel.insertBefore(scrubberContainer, panel.firstChild);
      injected = true;
      console.log('🗺️ Injected at top of directions panel');
    } catch (e) {
      console.log('🗺️ Top injection failed:', e);
    }
  }
  
  // Strategy 2: Try to find a more specific container
  if (!injected) {
    const containers = [
      '[role="main"]',
      '[data-value="Directions"]',
      '.section-layout-root'
    ];
    
    for (const selector of containers) {
      const container = document.querySelector(selector);
      if (container && container !== panel) {
        try {
          container.insertBefore(scrubberContainer, container.firstChild);
          injected = true;
          console.log('🗺️ Injected using selector:', selector);
          break;
        } catch (e) {
          console.log('🗺️ Injection failed for selector:', selector, e);
        }
      }
    }
  }
  
  // Strategy 3: Fixed position fallback
  if (!injected) {
    try {
      scrubberContainer.className = 'maps-time-scrubber-container maps-fixed-position';
      document.body.appendChild(scrubberContainer);
      injected = true;
      console.log('🗺️ Injected as fixed position fallback');
    } catch (e) {
      console.error('🗺️ All injection methods failed:', e);
    }
  }
  
  // Strategy 4: Create a debug indicator if all else fails
  if (!injected) {
    try {
      const debugElement = document.createElement('div');
      debugElement.className = 'maps-debug-indicator';
      debugElement.textContent = '🗺️ Extension loaded but injection failed - check console';
      document.body.appendChild(debugElement);
      console.log('🗺️ Debug indicator created');
    } catch (e) {
      console.error('🗺️ Even debug element failed:', e);
    }
  }
  
  if (injected) {
    console.log('🗺️ Time scrubber UI injected successfully');
    // Initialize the slider functionality
    setTimeout(() => initializeSlider(), 100);
  } else {
    console.error('🗺️ Failed to inject time scrubber UI');
  }
}

// Initialize slider functionality
function initializeSlider() {
  const slider = document.getElementById('time-slider');
  const currentTimeDisplay = document.getElementById('current-time');
  const durationDisplay = document.getElementById('scrubbed-duration');
  const loadingIndicator = document.getElementById('loading');
  
  if (!slider) return;
  
  let debounceTimer;
  let lastApiCall = 0;
  const MIN_API_INTERVAL = 1000; // Minimum 1 second between API calls
  
  // Convert slider value to time
  function sliderValueToTime(value) {
    const hours = Math.floor(value / 60);
    const minutes = value % 60;
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours === 0 ? 12 : (hours > 12 ? hours - 12 : hours);
    return `${displayHours}:${minutes.toString().padStart(2, '0')} ${period}`;
  }
  
  // Get departure time from slider value
  function getDepartureTime(sliderValue) {
    const now = new Date();
    const departureDate = new Date(now);
    
    // Set to today at the specified time
    const hours = Math.floor(sliderValue / 60);
    const minutes = sliderValue % 60;
    departureDate.setHours(hours, minutes, 0, 0);
    
    // If the time is in the past today, use tomorrow
    if (departureDate < now) {
      departureDate.setDate(departureDate.getDate() + 1);
    }
    
    return departureDate.getTime();
  }
  
  // Extract route information from Google Maps
  function extractRouteInfo() {
    try {
      // Try to get origin and destination from various possible locations
      let origin = null;
      let destination = null;
      
      // Method 1: From search boxes
      const searchBoxes = document.querySelectorAll('input[class*="tactile-searchbox"]');
      if (searchBoxes.length >= 2) {
        origin = searchBoxes[0].value;
        destination = searchBoxes[1].value;
      }
      
      // Method 2: From URL parameters
      if (!origin || !destination) {
        const urlParams = new URLSearchParams(window.location.search);
        const query = urlParams.get('query') || '';
        if (query.includes(' to ')) {
          const parts = query.split(' to ');
          origin = parts[0];
          destination = parts[1];
        }
      }
      
      // Method 3: From direction waypoints in URL
      if (!origin || !destination) {
        const pathMatch = window.location.pathname.match(/\/dir\/([^/]+)\/([^/]+)/);
        if (pathMatch) {
          origin = decodeURIComponent(pathMatch[1]);
          destination = decodeURIComponent(pathMatch[2]);
        }
      }
      
      // Method 4: From data attributes or aria labels
      if (!origin || !destination) {
        const waypoints = document.querySelectorAll('[data-value="Directions"] input, [role="textbox"]');
        waypoints.forEach((input, index) => {
          if (input.value && index < 2) {
            if (index === 0) origin = input.value;
            if (index === 1) destination = input.value;
          }
        });
      }
      
      return { origin, destination };
    } catch (error) {
      console.error('🗺️ Error extracting route info:', error);
      return { origin: null, destination: null };
    }
  }
  
  // Fetch route data from background script
  async function fetchRouteData(departureTime) {
    const { origin, destination } = extractRouteInfo();
    
    if (!origin || !destination) {
      console.log('🗺️ Could not extract origin/destination, using mock data');
      return generateMockData(departureTime);
    }
    
    console.log('🗺️ Fetching route data for:', { origin, destination, departureTime });
    
    try {
      // Check if chrome.runtime is available
      if (!chrome.runtime || !chrome.runtime.sendMessage) {
        console.log('🗺️ Chrome runtime not available, using mock data');
        return generateMockData(departureTime);
      }
      
      return new Promise((resolve) => {
        chrome.runtime.sendMessage({
          action: 'getRouteData',
          origin,
          destination,
          departureTime
        }, (response) => {
          if (chrome.runtime.lastError) {
            console.error('🗺️ Runtime error:', chrome.runtime.lastError.message);
            resolve(generateMockData(departureTime));
          } else if (!response) {
            console.log('🗺️ No response from background script, using mock data');
            resolve(generateMockData(departureTime));
          } else {
            console.log('🗺️ Received response from background:', response);
            resolve(response);
          }
        });
        
        // Timeout fallback
        setTimeout(() => {
          console.log('🗺️ Background script timeout, using mock data');
          resolve(generateMockData(departureTime));
        }, 5000);
      });
    } catch (error) {
      console.error('🗺️ Error fetching route data:', error);
      return generateMockData(departureTime);
    }
  }
  
  // Generate mock data as fallback
  function generateMockData(departureTime) {
    const hour = new Date(departureTime).getHours();
    let baseDuration = 25;
    let trafficMultiplier = 1;
    
    if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
      trafficMultiplier = 1.4;
    } else if ((hour >= 6 && hour <= 10) || (hour >= 16 && hour <= 20)) {
      trafficMultiplier = 1.2;
    } else if (hour >= 22 || hour <= 5) {
      trafficMultiplier = 0.85;
    }
    
    const randomFactor = 0.9 + (Math.random() * 0.2);
    const finalDuration = Math.round(baseDuration * trafficMultiplier * randomFactor);
    
    return {
      success: true,
      duration: `${finalDuration} min`,
      mock: true
    };
  }
  
  // Update display with loading state
  async function updateTimeDisplay() {
    const time = sliderValueToTime(parseInt(slider.value));
    currentTimeDisplay.textContent = time;
    
    // Rate limiting check
    const now = Date.now();
    if (now - lastApiCall < MIN_API_INTERVAL) {
      console.log('🗺️ Rate limiting API call');
      return;
    }
    lastApiCall = now;
    
    // Show loading indicator
    loadingIndicator.style.display = 'inline';
    durationDisplay.textContent = '--';
    
    // Get departure time
    const departureTime = getDepartureTime(parseInt(slider.value));
    
    try {
      // Fetch route data
      const routeData = await fetchRouteData(departureTime);
      
      if (routeData.success) {
        durationDisplay.textContent = routeData.duration;
        
        // Add indicators for data type
        if (routeData.mock) {
          durationDisplay.textContent += ' (demo)';
          durationDisplay.style.color = '#ea4335';
        } else if (routeData.cached) {
          durationDisplay.textContent += ' (cached)';
          durationDisplay.style.color = '#34a853';
        } else {
          durationDisplay.style.color = '#1a73e8';
        }
      } else {
        durationDisplay.textContent = 'Error';
        durationDisplay.style.color = '#ea4335';
      }
    } catch (error) {
      console.error('🗺️ Error updating display:', error);
      durationDisplay.textContent = 'Error';
      durationDisplay.style.color = '#ea4335';
    } finally {
      // Hide loading indicator
      loadingIndicator.style.display = 'none';
    }
  }
  
  // Debounced update function with increased delay
  function debouncedUpdate() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(updateTimeDisplay, 800); // Increased from 300ms to 800ms
  }
  
  // Initial display
  updateTimeDisplay();
  
  // Slider event listeners
  slider.addEventListener('input', () => {
    // Immediate time display update
    const time = sliderValueToTime(parseInt(slider.value));
    currentTimeDisplay.textContent = time;
    
    // Debounced route data update
    debouncedUpdate();
  });
  
  console.log('🗺️ Slider functionality initialized');
}

// Start initialization when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Manual trigger for testing (accessible from console) - Available immediately
window.mapsTimeScrubber = {
  forceInject: function() {
    console.log('🗺️ Manual force inject triggered');
    isExtensionActive = false;
    handleDirectionsFound();
  },
  showTest: function() {
    console.log('🗺️ Manual test indicator triggered');
    showTestIndicator();
  },
  checkDirections: function() {
    console.log('🗺️ Directions page check:', isDirectionsPage());
    console.log('🗺️ Directions panel found:', findDirectionsPanel());
  },
  status: function() {
    console.log('🗺️ Extension active:', isExtensionActive);
    console.log('🗺️ URL observers:', !!urlObserver, !!domObserver);
    console.log('🗺️ Current URL:', window.location.href);
    console.log('🗺️ Chrome runtime available:', !!chrome.runtime);
  },
  testSlider: function() {
    const slider = document.getElementById('time-slider');
    const duration = document.getElementById('scrubbed-duration');
    console.log('🗺️ Slider element:', !!slider);
    console.log('🗺️ Duration element:', !!duration);
    if (duration) console.log('🗺️ Current duration text:', duration.textContent);
  }
};

console.log('🗺️ Debug tools available: mapsTimeScrubber.status(), .forceInject(), .showTest(), .checkDirections(), .testSlider()');