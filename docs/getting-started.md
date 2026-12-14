# First run on macOS and Windows

1. Install [Node.js](https://nodejs.org/) (22.12+ in the 22.x series, 24.x, or 26 and later) and [GitHub CLI](https://cli.github.com/).
2. Open a new terminal so it sees the installed tools. On Windows, use PowerShell or Command Prompt.
3. Run `gh auth login --hostname github.com` and follow the sign-in prompts.
4. Clone the repository, or [download and extract the ZIP](https://github.com/shacharPash/pr-review-assistant/archive/refs/heads/main.zip). Open the folder that contains `package.json` in your terminal.
5. Run `npm start`. Setup installs from the lockfile and reuses those dependencies when the lockfile, Node major version, and platform architecture match. Setup also prepares the optional Chrome extension.

Keep the terminal open, then paste a GitHub PR URL or open the sample. You can read the diff and draft a manual review right away. When you are done, press Ctrl+C.

## Optional features

Use **Connect AI** for Claude, Codex or Gemini install and sign-in steps. AI starts off. Read the sharing details in **Local data & AI** before enabling it. The app checks whether it can find the selected CLI. It checks sign-in, model access and quota when you make an AI request.

See the [README](../README.md) for the optional Chrome extension, Jira and macOS shortcuts.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| PowerShell blocks `npm.ps1` | Run `npm.cmd start`. |
| The browser did not open | Open `http://localhost:5173` in your browser. |
| GitHub needs setup | Follow the setup panel's instructions, then click **Check again**. After installing GitHub CLI, restart the terminal and app to update their PATH. |
| Dependencies failed to install | Address the npm error and run `npm start` again. |
| Port 5173 is busy | Check whether the app is already running there. Stop the earlier app from its terminal if you want to start this copy. |
| A private PR does not load | Make sure your GitHub account can access the repository and has completed any required SSO authorization. |
