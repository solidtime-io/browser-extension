# Solidtime Browser Extension

The official browser extension for [Solidtime](https://www.solidtime.io) - the modern open-source time tracker.

Track time directly from your project management tools with seamless integration into Linear, Jira, and Plane.

## Download

- **Chrome/Edge/Brave:** [Chrome Web Store](https://chromewebstore.google.com/detail/solidtime/hpanifeankiobmgbemnhjmhpjeebdhdd)
- **Firefox:** [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/solidtime/)

## Features

- ⏱️ **Quick Time Tracking** - Start and stop timers directly from issue pages
- 🔗 **Platform Integration** - Works seamlessly with Linear, Jira, and Plane
- 🎯 **Issue Context** - Automatically captures issue IDs and titles in your time entries
- 🏢 **Organization Management** - Switch between multiple organizations
- 🔒 **Secure OAuth** - Safe authentication with PKCE
- 🌐 **Self-Hosted Support** - Connect to your own Solidtime instance

## Supported Platforms

| Platform | Tracker Position |
| --- | ----------- |
| Linear | <img alt="Linear issue with the solidtime Start Tracking button in the Time Tracking section of the properties sidebar" src="docs/screenshots/linear.png" /> |
| Jira | <img alt="Jira issue with the solidtime Start Tracking button" src="https://github.com/user-attachments/assets/d3d24ff0-6a87-44cc-a7f6-0fce459a5456" /> |
| Plane | <img alt="Plane work item with the solidtime Start Tracking button at the end of the actions toolbar" src="docs/screenshots/plane.png" /> |


More coming soon!

## Setup

### For Self-Hosted Instances

If you're using a self-hosted Solidtime instance, see the [Docker setup guide](https://docs.solidtime.io/self-hosting/guides/docker) for instructions on configuring browser extension access.

## Development

### Prerequisites

- Node.js 18+
- npm or pnpm

### Installation

```bash
npm install
```

### Development

```bash
# Chrome
npm run dev

# Firefox
npm run dev:firefox
```

### Build

```bash
# Chrome
npm run build

# Firefox
npm run build:firefox
```

### Release

Push a version tag, for example `git tag v0.0.9 && git push origin v0.0.9`. The release workflow takes the version from the tag (the `0.0.0` in `package.json` is a placeholder) and submits to the Chrome Web Store and Firefox Add-ons once the run is approved.

## License

See the main [Solidtime repository](https://github.com/solidtime-io/solidtime) for license information.
