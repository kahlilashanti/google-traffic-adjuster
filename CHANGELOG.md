# Changelog

All notable changes to the Google Maps Time Slider extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

---

## [1.1.0] - 2026-01-23

### Added - Major UX Improvements ✨
- **Glassmorphic settings modal** - Beautiful frosted glass overlay for API key configuration (no more leaving Google Maps!)
- **Simulated traffic mode** - Works instantly without any setup or API key required
- **Real-time traffic mode** - Add your Google Maps API key for actual traffic predictions
- **Visual data source indicators** with click-to-configure:
  - 📊 (orange, clickable) = Simulated traffic data - click to add API key
  - 💾 (blue) = Real Google Maps traffic data (cached, up to 20 min old)
  - ✓ (green) = Real Google Maps traffic predictions (live)
- **Improved route extraction** - Better detection of Google Maps duration from DOM
- **Auto-close modal** - Settings modal closes automatically after saving with confirmation message
- **Baseline-based simulation** - Simulated mode uses actual Google Maps current duration as baseline

### Changed
- Removed trip counter feature (simplified UI)
- Removed refresh button (automatic updates work better)
- Reduced script reloading - only initializes once per page load
- Updated manifest description to meet 132 character limit
- Traffic multipliers now apply to real Google Maps baseline instead of hardcoded 25 minutes

### Fixed
- Fixed constant script reloading issue on Google Maps navigation
- Fixed route change detection to properly clear cache on new searches
- Fixed API key validation to allow openOptions action
- Improved logging for debugging route extraction and API usage
- Better handling of missing duration data from Google Maps DOM

### Technical Changes
- Added `isInitialized` flag to prevent multiple initializations
- Modal HTML and functionality now injected with slider
- Changed from opening options page to showing inline modal
- Added currentDuration parameter to API requests for better baseline
- Background script now uses Google Maps duration or falls back to 25 min default
- Improved glassmorphic CSS with backdrop blur effects

### Security
- API key format validation (must match AIza[A-Za-z0-9-_]{35} pattern)
- Secure storage in chrome.storage.sync
- All settings handled locally in browser
- No data transmission except to Google Maps API (when key provided)

---

## [1.0.0] - 2025-01-17

### Added
- Initial release of Google Maps Time Slider extension
- Interactive time slider widget for Google Maps directions
- Real-time travel time estimates using Google Directions API
- Synthetic demo mode when API key is not configured
- Traffic pattern detection (rush hour, late night, weekend)
- Secure API key management through extension settings
- Request caching (1 hour TTL, 1000 item limit)
- Rate limiting (10 requests per minute)
- XSS and injection protection
- Enterprise-grade security measures

### Security
- Content Security Policy enforcement
- Origin validation for all messages
- Input sanitization with HTML entity encoding
- API key format validation
- Secure storage in chrome.storage.sync
- Rate limiting to prevent abuse
