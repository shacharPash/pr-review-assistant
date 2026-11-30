# Agent entry point

## Installation requests

When the user says "install this", "set this up", or similar, treat installation
as the app PLUS its Chrome extension by default. Do not ask the user to name an
instruction file or mention the extension separately.

Read [docs/INSTALL-WITH-AGENT.md](docs/INSTALL-WITH-AGENT.md) and execute its
checklist. Prepare dependencies and the extension, start the local app, verify
health, and help the user load and pin the extension. Ask only for missing choices
or actions that need the user (account sign-in, browser confirmation, occupied
port decisions). Never claim a sign-in or browser installation succeeded without
checking it. Do not enable AI, autostart, or paid services without the user's choice.

## Development requests

Read CLAUDE.md for project conventions. Preserve unrelated local edits. Run
relevant tests and the production build. Do not push or publish unless requested.
