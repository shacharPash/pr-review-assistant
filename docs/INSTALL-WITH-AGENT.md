# Install PR Review Assistant with an agent

Copy this request to your coding agent:

> Install https://github.com/shacharPash/pr-review-assistant

The app and Chrome extension are included by default. The root AGENTS.md and CLAUDE.md point agents here; users do not need to know this filename.

## Agent checklist

1. Check Node (22.12+, 24 or 26+), Git and GitHub CLI. Explain missing prerequisites and use the user's normal package manager with permission. Never use sudo or change browser enterprise policies just to install the extension.
2. Clone the repository into an unused directory, or reuse an existing clean checkout. Do not reset or overwrite user changes. Do not copy credentials into the repository.
3. Run `gh auth status`. If needed, guide the user through `gh auth login` in their own terminal. Do not request tokens in chat.
4. Run `npm run setup`. It installs locked dependencies, checks tools and prepares `dist/chrome-extension`. Run `npm run build`.
5. Check whether port 5173 is occupied before starting. Reuse an existing instance only if it belongs to this checkout; never kill an unrelated process. The Chrome extension currently requires port 5173.
6. Start `npm run preview`, keep the process alive, and verify `http://localhost:5173/api/health`. Open the app for the user. Report missing CLI tools without calling them authenticated.
7. Guide the user to `chrome://extensions`, Developer mode, Load unpacked, and the absolute `dist/chrome-extension` directory printed by setup. Pin the extension. Chrome's confirmation is a user action. Do not claim the extension is installed until it is visible and enabled.
8. Ask which optional AI provider to use. The Connect AI dialog gives installation and sign-in commands. Let the user complete login and enable AI consent. Do not send private PR code merely to test installation; use a synthetic prompt or a public example approved by the user.
9. Open a GitHub PR with the extension and verify that the same PR opens locally. Do not post a review during installation. If browser control is unavailable, clearly mark this as a manual check.
10. Explain how to stop (Ctrl+C), restart (`npm start`), and update (stop, `git pull --ff-only`, `npm start`, then Reload the extension). On macOS offer `npm run make-launcher`; autostart is optional, never silently enabled.

## What is and is not automatic

The setup command prepares the app and a clean extension folder. GitHub/AI sign-in and Chrome's Load unpacked step require user participation. The extension does not start the server. A Chrome Web Store listing would remove the Developer mode step, but this repository does not currently include a published store listing.

For a first beta, macOS is the primary verified platform. Windows/Linux need a clean-machine smoke test before claiming full support. An installed CLI does not prove sign-in, model availability or quota.

The generated extension includes a local startup command with the absolute installation path. Its help page can copy that command from any terminal directory. After moving the checkout, run `npm run extension:prepare` and reload the extension. Do not distribute your generated extension folder; each user should prepare their own.
