# Changelog

All notable changes to Time Scrubber for Google Maps will be documented in this file.

## [1.3.0] - 2026-01-27

### Added
- Local API key configuration system with `config.local.js`
- Comprehensive rate limiting system:
  - 15 requests per day
  - 75 requests per week
  - 5 requests per minute (burst protection)
  - 5-minute cooldown on burst limit violation
- Smart caching with 1-hour TTL and 15-minute time granularity
- Rate limit notification banners with reset time display
- Automatic cache cleanup every 2 hours via alarms API
- User ID generation for tracking (local only)

### Changed
- Migrated from embedded API key to user-provided local configuration
- Improved security with gitignored API key file
- Enhanced background service worker with integrated rate limiting and caching
- Updated content script to handle rate limit responses
- Improved error handling and user feedback

### Removed
- Old `config.js` file with insecure API key storage
- All backup and legacy files (content.js, content-simple.js, etc.)
- Documentation files from repository (kept locally)

### Security
- API keys now stored in gitignored `config.local.js` file
- No API keys committed to repository
- Enhanced input sanitization
- Origin validation for API requests

## [1.1.0] - 2025-09-19

### Added
- Glassmorphic settings modal for API key configuration
- Simulated traffic mode for testing without API key
- Draggable time scrubber widget
- Collapsible interface with toggle button

### Changed
- Improved UI with modern glassmorphism design
- Enhanced user experience with drag-and-drop positioning
- Better visual feedback and animations

## [1.0.0] - 2025-09-05

### Added
- Initial release
- Interactive 24-hour time slider on Google Maps
- Real-time traffic predictions via Google Maps Directions API
- Route detection from URL and page content
- Duration extraction from Google Maps UI
- Automatic route change detection
- Debounced API calls to minimize requests
- Clean, minimal interface

### Features
- Time slider with 15-minute increments
- Current time display
- Duration display with loading states
- Automatic initialization on directions pages
- URL change monitoring
- DOM mutation observer for route updates
