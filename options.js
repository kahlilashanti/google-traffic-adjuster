// Options page for Google Maps Time Scrubber
console.log('🗺️ Options page loaded');

document.addEventListener('DOMContentLoaded', async () => {
    const apiKeyInput = document.getElementById('apiKey');
    const saveButton = document.getElementById('saveButton');
    const testButton = document.getElementById('testButton');
    const statusMessage = document.getElementById('statusMessage');
    const statusIndicator = document.getElementById('statusIndicator');
    const statusText = document.getElementById('statusText');

    // Load existing settings
    await loadSettings();

    // Save button handler
    saveButton.addEventListener('click', async () => {
        await saveSettings();
    });

    // Test button handler
    testButton.addEventListener('click', async () => {
        await testApiKey();
    });

    // Auto-save on input (debounced)
    let saveTimeout;
    apiKeyInput.addEventListener('input', () => {
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(async () => {
            await saveSettings();
        }, 1000);
    });

    async function loadSettings() {
        try {
            const result = await chrome.storage.sync.get(['googleApiKey']);
            if (result.googleApiKey) {
                apiKeyInput.value = result.googleApiKey;
                updateStatus(true, 'API key configured');
            } else {
                updateStatus(false, 'No API key configured - using demo data');
            }
        } catch (error) {
            console.error('🗺️ Error loading settings:', error);
            showMessage('Error loading settings', 'error');
        }
    }

    async function saveSettings() {
        try {
            saveButton.disabled = true;
            saveButton.textContent = 'Saving...';

            const apiKey = apiKeyInput.value.trim();
            
            await chrome.storage.sync.set({
                googleApiKey: apiKey
            });

            if (apiKey) {
                updateStatus(true, 'API key saved');
                showMessage('Settings saved successfully! Real traffic data will be used.', 'success');
            } else {
                updateStatus(false, 'No API key - using demo data');
                showMessage('Settings saved. Extension will use demo data.', 'success');
            }

        } catch (error) {
            console.error('🗺️ Error saving settings:', error);
            showMessage('Error saving settings. Please try again.', 'error');
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = 'Save Settings';
        }
    }

    async function testApiKey() {
        const apiKey = apiKeyInput.value.trim();
        
        if (!apiKey) {
            showMessage('Please enter an API key to test', 'error');
            return;
        }

        try {
            testButton.disabled = true;
            testButton.textContent = 'Testing...';

            // Test API key with a simple geocoding request
            const testUrl = `https://maps.googleapis.com/maps/api/directions/json?origin=New+York,NY&destination=Los+Angeles,CA&key=${apiKey}`;
            
            const response = await fetch(testUrl);
            const data = await response.json();

            if (data.status === 'OK') {
                showMessage('✅ API key is valid and working!', 'success');
                updateStatus(true, 'API key is valid');
            } else if (data.status === 'REQUEST_DENIED') {
                showMessage('❌ API key is invalid or doesn\'t have permission for Directions API', 'error');
                updateStatus(false, 'API key is invalid');
            } else if (data.status === 'OVER_QUERY_LIMIT') {
                showMessage('⚠️ API key is valid but you\'ve exceeded your quota', 'error');
                updateStatus(true, 'API key valid (quota exceeded)');
            } else {
                showMessage(`❌ API test failed: ${data.error_message || data.status}`, 'error');
                updateStatus(false, 'API key test failed');
            }

        } catch (error) {
            console.error('🗺️ Error testing API key:', error);
            showMessage('❌ Error testing API key. Please check your internet connection.', 'error');
            updateStatus(false, 'API key test failed');
        } finally {
            testButton.disabled = false;
            testButton.textContent = 'Test API Key';
        }
    }

    function updateStatus(isConfigured, text) {
        statusIndicator.className = `status-indicator ${isConfigured ? 'configured' : ''}`;
        statusText.textContent = text;
    }

    function showMessage(message, type) {
        statusMessage.textContent = message;
        statusMessage.className = `status ${type}`;
        statusMessage.style.display = 'block';

        // Auto-hide after 5 seconds
        setTimeout(() => {
            statusMessage.style.display = 'none';
        }, 5000);
    }
});