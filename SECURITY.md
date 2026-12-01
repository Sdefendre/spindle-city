# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub Security Advisories:

1. Open <https://github.com/Sdefendre/spindle-city/security/advisories>
2. Choose **Report a vulnerability**.

Do not open a public issue for a security problem, and please do not include proof-of-concept exploit
details in a public issue, pull request or comment.

Include what you can: the affected file or URL, the browser and version, steps to reproduce, and the
impact you believe it has. You will get an acknowledgement as soon as the maintainer sees the report.
This is a small project without a paid on-call rotation, so there is no guaranteed response time.

## Scope

Spindle City is a static site. There is no backend, no database, no accounts, no cookies and no
telemetry, so the usual server-side risks do not apply. Reports that are in scope include:

- Cross-site scripting or HTML injection through map data, place names, saved state or URL parameters.
- Service worker or cache behaviour that serves attacker-controlled content, or that keeps serving a
  known-bad asset after an update.
- Path traversal or unexpected writes in the deployment workflow.
- Vulnerabilities in the vendored libraries (`dist/vendor/three.module.js`, `cannon-es.js`, and the
  loaders), where the issue is reachable from this game.

Out of scope:

- Missing security headers on third-party hosting, unless the missing header enables a concrete attack.
- Denial of service by simply playing the game on weak hardware.
- Reports that require the user to have already modified the game files, the browser or the host.
- Automated scanner output with no demonstrated impact.

## Supported versions

Only `main` and the deployed `gh-pages` build are supported. This project does not maintain older
branches.

## What the game stores

Progress, cash and settings live in `localStorage` on the player's device, under keys prefixed with the
game or city name. Nothing is sent anywhere. Clearing site data resets progress.
