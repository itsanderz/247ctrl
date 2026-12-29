# How 247 changes

Maintainers own releases, moderation and final scope decisions. Contributors can propose a change by documenting a streamer’s problem, alternatives and a testable outcome. Keep decisions and reasons on the issue. Record dissent and invite another maintainer to review disputed decisions. Invite regular contributors to maintain an area by public agreement and with their consent.

## Weekly triage

1. Read the private inbox on the site host. Remove personal details. Ask permission before quoting. Merge duplicates by linking related public issues. Record the private reference and public issue number together only in a private tracker.
2. Assign one type (bug, enhancement or documentation), an area and a status. Prioritize lost data or interrupted broadcasts first. Handle security reports privately.
3. Move items through Needs triage → Ready → In progress → In review → Done. Ready requires acceptance criteria. Add good first issue only for scoped work with a test plan. Record the reason for deferrals and closures.
4. Link the PR to the issue. Require green CI and independent review when available. Never bypass a failing test. With one maintainer, document self-review and the rollback plan. Squash merge after review.

## Releases

Keep a short user-facing entry under Unreleased in CHANGELOG.md. At release, move entries to a dated version, bump package.json, rebuild docs and deployment, test a clean installation and a backed-up upgrade, then tag the reviewed commit. Publish matching GitHub release notes with migration instructions, known issues and rollback steps. Use patch versions for compatible fixes. Revert a bad change through a reviewed PR and publish a new patch. Never replace an existing tag.

## Before opening the project

Use a clean repository with no benchmark history, secrets, private recordings or inbox data. Enable Issues and private vulnerability reporting. Configure a project board with the statuses above, protect main with PRs and the test check, and enable one required reviewer once two maintainers are available. Confirm the private reporting channel works before inviting users.

Set REPO_URL to the public project, COMMUNITY_URL to the official HTTPS feedback page for local installs and SPONSOR_URL to a verified funding page. Once enrolled, add the confirmed account to .github/FUNDING.yml and enable sponsorships. Leave funding links unset until then.
