// Simple test content script
console.log('🗺️ SIMPLE CONTENT SCRIPT LOADED');

// Create visible test element immediately
const testDiv = document.createElement('div');
testDiv.style.cssText = `
  position: fixed !important;
  top: 10px !important;
  right: 10px !important;
  background: red !important;
  color: white !important;
  padding: 20px !important;
  z-index: 999999 !important;
  font-size: 16px !important;
`;
testDiv.textContent = 'EXTENSION WORKING!';
document.body.appendChild(testDiv);

// Make debug function available
window.testExtension = function() {
  console.log('Extension test function called');
  return 'Working!';
};

console.log('🗺️ Test function available: testExtension()');