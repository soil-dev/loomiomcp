/**
 * Single source of truth for the connector's own version and the
 * Loomio release it was last verified against.
 *
 * `VERSION` is what `package.json` says — `tests/version.test.ts` pins
 * the two together because v0.0.9 shipped with the McpServer literal
 * lagging `package.json`, so MCP clients reported a stale version while
 * the registry showed the new one. Every place that needs the version
 * (the McpServer descriptor, the outbound `User-Agent`, `/health`)
 * imports it from here.
 *
 * `TESTED_LOOMIO_VERSION` is the Loomio release whose controllers,
 * serializers and routes this connector was checked against. Loomio
 * publishes no API compatibility or deprecation policy and ships tags
 * frequently, so the health probe compares the instance's reported
 * `major.minor` to this and logs a one-time `loomio.version_drift`
 * warning when they differ — a prompt to re-verify, not an error.
 *
 * 3.22.1 (since 0.0.20): the routes are unchanged since 3.14 (`/user0`,
 * `/server0`, the `/b2` / `/b3` compatibility paths still mounted). What
 * 3.16 – 3.22 changed and the connector follows: `POST …/polls` saves a
 * draft unless told to open (3.22.0 — `open_now`), the Moderator role and
 * event polls (3.21.0), quorum operators, vote-weight totals, group poll
 * lists that include polls inside discussions (3.16.0), spam-rule
 * refusals on the user API (3.17.0). Checked against Loomio's source at
 * v3.22.1 and v3.22.2 and live against a 3.22.1 instance in a sandbox
 * group (reads, writes, the Markdown guard). The server-API tools remain
 * verified through Loomio's source, tests and docs only.
 *
 * 3.23.0 (since 0.0.21): `git` trees of v3.22.2 and v3.23.0 compared —
 * routes, User / Server API controllers, permitted params and the poll,
 * thread and Markdown services are identical; only AuthorSerializer's
 * placeholder name changed (no email domain in it any more). Live: the
 * read tools only; the writes were last run live on 3.22.1.
 */
export const VERSION = "0.0.21";

export const TESTED_LOOMIO_VERSION = "3.23.0";
