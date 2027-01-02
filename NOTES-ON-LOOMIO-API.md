# Notes on the Loomio public APIs

Empirical / source-verified behaviour that informs the tool schemas.
Update as we learn more.

Unless a section says otherwise, "current" means **Loomio 3.22.1** —
the release this connector is verified against since 0.0.20
(`TESTED_LOOMIO_VERSION` in `src/version.ts`; tag `v3.22.1`, 057c49682,
with `v3.22.2` read as well). What changed after 3.15.0 is in "Loomio
3.15.0 → 3.22.2 changes that matter" below; statements made "at 3.15.0"
elsewhere in this file were re-read against v3.22.2 only where that
table says so. From 0.0.18 the reference was **3.15.0**: commit
5cde393b9, 87 commits after tag `v3.14.0`, whose `Version.current`
already said 3.15.0; `v3.14.1` was the last tag on 2026-11-06. The 3.13.1 → 3.15.0
changes — the versioned API paths (`/user0`, `/server0`), the poll
field renames, the inverted thread setting — are collected in "Loomio
3.13.1 → 3.15.0 changes that matter" below. Paths in this file are
written in their pre-3.14 form (`/b2/…`, `/b3/…`) except where the
section is about the paths; poll fields are named as Loomio 3.14+
names them, with the older name in parentheses where it helps. Before
that, "current" meant **Loomio 3.13.1** (tag `v3.13.1`), the release
verified against since 0.0.16. The 3.9.0 →
3.13.1 changes were taken from Loomio's source, tests and OpenAPI
document at the two tags on 2026-10-24 (the OpenAPI document moved to
`docs/help/en/user_manual/integrations/api/openapi.yaml`) and, for the
b2 reads, checked against sanitized live captures from a 3.13.1
instance; they are collected in "Loomio 3.9 → 3.13.1 changes that
matter" below, and the sections they touch are dated where the
behaviour differs by version. The b3 provisioning routes (3.13.0+) are
verified against source, tests and documentation only. Before 3.13.1,
"current" meant **Loomio 3.9.0** (tag `v3.9.0`, 2026-09-23). Facts were taken from
Loomio's source at tag `v3.8.1` (2026-09-18) and re-checked at `v3.9.0`
and master on 2026-10-02: the `namespace :b2` / `:b3` route blocks, the
OpenAPI document and `permitted_params.rb` are byte-identical between
the two tags, and the 3.8.1 → 3.9.0 diff touches no b2 / b3
controller, `app/models/permitted_params.rb`, ability or b2-emitted
serializer (its only serializers are `current_user` and `pending`;
`GroupService.invite`, under `manage_memberships`, gains an optional
`recipient_audience` that resolves to `User.none` when absent) — so
every 3.8.1 citation below holds for 3.9.0
(see the 3.9.0 row of the changes table). Files cited: `config/routes.rb`,
`app/controllers/api/b2/*.rb` (`base_controller.rb`,
`response_options.rb`, `threads_controller.rb`, `search_controller.rb`,
`reports_controller.rb`, `groups_controller.rb`, the discussions / polls
/ comments / memberships controllers), `app/models/permitted_params.rb`,
`app/controllers/api/b3/users_controller.rb`,
`app/controllers/api/v1/snorlax_base.rb`, `app/serializers/*.rb`,
`app/queries/topic_query.rb`, `app/services/participation_report_service.rb`,
`app/services/thread_markdown_service.rb`, `app/services/poll_service.rb`,
`app/models/ability/*.rb`, `app/models/poll.rb`, `config/poll_types.yml`,
`test/controllers/api/b2/*_test.rb`, and the OpenAPI document at
`docs/user_manual/integrations/api/openapi.yaml` (on master since
c47d783cf, 2026-09-30: `docs/en/user_manual/integrations/api/openapi.yaml`,
same bytes). Where code and docs
disagree, code and tests win. Response **shapes** were additionally
checked against sanitised live captures of every read endpoint from a
3.8.1 instance (2026-09-20), re-run against the same instance on 3.9.0
(2026-10-02, identical), and the write path against a sandbox group
of the same instance while on 3.8.1 (see "Verified live"). Sections marked
**historical** describe older Loomio behaviour and are kept so the
connector's own history stays legible; they are not current guidance.

## The User API and the Server API (`/user0`, `/server0`; `/b2`, `/b3` before 3.14)

Loomio's `/api/...` namespaces, as of 3.15.0:

- **User API** — `/api/user0` since Loomio 3.14.0 (81fbad246),
  `/api/b2` before. Documented at
  https://www.loomio.com/docs/en/user_manual/integrations/api/user-api
  (formerly `/help/api2`) and in Loomio's own OpenAPI document.
  Controllers in `app/controllers/api/user0/` (`api/b2/` through 3.13)
  are the implementation; authentication is the per-user API key as a
  bearer token, and every request runs with that user's permissions.
  **All non-admin tools in this connector hit this API.** On 3.14+ the
  `/b2` path still answers — `config/routes.rb` mounts the same
  controllers under both (`scope 'b2', module: 'user0'`) — but the
  release notes say the old paths "will be removed in a later release",
  and `/b2` is not a plain alias: `Api::User0::LegacyB2Fields` rewrites
  the poll fields on that path back to the pre-3.14 names, in requests
  and responses (see the 3.13.1 → 3.15.0 table). (The older `b1`
  namespace was removed in Loomio 3.1.0.)
- **Server API** — `/api/server0` since 3.14.0, `/api/b3` before
  (`scope 'b3', module: 'server0'`). Documented at
  https://www.loomio.com/docs/en/user_manual/integrations/api/server-api.
  A different secret: a bearer token validated with `secure_compare`
  against `ENV['SERVER_API_KEY']` on the Loomio server (`B3_API_KEY`
  before 3.14, and still read while `SERVER_API_KEY` is unset; ≥ 17
  chars — since 3.14 a shorter configured key stops Loomio from
  starting). It covers user index / show / update / destroy / redact,
  deactivate / reactivate, lookup by external identity and, since 3.13,
  group and membership provisioning. The connector wraps `deactivate`,
  `reactivate`, `show` (by id or identity), `index` and the provisioning
  routes listed under "Endpoints wrapped", behind opt-in
  `LOOMIO_B3_API_KEY`; the rest is deliberately not wrapped (below).
  "b3" stays the connector's name for this tool set: the tool names,
  the env var and `check_connection`'s `b3_enabled` are unchanged.
- **Which generation the connector sends** (`src/loomio/api-dialect.ts`):
  the Loomio version the key-health probe reads from the public
  `GET /v1/boot/version` decides — ≥ 3.14.0 → `/user0` and `/server0`;
  < 3.14.0, or no version known yet → `/b2` and `/b3`. The first probe
  of a process knows no version and takes `/b2/groups`, which every
  supported Loomio (3.8 through 3.15) answers; later probes use
  `/user0/groups` on 3.14+ (`healthProbePath`, `src/loomio/health.ts`).
  The legacy path is safe for every read and for every write except the
  renamed thread settings, because `src/loomio/poll-fields.ts` renames
  what comes back and translates what goes out (see the table); a write
  carrying `polls_one_at_a_time` or `attachments_admin_only` resolves
  the dialect first (`resolveApiDialect`, which probes when the version
  is unknown).
- **`v1`** — Loomio's internal browser API (~37 controllers). It
  authenticates by session cookie (plus Cloudflare Turnstile on login)
  and does **not** read the API key; see DESIGN.md. The connector makes
  exactly one v1 request: the public `GET /api/v1/boot/version`
  (`{ "version": "3.8.1", … }`), read by the key-health probe with no
  credential. The `GET /api/v1/events` reader (`list_events`,
  `get_user_activity` ≤ 0.0.11) and the `GET /api/v1/groups/{id}`
  privacy lookup (`create_discussion` ≤ 0.0.11) are gone.

## Auth

API key passed in an HTTP bearer header:

```text
Authorization: Bearer API_KEY
```

`Api::B2::AuthenticatesApiKey#current_user` is
`User.active.find_by(api_key: bearer_token.presence || request.request_parameters[:api_key])`
— so the key is read from the `Authorization` header, or (undocumented,
POST bodies only) from a body parameter; **never** from the query
string. The connector uses the header for reads and writes alike.

**Changed 2026-07-25 (Loomio 3.1.3).** Previously the key travelled as
`?api_key=…` in the query string. A request carrying it that way is now
treated as unauthenticated and answers
`403 {"error":"You are not authorized to access this page."}` — the same
body as a wrong or rotated key. `tests/loomio-auth.test.ts` pins the
bearer scheme.

**The key rotates.** Loomio regenerates a user's `api_key`:

- whenever that user's password changes
  (`UserService.rotate_credentials_after_password_change`, Loomio ≥ 3.1.0
  — it also rotates `email_api_key`, `secret_token`, `unsubscribe_token`,
  destroys unused login tokens and signs out other sessions);
- once for every user, by migration `RotateExposedUserApiKeys` in Loomio
  3.3.1 (2026-08-24), because group exports had contained keys;
- on account redaction (`RedactUserWorker`).

A deactivated user's key stops authenticating (`User.active`). The
current key is shown on the user's API access page,
`/profile/api_access`; no API returns another user's key (the b3 user
payload does not include it). The connector's key-health probe
(`src/loomio/health.ts`) exists because of this — see DEPLOY.md.

Consequences:

- No credential ever appears in a URL, so nothing to leak via access
  logs. `src/log.ts` still drops query strings as defence in depth, and
  no headers are logged.
- Override base URLs are gated to https / loopback http in
  `src/loomio/client.ts`.
- Every request carries `User-Agent: loomiomcp/<version>`. Not for
  Loomio's sake — for the CDN/WAF that may sit in front of it (Cloudflare
  blocks default library user-agents with a 403 that never reaches
  Loomio; the connector recognises that body).

## Base URL

`https://www.loomio.com/api` — the namespace (`user0` / `server0` /
`v1`; `b2` / `b3` before Loomio 3.14) is part of each path so a single
client serves all of them. The **web** origin
for the canonical links the tools return is the same value with its
trailing `/api` removed (`siteBaseUrl` in `src/loomio/shape.ts`).

## Endpoints wrapped

### User API (per-user api_key)

Paths are written in their pre-3.14 form, `/b2/…`; on Loomio ≥ 3.14
the connector sends the same route under `/user0/…` (see "The User API
and the Server API" above). Every read below also carries the connector's read profile — an explicit
`exclude_types=…` or `compact=1` (see "Pagination and response options")
— which the table omits for brevity. Writes carry neither.

| Method | Path | Tool | Notes |
|---|---|---|---|
| GET | `/b2/groups` | `list_groups`, `check_connection`, the key-health probe | `current_user.groups`; paged since 3.11.1 (bc1a6cc02): limit 50/500, offset, order id, meta.total full — the connector sends `limit=500&offset=…` (the probe sends neither and gets the first 50); before 3.11.1 the whole set every call |
| GET | `/b2/groups/{id\|key\|handle}` | `get_group` | `can?(:show, group)`; hidden → 403 "Not authorized to show Group.", unknown → 404 |
| GET | `/b2/discussions?group_id=…&status=…&limit=…&offset=…` | `list_discussions` | always sends `status` (default `open`); keeps `topics` |
| GET | `/b2/discussions/{id\|key}` | `get_discussion`; the `discussion_id` resolver of the thread tools and `create_poll` (`compact=1`); `get_thread_markdown`'s guard (profile `thread_guard` = compact minus `topic`, so the topic row with `items_count` arrives) | |
| POST | `/b2/discussions` | `create_discussion` | NESTED `{"discussion":{…}}` |
| PATCH | `/b2/discussions/{id\|key}` | `update_discussion` | NESTED |
| DELETE | `/b2/discussions/{id\|key}` | `delete_discussion` | soft discard |
| GET | `/b2/polls?group_id=…&status=…&limit=…&offset=…` | `list_polls` | always sends `status` (default `active`); keeps `topics` |
| GET | `/b2/polls/{id\|key}` | `get_poll`; the `poll_id` resolver of the thread tools and `get_thread_markdown`'s guard (both `thread_guard`: the poll, its thread's topic row — so the header names the thread, a discussion for a poll inside one — and `my_stance`) | |
| POST | `/b2/polls` | `create_poll` | NESTED `{"poll":{…}}` + top-level `recipient_*`; `topic_id`, never `discussion_id` |
| PATCH | `/b2/polls/{id\|key}` | `update_poll` | NESTED; `recipient_*` nested only |
| DELETE | `/b2/polls/{id\|key}` | `delete_poll` | soft discard |
| GET | `/b2/threads?limit=…&offset=…` | `list_threads` | `TopicQuery.visible_to(user)`; no group filter; `meta.total` |
| GET | `/b2/threads/{topic_id}` | `get_thread_markdown`'s guard by `topic_id` (`compact=1`); `create_poll` when `topic_id` AND `group_id` are given: the row's `group_id` is cross-checked before the POST | one TopicSerializer row (`threads` root, with `topicable_type` / `topicable_id` / `items_count`) + the fronting `discussions` / `polls` record (a poll with `my_stance`); 404 for invisible; no tool of its own |
| GET | `/b2/threads/{topic_id}/items` | `list_thread_items`, `get_discussion` with `include_items`, `get_thread_markdown`'s guard scan | paged since 3.11.1 (bc1a6cc02): limit 50/500, offset, order sequence_id,id, meta.total full — the connector sends `limit` (≤ 500) and `offset` on every request; before 3.11.1 every item, whatever was asked; 404 for invisible; `compact=1`, plus `discussion` when the thread's record is already known, minus `reaction` with `include_reactions` |
| GET | `/b2/threads/{topic_id}/markdown` | `get_thread_markdown` | `{markdown}`; `authorize!(:export, thread)` since 3.10.0 (= `can?(:show)`); until_vote ignored since 3.10 (df28cf845) — the connector's guard refuses that case first; 404 for invisible |
| GET | `/b2/search?query=…\|author_id=…&group_id=…&types=…&tag=…&order=…` | `search_content`; `get_user_activity` (author mode) | cap 20; no `meta.total`; `exclude_types` ignored, `compact=1` honoured |
| GET | `/b2/reports?section=users&group_scope=…&group_ids=…&start_month=…&end_month=…[&member_type=delegate]` | `get_participation_report` (one call), `get_user_activity` (one call per group) | plain hash; effective `group_ids` echoed |
| GET | `/b2/memberships?group_id=…&limit=…&offset=…` | `list_memberships` | `compact=1`; non-member → `200 []` |
| POST | `/b2/memberships` | `manage_memberships` | flat `{group_id, emails, remove_absent: 1?}` |
| POST | `/b2/comments` | `create_comment` | FLAT `{discussion_id \| parent_id + parent_type, body, body_format}`; from 3.12.0 any other top-level key (query string included) is 400 |
| PATCH | `/b2/comments/{id}` | `update_comment` | FLAT `{body, body_format}` |
| DELETE | `/b2/comments/{id}` | `delete_comment` | soft discard |

### v1 (public, no credential)

| Method | Path | Used by |
|---|---|---|
| GET | `/v1/boot/version` | key-health probe — sent **without** the key; `{version}` |

### Server API — "b3" (server-instance secret; opt-in via LOOMIO_B3_API_KEY)

`/b3/…` is the pre-3.14 form; on Loomio ≥ 3.14 the connector sends
`/server0/…`.

| Method | Path | Tool |
|---|---|---|
| POST | `/b3/users/{id}/deactivate` | `deactivate_user` |
| POST | `/b3/users/{id}/reactivate` | `reactivate_user` |
| GET | `/b3/users/{id}` | `get_user` (by id) |
| GET | `/b3/users/identity/{identity_type}/{uid}` | `get_user` (by external identity) |
| GET | `/b3/users[?is_admin=true\|false]` | `list_users` |
| GET | `/b3/groups?limit=&offset=` | `list_instance_groups` (3.13.0+) |
| GET | `/b3/memberships?group_id=&limit=&offset=` | `list_instance_memberships` (3.13.0+) |
| POST | `/b3/memberships` | `add_group_members` (3.13.0+): flat `{group_id, emails}`, never `remove_absent` |
| PATCH | `/b3/memberships/{id}` | `update_membership_roles` (3.13.0+): nested `{membership: {admin?, delegate?}}` |
| DELETE | `/b3/memberships/{id}` | `revoke_membership` (3.13.0+) |

The collection routes `POST /b3/users/deactivate?id=` /
`…/reactivate?id=` still exist but are `deprecated: true` in Loomio's
OpenAPI document ("legacy query-ID route"); the connector uses the
member routes.

### Available in Loomio 3.8.1 – 3.15.0, deliberately not wrapped

| Method | Path | Why not |
|---|---|---|
| PATCH / DELETE | `/b3/users/{id}`, `/b3/users/identity/{type}/{uid}` | update (name, username, email, `is_admin` — so it can mint instance admins, and an email change hands the login to whoever owns the new address), hard destroy (`DestroyUserWorker`, cascades) and redact are irreversible, and Loomio records no actor identity for b3 calls — nobody could later tell which agent session did it. Deactivate / reactivate cover the operational need and are reversible. |
| POST | `/b3/users` (3.13.0+) | `is_admin` is a permitted field, so it creates instance admins; with a name and `DEFAULT_ONBOARDING_GROUP_ID` set it also silently joins a group. `add_group_members` already creates the accounts it needs (`User.find_or_create_by!`). |
| POST | `/b3/memberships` with `remove_absent: true` (3.13.0+) | A sync with an empty or wrong list revokes everyone absent from it — admins included, across every subgroup — with no admin check, in one transaction. `add_group_members` builds `{group_id, emails}` field by field under a strict schema. |
| PUT | every b3 `PATCH` route | Rails' deprecated alias of the same action. |
| POST | `/b3/users/{id}/redact`, `…/identity/{type}/{uid}/redact` | as above |
| * | `/b2/chatbots`, `POST /b2/chatbots/check` | Group-admin configuration of outgoing webhooks / Matrix bots (`current_user.adminable_groups.find(group_id)` → 404 for anyone else). `ChatbotSerializer` returns `server` — the webhook URL, which for most webhook kinds IS the credential — and `channel` to admins. Nothing an AI caller needs, and a leak surface if it were readable. |
| GET | `/b2/reports?section=base\|countries` | Per-interval instance / group-set totals with tag counts, and per-country totals. Not answerable per member the way `section=users` is, and not what a group's participation page shows members. |

## Request body shape: nested for discussions and polls, flat for comments

**Two eras.** Loomio **3.1.3 – 3.11.x** (verified live 2026-09-20 on a
3.8.1 sandbox, and against the source) is described first and in the
live table below. Loomio **≥ 3.12.0** (e5bd13dfc, "Preserve virtual
fields in User API JSON requests") puts `wrap_parameters false` on the
B2 base controller, which changes how a FLAT body is read but not what
the connector sends:

- A **nested** `{"discussion"|"poll": {…}}` body takes the same
  `params[resource_name].respond_to?(:permit)` branch on every version
  (b2/base_controller.rb:34-37 at 3.13.1; upstream test "nested JSON
  creates a group draft with every option",
  test/integration/b2_poll_requests_test.rb). So nested stays the
  cross-version shape for discussions and polls — on 3.9 – 3.11 a flat
  one still loses `group_id` and `options`.
- A **flat** body is now taken WHOLE as the resource hash (minus
  `api_key`, `format`, `controller`, `action`, `discussion`, `poll`,
  `id`), every top-level key permit-checked: an unknown one answers
  `400 {"error":400}` (`:raise`; upstream test "JSON cannot assign
  protected poll attributes"). For comments the fallback also DELETES
  `discussion_id` (b2/base_controller.rb:46-48), which is what keeps the
  connector's flat comment body valid (upstream "shared JSON handling
  preserves comment discussion context", b2_poll_requests_test.rb:135-148)
  — and makes any OTHER extra key on a comment write, a read profile's
  `exclude_types` / `compact` in the query string included (Rails merges
  query and body), a 400. The connector sends exactly the permitted keys
  and never a read profile with a write.
- b3 controllers do not opt out of ParamsWrapper; `PATCH
  /b3/memberships/{id}` is sent explicitly nested (`{membership: {…}}`)
  so it never depends on the wrapper, and `POST /b3/memberships` parses
  `raw_post` itself and reads `group_id` / `emails` from the top level.

On **3.1.3 – 3.11.x**, two Rails mechanisms meet in
`Api::B2::BaseController#permitted_params`:

1. `permitted_params` uses `params[resource_name]` — the WRAPPED hash
   `{"discussion": {…}}` — when it is present, and otherwise falls back
   to the flat top-level hash minus a few reserved keys (`api_key`,
   `format`, `controller`, `action`, `discussion`, `poll`, `id`).
2. Rails' `wrap_parameters format: [:json]` is on
   (`config/initializers/wrap_parameters.rb`). For a JSON body it builds
   the wrapped hash ITSELF from the top-level keys — but only the keys
   that are COLUMNS of the resource's model (`attribute_names`).

So a **flat JSON** discussion or poll body reaches the controller
already wrapped, containing only column names. `group_id`, `private`,
`recipient_*`, a poll's `options` / `poll_option_names` are not columns
on Discussion / Poll and are **silently dropped**. Observed live:

| Body | Result |
|---|---|
| discussion, flat JSON `{group_id, title, description, description_format}` | **200** with `group_id: null` and `topics[0].group_id: null` — an orphan private thread. Silent misdirect. |
| discussion, nested `{"discussion": {group_id, …}}` | 200, `group_id` and `topic_id` set correctly |
| poll, flat JSON `{group_id, title, poll_type, options, closing_at}` | **200** with `group_id: null` and `poll_option_names: []` — an orphan poll with no options |
| poll, nested `{"poll": {group_id, …, options}}` | 200, group and options correct; standalone thread (`topicable_type: "Poll"`) |
| poll, nested with `topic_id` of a discussion | 200, attached to that thread (`topicable_type: "Discussion"`), `group_id` derived from the thread; option names are re-labelled in the instance's locale ("agree" → "Agree") |
| poll, nested with `discussion_id` | **400** (`PermittedParams#poll_attributes` has `topic_id`, not `discussion_id`) |
| comment, form-encoded `body=…&body_format=md` + `?discussion_id=` | **400** (observed on 3.8.1; a ≤ 3.11 result — the connector no longer sends forms on any version) |
| comment, nested `{"comment": {discussion_id, …}}` | **400** — wrapping hides `discussion_id` from the controller |
| comment, flat JSON `{discussion_id, body, body_format}` | 200, `parent_type: "Discussion"`, `parent_id` = the discussion, `topic_id` = its thread |
| PATCH nested (discussions, polls), flat (comments) | 200 (`versions_count` increments) |
| DELETE on all three | 200 with `discarded_at` set and title / body nulled — soft discard |

Hence `nestedBody` (discussions, polls) and `flatBody` (comments) in
`src/loomio/client.ts`, and the post-create guards in
`src/tools/discussions.ts` / `polls.ts`: if Loomio's echo disagrees with
the request on the group or thread, or shows no options although options
were sent, the tool throws **naming the created id** rather than report
success. Comments are flat because `CommentsController#create` reads
`params[:discussion_id]` from the TOP level (not a Comment column, so
wrapping leaves it there) and the permitted `comment` hash is the one
rule 2 builds from `body`, `body_format`, `parent_id`, `parent_type` —
all columns; Loomio's own tests ("create accepts a bearer token with
flat parameters", "update accepts a bearer token with flat parameters",
"destroy soft deletes comment") post exactly that, `as: :json`.

`PollService.invite` reads `recipient_user_ids` / `recipient_emails` /
`recipient_audience` / `notify_recipients` / `recipient_message` from the
RAW `params` (top level) on create, while `create_anonymous_poll_voters`
(for `specified_voters_only` anonymous polls) reads them from the
resource hash — so `create_poll` sends them in BOTH places. On update
`PollService.update` reads them from the resource hash only, so
`update_poll` nests them. `DiscussionService.create` / `update` read
them from the permitted hash, so `create_discussion` / `update_discussion`
nest them.

`action_on_unpermitted_parameters = :raise`: any key `PermittedParams`
does not list answers `400 {"error":400}`. That includes `compact` /
`exclude_types` if they ever reached a write's resource hash — on ≥ 3.12
a flat comment write's whole top level IS that hash — so the read
profiles are never spread into a write nor sent in its query string.

**Tags on create (3.13.0+, 5934ab182).** `DiscussionService.create` /
`PollService.create` keep only the tag names the actor may use
(`TagService.permitted_tag_names`): a name the group lacks, sent by a
user who may not create tags, is dropped SILENTLY and the record is
created without it. On ≤ 3.12 `TagService.authorize_create_tag_names!`
refused the whole create with the bare generic 403 instead (the
connector's 403 classifier mentions that on the two creates). No
upstream test proves that the create echo carries the tags, so the
connector does not compare them.

**Format fields default to `md`, not to anything of the group's.**
`discussions.description_format`, `polls.details_format` and
`comments.body_format` are all `default: "md", null: false` in
db/schema.rb (3.8.1); no service on the b2 write path assigns them
(`PollService` touches `user.default_format` only for a stance's
`reason_format`), and `Group#description_format` is the group's OWN
description, not a default for its threads. An HTML body sent without
its format is stored as Markdown: the Vue client renders it anyway
(marked passes raw HTML through), but every server-side rendering —
notification emails, chatbot posts, exports, `*_visible_text` — goes
through `MarkdownService.render_html` (Redcarpet, `filter_html: true`)
and strips the tags. The connector's create schemas refuse a body that
starts with a block-level tag unless the format is sent; the update
schemas say an omitted format keeps the stored one (0.0.11's "defaults
to Loomio's group default" described a setting that does not exist).

**`notify_on_open` (polls).** A Poll column, `default: true, null:
false`, in `PermittedParams#poll_attributes`. `PollService.build` sets
`opened_at = Time.now` when `closing_at` is present (and `opening_at`
blank or past); `PollService.create` then runs
`create_anyone_can_vote_stances` (one stance per human group member
unless `specified_voters_only`) and `announce_poll_opened(poll) if
poll.opened_at && poll.notify_on_open` — a `poll_announced`
notification (`NotificationService.create!`) to every latest stance's
participant except the author: in-app for all, email / push per each
member's volume (`NotificationDeliveryRouters::PollEvent`). On update,
`open_poll_if_ready` announces the same way when a `closing_at` first
opens a draft. `test/services/poll_service_test.rb` asserts the
notification with `notify_on_open: true` and its absence with `false`.
So the connector's common `create_poll` (title + options + closing_at)
notifies the whole group unless `notify_on_open: false` is sent — a
different switch from `notify_recipients`, which `PollService.invite`
reads to gate only the `recipient_*`-based announcement. Without
`closing_at` nothing opens: the poll is a draft (`opened_at` null,
`Poll.active` — the list default — omits it, `can :vote_in` requires
`active?`), answered 200; the connector reports `opened: false` with a
warning.

**Poll-setting defaults the API does NOT apply.** `config/poll_types.yml`
carries a `defaults:` block per type, but only
`PollTemplateService.build_templates_from` reads it — for poll
templates, i.e. the web form. `PollService.build` is `Poll.new` +
`assign_attributes_and_files`. The model's readers DO fall back to the
YAML for the ballot bounds (`poll.rb`: `score_min`, `score_max`,
`points_per_voter`, `choice_count_min`, `choice_count_max` — `min_score`,
`max_score`, `dots_per_person`, `minimum_stance_choices`,
`maximum_stance_choices` before 3.14 — read `self[field] ||
AppConfig.poll_types.dig(poll_type, 'defaults', field)`), so those need
no client-side default. Three do not:
`notify_on_closing_soon` is a plain enum with column default 0 =
`nobody` (no closing-soon reminder at all; the form pre-selects
`voters_uncast` — `undecided_voters` before 3.14; anonymous polls are
forced to it),
`meeting_duration` is a bare `custom_fields` reader (nil unless sent;
`calendar_invite.rb` interpolates it into the ICS duration), and
`can_respond_maybe` is hard-coded `fetch('can_respond_maybe', false)`.
The field descriptions say so.

**What the update routes drop silently** (`DiscussionService.update`,
`PollService.update`): `group_id` and `tags` are pulled out and
discarded — a discussion cannot be moved through the API. Through 3.13
`poll_type` was excluded too (`params.except(:poll_type, …)`); since
3.14.0 (162f52820) an authorized editor may change a poll's type,
anonymity and `hide_results` until voting opens
(`Poll#configuration_changes_are_allowed`). Neither tool offers those
fields.

**What `PATCH /b2/polls/{id}` does with `options`** (3.8.1
`app/models/poll.rb`): `Poll#options=` is an alias of
`poll_option_names=`, which reads the array as the COMPLETE option set —
`existing = poll_options.pluck(:name)`, `find_or_initialize_by(name:)`
for each given name (common keys re-labelled in the instance's locale,
"agree" → "Agree"), then `removed = existing - names` and
`mark_for_destruction` on every existing option not in the list.
`has_many :poll_options, dependent: :destroy, autosave: true` +
`accepts_nested_attributes_for :poll_options, allow_destroy: true`
saves the destruction, and `PollOption has_many :stance_choices,
dependent: :destroy` deletes the votes cast on those options. Nothing
validates against it on an open non-anonymous poll (only detached
anonymous ballots are `restrict_with_error`); Loomio answers 200, and
its model tests pin the semantics ("meeting derives required choice
bounds when dates are removed", "orders by priority when non-meeting
poll"). `update_poll` therefore GETs the poll (`compact=1`) first and
PATCHes `stored names ∪ new names`, so its `options` ADDS; a name that
differs from the stored spelling only in case would be initialised as
a second option, hence the tool asks for `poll_option_names` spelling.
The two calls are not atomic: an option another editor adds between
them is absent from the union and destroyed on the PATCH (200, no
signal — `versions_count` does not move on an option-only change,
`has_paper_trail only:` filters on columns, and `removed_poll_option_ids`
is a serializer method that is not in the attribute list). Loomio's Vue
client (`poll_model.js` `removeOrphanOptions`) submits the complete set
the same way; b2 has no add-option primitive.

**Historical (Loomio ≤ 3.1.2).** The base controller *deleted* the
incoming `:discussion` / `:poll` keys before re-wrapping, so a wrapped
body became `{discussion: {}}` — an empty record with no validation
error — and flat was the only working shape. That is why the connector
was flat-bodied through 0.0.11, and why 0.0.11 misdirected writes on
3.8.1.

## Pagination and response options

b2 list endpoints (`discussions`, `polls`, `memberships`, `threads`)
accept `limit` (default 50) and `offset` (default 0) through
`SnorlaxBase#page_collection`, which also accepts `per` / `from` as
aliases and does not cap `limit`. We expose `limit` / `offset` only.
`GET /b2/search` reads none and is capped at 20.

**Bounded pages (Loomio ≥ 3.11.1, bc1a6cc02, "Bound User API collection
pages").** `GET /b2/groups` (ordered by id) and
`GET /b2/threads/{id}/items` (ordered `sequence_id, id`) call
`page_collection_bounded` (snorlax_base.rb:217-222): `offset` negative →
0, `limit.to_i.clamp(1, limit_max)`, no `per` / `from` aliases. The B2
override (b2/base_controller.rb:13-16) sets `limit_max: 500` and the
default page to 50; the b3 indexes (3.13.0+) keep the base default
`limit_max: 50` — so `limit=0` returns one row there. `collection_count`
is taken BEFORE the page is cut, so `meta.total` is the whole collection
on every page; a bounded page side-loads only what its own rows
reference (the 3.13.1 capture of items 10–19 has no `discussions` root:
the opening post is on page 0). Live, 3.13.1: thread items default to
50 per page, `limit` is honoured up to 500, `offset` works and
`meta.total` stays the full count; the groups index likewise. On
**Loomio < 3.11.1** both routes read NO paging parameters and return
the whole set on every call.

The connector's rule (DESIGN.md): follow Loomio's pages up to
`meta.total` within a per-call page cap and say when the cap stopped
the walk; never emulate paging Loomio lacks. `loomioPager` /
`loomioGetAllPages` (src/loomio/client.ts) send `limit` (≤ 500) AND
`offset` (`offset=0` included) on every request, merge side-load roots
by id across pages, and on the FIRST reply detect a server that ignored
them (more rows than requested, or the whole `total` at a non-zero
offset) — Loomio < 3.11.1 — and stop there; the caller slices. Caps:
`list_groups` / `check_connection` 20 pages, `list_thread_items` 2
pages without `kinds`, a whole-thread read (`kinds`, the Markdown guard)
10 pages.

Collection reads that set `collection_count` carry an exact
pre-pagination **`meta.total`**: the groups index, discussions, polls,
memberships, threads and thread items (and the b3 groups / memberships
indexes). It is **omitted**, not null,
where no total is defined (`Api::B2::ResponseOptions#response_meta`):
every show, and search. Every collection tool surfaces it as `total`.

All b2 reads accept a space-separated, singular-name **`exclude_types`**
and **`compact=1`**, which is sugar for
`exclude_types += topic group parent membership reaction tag translation`
(`Api::B2::ResponseOptions::COMPACT_EXCLUDE_TYPES`). Excluding a type
removes the side-loaded root AND the association's `_id(s)` keys from the
primary records (`parent_id`, `current_user_membership_id`, `tag_ids`
vanish from a compact group) — AND, because active_model_serializers 0.8
applies `include_<name>?` to attributes as well as associations, any
ATTRIBUTE whose guard is `include_type?`. The one that matters:
`ApplicationSerializer#include_tags?` is `include_type?('tag')`, and
`TopicSerializer` (and `SearchResultSerializer`) declare `tags` as an
attribute, so `exclude_types=… tag …` or `compact=1` removes the `tags`
FIELD from every topic / thread / search row (live 3.8.1: the
unprofiled discussions list had `tags` on its topics; the same request
with `tag` excluded did not). Three consequences drive the profiles in
`src/loomio/client.ts` (`EXCLUDE_TYPES` / `readParams`):

- `topic` is IN the compact list, and the `topics[]` root is where a
  thread's counters live (next section) — so a discussions or polls read
  must never send `compact`. Lists send
  `exclude_types=group parent membership reaction translation` (the
  caller passed the group id) and shows
  `exclude_types=parent membership reaction translation` (keeping the
  group for its name and privacy). Neither excludes `tag`; the `tags`
  root the show then gains (GroupSerializer `has_many :tags`, the
  group's tag definitions) is not relayed, and a list — with `group`
  excluded — has no serializer left with a tags association.
- `membership` is in the list too, and on the groups index the
  `memberships[]` root is the API user's own rows — the only place the
  `admin` / `accepted_at` flags per group live — so the groups index and
  show send `exclude_types=tag translation` (no topic row is involved
  there, so `tag` is safe to drop).
- `GET /b2/threads` sends compact minus `tag`
  (`topic group parent membership reaction translation`) so its rows
  keep `tags`. Rosters, search and `GET /b2/threads/{id}/items` by a
  bare `topic_id` send `compact=1` (nothing they emit carries a `tags`
  field; search's rows lose theirs, and the tool does not pretend
  otherwise); the items route for a thread whose record is already in
  hand sends compact plus `discussion`, which stops
  `TopicItemSerializer#include_itemable?` from serialising the opening
  post — full body — a second time under `discussions`; with
  `include_reactions` it sends the explicit list minus `reaction` and
  still INCLUDING `discussion` (the opening post's reactions arrive only
  through `DiscussionSerializer has_many :reactions`), and still
  excluding `parent`, which would otherwise side-load every item's
  parent again under `parent_topic_items`.
- `users` is never droppable and arrives everywhere; the tools slim it
  client-side.

## Topic side-load (Loomio ≥ 3.1)

Threading state lives on a `Topic` record. `DiscussionSerializer` /
`PollSerializer` carry `topic_id`; `TopicSerializer` (root `topics` on
discussion / poll reads, `threads` on `GET /b2/threads`) carries
`items_count`, `replies_count` (= items_count − 1), `last_activity_at`,
`locked_at`, `pinned_at`, `tags`, `seen_by_count`,
`active_polls_count`, `topicable_type` / `topicable_id` (the Discussion
or Poll it fronts); `members_count`, `closed_polls_count` and
`anonymous_polls_count` on Loomio ≤ 3.10 only (3.11.0 removed them,
79280ee7a / e3f18abfd); `has_anonymous_polls` since 3.11.0
(e3f18abfd) and `has_tagged_replies` since 3.13.0 (5934ab182) — the
latter says `tags` is the union over every tagged contribution;
`group_id`, plus the API user's own reading state (`reader_*`), `ranges`
and `max_depth`. `joinTopics` in `src/loomio/shape.ts` folds the first
group onto the record (`TOPIC_JOIN_FIELDS`) and drops the rest. A
record whose topic Loomio withheld comes back without those fields —
never with zeros.

## Status filters

| Endpoint | Values | Loomio's fall-through when absent |
|---|---|---|
| `list_discussions` | `open` (`unlocked`) → `is_unlocked`; `closed` (`locked`) → `is_locked`; `all` → `kept` | **`kept` — every kept thread, locked ones included** (changed from `is_open` in 3.1.0). The connector therefore always sends `status`, default `open`. |
| `list_polls` | `active` (default) → `Poll.active` (kept, opened, not closed); `closed` → `Poll.closed` (closed_at set); `all` → `kept` | `active` (sent explicitly anyway) |

## Poll types and rules

`Poll` validates `poll_type` against the keys of `config/poll_types.yml`:
`proposal`, `poll`, `count`, `score`, `ranked_choice`, `meeting`,
`dot_vote`, `check`, `question`, `stv`. The model validates **none** of
the per-type rules the web client enforces, so the connector does
(`POLL_TYPE_RULES` in `src/tools/_common.ts`, transcribed from the
YAML):

- **There are no default options through the API.** A `proposal` posted
  without `options` is saved with zero options — an unusable poll. The
  agree / abstain / disagree / block defaults come from the web client's
  templates. `options` is therefore required for every type except
  `question` (free-text answers, `has_options: false`); `ranked_choice`
  and `stv` need at least 2. Names in a type's `common_poll_options`
  (proposal: agree, abstain, disagree, block, consent, objection, …;
  check: looks_good, not_sure, concerned; count: accept, decline) get
  Loomio's icon, meaning and prompt and are re-labelled in the
  instance's locale.
- `prevent_anonymous`: `count`, `question` and `meeting` cannot be
  anonymous.
- **Anonymous polls** (`anonymous: true`): `PollService.build` forces
  `hide_results: until_closed` (and on ≤ 3.9 `voting_system:
  anonymous_ballot`; 3.10 removed the field — ballots are separate
  records with no b2 stances);
  `PollService.invite` then raises a bare `CanCan::AccessDenied` for an
  anonymous poll that is not active — no future `closing_at` — AFTER
  `create` saved it (the one bare 403 a valid key can hit on a write;
  the classifier names it). The schema requires `closing_at` when
  `anonymous`, and refuses `hide_results` other than `until_closed`.
  Anonymity cannot be switched once voting has opened (Loomio 3.14.0,
  162f52820: an authorized editor may change anonymity, the voting
  method and result visibility BEFORE voting opens; before 3.14 never
  — and the connector's `update_poll` offers neither field); an
  anonymous poll's configuration is frozen once a ballot exists (422).
- `closing_at` must be in the future; without it the poll never opens
  for voting on its own. Loomio 3.14+ (427412336) keeps the minutes and
  checks opening and closing every minute (`config/recurring.yml`);
  before 3.14 the time was rounded DOWN to the hour and the poll closed
  on an hourly job.
- Loomio 3.10+: `stv_seats` must be fewer than the options (422
  otherwise, 35b632cc7; the schema refuses it first), and
  `choice_count_max` (`maximum_stance_choices` before 3.14) is the
  option count for `dot_vote`, `score`, `ranked_choice`, `stv` and
  `meeting` (3d9f313d0) — a ranked-choice voter ranks at least
  `choice_count_min` (`minimum_stance_choices`), up to every option.
- `hide_results` may be tightened on update but `until_closed` can never
  be relaxed ("cannot reveal results early").

## Poll result visibility

`app/models/poll.rb`:

```text
results_available?       = hide_results != 'until_closed' || closed_at.present?
results_visible?(voted:) = results_available? &&
                           (hide_results != 'until_vote' || closed_at.present? || voted)
```

`PollSerializer#results_visible?` is `poll.results_available?` ALONE, so
`results`, `scores_by_option` (`stance_counts` before 3.14),
`total_score` and `stv_results` are serialised
for every open `until_vote` poll; `StanceSerializer#include_results?`
likewise emits every voter's `option_scores` / `reason` once
`results_available?` holds. The browser client applies the `until_vote`
half; an API user that never votes would bypass it. `src/loomio/visibility.ts`
applies the full predicate with "voted" = the API user's own latest
stance is cast and not revoked (the `stances` root on a poll show holds
ONLY `my_stance` rows; in a thread's items it holds every voter's, so
the user is picked by the id the health probe learned), strips the four
poll fields and the other voters' stance fields when it says no, and
emits `results_visible` / `results_hidden_reason` (`until_closed` |
`until_vote`) either way. At 3.13.1 PollSerializer gates exactly those
four fields (`results`, `stance_counts`, `total_score`, `stv_results`;
poll_serializer.rb:112-118, 197-215) on `results_available?`, and at
3.15.0 the same four under their new names (`include_scores_by_option?`,
`include_results?`, `include_total_score?`, `include_stv_results?` — all
`results_available?`); quorum and participation fields (`quorum_*`,
`vote_count_*`, `participation_pct`) follow `participation_visible?`,
so `HIDDEN_RESULT_FIELDS` is unchanged — the connector strips by the
current names, after `modernizePollsIn` has renamed a `/b2` row.
**Markdown:** through Loomio 3.9,
`ThreadMarkdownService` applied `results_visible?(voted:)` itself
("_Hidden until the poll closes._" / "_Hidden until the viewer
votes._"). **Since 3.10.0 (df28cf845) it uses `poll.results_available?`
alone** (thread_markdown_service.rb:213-215, unchanged at 3.15.0; upstream test
thread_markdown_service_test.rb:222-250): an open `until_vote` poll's
votes and results table are exported to a reader who has not voted.
(a117c62fa added a `topic.polls.active.where(hide_results: :until_vote)`
refusal on the export within 3.10 and df28cf845 reverted it.) So
`get_thread_markdown` refuses such a thread before fetching the
document — see "Threads" — except on Loomio 3.8 / 3.9 (v3.8.0 – v3.9.0
thread_markdown_service.rb:144, 168-172: `voted = poll.stances.latest.
decided.exists?(participant_id: user.id)`), where the guard is skipped
when a health probe within the last minute reported that version (an
older probe is re-run first; unknown or 3.10+ keeps the guard). **Search** does: `Stance.pg_search_insert_statement`
indexes every cast, unredacted stance (reason + voter name) except those
of an OPEN `until_closed` poll (`AND NOT (polls.hide_results = 2 AND
polls.closed_at IS NULL)`; they are indexed once the poll closes via
`ReindexPollWorker`), so open `until_vote` stances are searchable and
Loomio's own web search shows them to any member. `search_content`
applies the same predicate from the response's `polls` root
(`SearchResultSerializer has_one :poll`, so every Stance row's poll is
there) and `my_stance`; in author-only mode it withholds the snippet
(`snippet_hidden_reason`) — the author stays, as in Loomio's thread view
— and in `query` mode it drops the hit altogether, because its presence
would confirm the query term occurs in the hidden reason (see "Search").
Anonymous polls: on Loomio ≥ 3.10 (917b2c2e4, `voting_system`
removed) their ballots are separate records the b2 API does not
serialize — there are no stances to show, `my_stance` included; on ≤ 3.9
they carried `participant_id: null` on every stance. Nothing can or
should de-anonymise them.

## Groups

`GroupSerializer` (3.8.1) emits a `subscription` attribute — `{plan,
state, active, max_members, max_threads, allow_subgroups, renews_at,
expires_at, members_count}` — whenever `include_subscription?` holds:
`scope[:current_user_id]` set (every b2 read sets it) AND the user is an
instance admin or holds an active membership in
`parent_or_self.id_and_subgroup_ids`. A serializer attribute, so no
`exclude_types` / `compact` drops it; live capture of a member group's
show confirms it, along with `new_host` (a migration hint from `info`)
and `discarded_by`. Non-member public groups come without it. `get_group`
drops all three (`GROUP_SHOW_DROP`); `enabled` (kept) is
`subscription_active?`.

`GET /b2/groups` (`GroupsController#index`) is `current_user.groups`:
`has_many :groups, through: :memberships` over the ACTIVE membership
scope (`revoked_at IS NULL`, kept groups). So the list is exactly the
groups the key's user holds an un-revoked membership in — **including
invitations not yet accepted** (`accepted_at: null`) — and nothing else:
a publicly visible group the user has not joined is NOT listed (although
readable by id), instance `is_admin` widens nothing, there is no
filter, `meta.total` is the count. Paged since 3.11.1 (see "Pagination
and response options"): on a page, a parent the user IS a member of sits
in `groups` on its own page and in `parent_groups` on every page holding
one of its subgroups (with its own membership row), so the connector
decides membership from the own row or `current_user_membership_id`,
never from which root a group came in. `group_privacy` gains
`parent_members` in 3.11.0 (ec3d359ac; such subgroups were reported as
`closed` before). 3.11.0 also removed `closed_polls_count`,
`delegates_count`, `discussion_templates_count` and
`org_discussions_count` from GroupSerializer (79280ee7a / e3f18abfd),
and `subgroups_count` is counted on every read since. `authenticate_api_key!`
is the only guard: a 403 here means the key. Side-loads
(`GroupSerializer`): `parent_groups` (each subgroup's parent, serialised
WITHOUT a visibility check on it), `memberships` (the user's OWN rows via
`current_user_membership` — `admin`, `delegate`, `title`, `accepted_at`),
`users` (the user and its inviters), `tags`. The connector's `list_groups`
appends the parents flagged `member: false`; `check_connection` reads the
user's identity off the membership rows' `user_id`.

`GET /b2/groups/{id|key|handle}` → `load_and_authorize(:group)`:
`ModelLocator` tries the numeric id, then the short key, then the handle;
`can?(:show, group)` (`app/models/ability/group.rb`) admits a kept group
that is visible to the public, OR the user is a member of, OR is shown
to parent-group members and the user is one. Refusal is
`403 {"error":"Not authorized to show Group."}` — the group exists and
is hidden; an unknown identifier is 404. The show side-loads the same
roots as the index (memberships only when the user has a row).

## Threads (`Api::B2::ThreadsController`)

```text
GET /b2/threads                        TopicQuery.visible_to(user), order last_activity_at desc,
                                       offset(params[:offset]) limit(params[:limit] || 50),
                                       collection_count → meta.total. No group / status / since filter;
                                       last_activity_at is nullable and Postgres DESC puts NULLs FIRST,
                                       so a page can open with undated rows. list_threads' `since` is a
                                       client-side cutoff over the page (undated rows dropped + counted,
                                       `exhausted` when the last dated row predates the cutoff).
GET /b2/threads/{topic_id}             one TopicSerializer row (root `threads`)
GET /b2/threads/{topic_id}/items       thread.items.order(:sequence_id, :id); ≥ 3.11.1 page_collection_bounded
                                       (limit 50/500, offset); < 3.11.1 EVERY item, no paging; meta.total full
GET /b2/threads/{topic_id}/markdown    {markdown: ThreadMarkdownService.render(topic:, user:)}
```

- `{topic_id}` is the THREAD id (`discussion.topic_id` / `poll.topic_id`,
  `id` on a `threads[]` row), not the discussion's or poll's own id.
- The thread is resolved with `TopicQuery.visible_to(user).find(id)`, so
  an unknown id and a thread the user may not see both answer **404**
  (Loomio's own test "does not expose an inaccessible thread"). Never
  403 for visibility; the connector's 404 message says both readings.
- `TopicQuery.visible_to` = every PUBLIC topic on the instance ∪ topics
  of the user's member groups ∪ subgroups visible to parent members ∪
  threads the user was invited to as a guest. That is why `list_threads`
  is "everything I can see" and why `total` is instance-wide.
- Items (`TopicItemSerializer`): `id`, `sequence_id` (the opening item is
  0), `position`, `position_key`, `depth`, `child_count`, `kind`,
  `topic_id`, `actor_id` (null → anonymous), `created_at`, `parent_id`,
  `itemable_type` / `itemable_id`, `itemable {type, id}`, `pinned`,
  `pinned_title`. Each item's record is side-loaded into the root for its
  type (`discussions`, `polls`, `comments`, `stances`, `outcomes`) and its
  actor into `users`; polls bring `poll_options`, their current outcome and
  the API user's `my_stance` (into the same `stances` root). `compact=1`
  drops `topics`, `groups`, `parent_topic_items`, `memberships`,
  `reactions`, `tags` and `translations`; adding `discussion` to
  `exclude_types` (b2 merges the caller's list with the compact list)
  drops the `new_discussion` item's itemable — `TopicItemSerializer#
  include_itemable?` is `!(kind == "new_discussion" &&
  exclude_type?('discussion'))` — which the connector does whenever it
  already holds the discussion record. `poll_option` is in no exclusion
  list, so `poll_options` always arrives; a stance's `option_scores` is
  keyed by poll_option id (`Stance#build_option_scores`), which is why
  `list_thread_items` emits each poll's `poll_options[]`. `meta.total`
  counts every row and can exceed the topic's `items_count` (which
  counts non-null sequence ids).
- `kind` is the TopicItem subclass name underscored
  (`app/models/topic_items/*.rb`) or set by the creating service. Written
  by 3.8.1: `new_discussion`, `new_comment`, `poll_created`,
  `stance_created`, `stance_updated` (StanceService, no subclass),
  `outcome_created`, `poll_closed_by_user`, `poll_edited`,
  `poll_reopened`, `discussion_edited`, `discussion_title_edited`,
  `discussion_description_edited`, `discussion_closed`,
  `discussion_reopened`, `discussion_moved`. Rows migrated from the old
  Event model may carry other strings; the connector's `kinds` filter
  passes them under `other`.
- Markdown (`ThreadMarkdownService`), Loomio ≥ 3.10 layout: YAML front
  matter (`key`, `url`, group, created, last_activity, `tags` — the union
  over every tagged contribution — and on 3.13+ `root_tags`, the opening
  post's own), `# <Type>: <title> · <author> · <UTC time>`, the opening
  body, then the activity as a reply tree of nested blockquotes: each
  poll a `##` section (status, options, a results table or a
  hidden-until line) with its votes and their replies beneath; each item
  headed `**Author** · <UTC time> · #<seq>` (`seq` = the item's
  `sequence_id`); reactions inline; `Tags:` lines on tagged
  contributions. Removed items stay as `_Removed_` placeholders that
  keep their replies; superseded, removed and undecided votes are
  listed; an open `until_closed` poll shows `voted` without the choice,
  and comments under its votes are omitted. Labels are in the API
  user's locale; the document is unbounded (the connector caps it at
  `max_chars`, default 60000, from the END). Through 3.9 the layout was
  flat `## Comment · <author> <ts>` / `## Vote:` / `## Outcome` sections
  without the `·` before the date.
- **Vote visibility (3.10+).** `markdown` calls
  `authorize!(:export, thread)` (Topic `:export` = `can?(:show)`,
  ability/topic.rb:9-11) and renders every poll by
  `results_available?` alone (see "Poll result visibility"). The
  connector's guard (`get_thread_markdown`, src/tools/threads.ts) reads
  the thread first — `GET /b2/threads/{id}?compact=1` by `topic_id`, or
  the discussion / poll show with the `thread_guard` profile — and
  decides from what the export actually prints — the thread's ITEMS
  (`activity_items`, thread_markdown_service.rb:81-92, keeps every
  poll whose `created_topic_item` is in `topic.items`; that association
  is not scoped to the topic, has_topic_items.rb:7-17): a poll the read
  side-loaded (a Poll topic's fronting poll, the poll a `poll_id`
  named) that hides its results from the user refuses at once; a thread
  whose `items_count` is ≤ 1 (the opening item only) is served; every
  other thread's items are scanned (≤ 10 pages of 500, stopping at the
  first page that shows a hidden poll) and it refuses on any open
  until_vote poll the user has not voted in, failing closed when
  capped. **`active_polls_count` does not say which polls the export
  prints:** it counts polls by `polls.topic_id`, and b2 `PATCH
  /b2/polls/{id}` permits `topic_id` (permitted_params.rb:39) —
  `Poll#with_topic_lock` keeps that destination (poll.rb:338-357) and
  `update_poll_counts` moves the count (poll.rb:272, 312-331) while
  PollService.update moves no item (poll_service.rb:75-140), so the old
  thread reads 0 and its export still prints the poll and every vote
  (Loomio's own client includes `topic_id` in its poll saves, so a
  stale tab after a move does the same). **A Poll topic can hold more
  than one poll:** `Ability::Poll :create` refuses a second
  (ability/poll.rb:40-49), but v1 `topics#move_comments` (routes.rb:341,
  topics_controller.rb:124-128 → `TopicItemService.move_comments`,
  topic_item_service.rb:10-24 → `MoveCommentsWorker`) moves any
  selected items — `poll_created` included — into any topic the actor
  administers (ability/topic.rb:13-15) without checking its type: the
  worker repoints the polls (`all_polls.update_all(topic_id:)`),
  recounts `active_polls_count` on both topics
  (move_comments_worker.rb:22-25) and moves the items (:38), raising the
  target's `items_count`. `TopicSerializer has_one :poll` is the
  topicable only (topic_serializer.rb:37, 48-54), so the thread show
  never side-loads the moved-in poll, while the export renders its
  votes — the scan finds it. The b2 polls index lists standalone polls
  only (`records_visible_in_group`), so a thread's polls can only be
  found through its items. Every stance item arrives with its poll in
  the page's `polls` root (`StanceSerializer has_one :poll, root:
  :polls`, stance_serializer.rb:26; the guard's exclude profile keeps
  `poll`, and `exclude_types` is honoured per serializer,
  application_serializer.rb:65-69), so on stock 3.13.1 the guard always
  sees the poll of every vote it walks; since 0.0.17 a vote whose poll
  is on no page refuses ("could not verify") instead of passing — the
  shape a serializer change upstream would produce.

## Search (`Api::B2::SearchController` < `Api::V1::SearchController`)

The b2 controller adds API-key auth and widens the group scope from the
user's member groups to `GroupQuery.visible_to(user, show_public: true)`
— member groups AND publicly visible groups — after which the correlated
`TopicQuery.visible_to` removes every private topic the user may not
read (test "searches public content without group membership and
excludes private content"). Instance `is_admin` widens nothing.
Visibility is a filter: a private group's id yields `200 []`, never 403.

Parameters: `query` (PgSearch multisearch: prefix matching, `!term`
negation, no phrase quoting; exact matches first, then — for queries
with no `! " ( )` and ≤ 8 terms — trigram "did you mean" alternatives
from the instance's `pg_search_words` table, so typo tolerance is only
as good as that table's last rebuild), `author_id` (alone: the author's
20 newest visible items, no full-text, `order(authored_at: :desc)`;
`highlight` is then a plain html-escaped 240-character excerpt),
`group_id`, `org_id` (a group and its subgroups; not exposed), `type` or
`types` (comma-separated `SEARCHABLE_TYPES`: Discussion, Comment, Poll,
Stance, Outcome; unknown names dropped), `tag` (3.13.0+, 5934ab182:
`pg_search_documents.tags @> [tag]` — only contributions explicitly
tagged with that name, a vote never; ≤ 3.12: every document in a topic
of the user's groups whose tags contain it — same parameter, a
different answer), `order`
(`authored_at_desc` / `authored_at_asc` reorder exact AND fuzzy matches
by date; anything else = relevance). **Hard limits**:
`SearchQuery::RESULT_LIMIT = 20`, no offset, no `meta.total` (test
"omits an undefined total"). The controller overrides `exclude_types`
with its own fixed list, so a caller's `exclude_types` is a no-op; but
`compact=1` still applies through `ResponseOptions` and is sent.

Response: `search_results[]` (`SearchResultSerializer`): `id` is the
pg_search ROW id (unstable across reindex — the connector returns
`searchable_id` as `id`), `searchable_type` / `searchable_id`,
`discussion_key` / `discussion_title`, `poll_key` / `poll_title` /
`poll_id`, `group_id` / `group_key` / `group_handle` / `group_name`
(the controller fills it from `group.full_name` — "Parent - Subgroup"
for a subgroup, so the connector calls it `group.full_name`; join on
`group_id`), `author_id` / `author_name`, `authored_at`, `sequence_id`
(3.13.1 search_controller.rb:93-110: 0 on a Discussion hit; the item's
own sequence on a comment or outcome — in a standalone poll's thread
too, where the hit has a `poll_key` and no `discussion_key` — and on a
poll or vote inside a discussion; null on a standalone poll's own hit
and on a vote in a standalone poll's thread: the first lookup,
`TopicItem.tags_visible`, is built on `taggable`, whose kinds exclude
`stance_created` (has_item_tags.rb:4-24), and the stance lookup runs only
`elsif discussion`, nil there because stance.rb:34 indexes such a vote
with `discussion_id` NULL), `tags` (declared, but gated
on `include_type?('tag')` and therefore ABSENT under `compact=1`, which
is sent), `highlight` (HTML with `<b>…</b>` around matches: `ts_headline`
with `StartSel = "<b>", StopSel = "</b>"`). Side-loads: `users`
(authors), `polls` + `poll_options` for poll-related hits (every Stance /
Outcome row's poll included: `has_one :poll` is `Poll.find_by(id:
poll_id)`), and `my_stance` under `stances` when the API user voted.
The connector reads the polls root only to gate Stance hits (see
"Poll result visibility") and never relays it — `get_poll` is the place
for gated results. Note that gating the SNIPPET is not enough when a
`query` is present: `SearchController#index` filters by topic
visibility only, `Stance.pg_search_insert_statement` indexes
`stances.reason` + the voter's name for every cast stance except those
of an open `until_closed` poll, and `config/initializers/pg_search.rb`
sets `prefix: true, negation: true` — so a hit's presence confirms that
the term occurs in the withheld reason, prefix by prefix. Loomio's own
web search shows the member the full reason, so the connector widens
nothing, but it drops such hits from `query` searches (kept in
author-only mode, where there is no term to probe) and, since 0.0.17,
leaves no count of them: 0.0.16's `scope.hidden_stance_hits_dropped`,
and its `capped` computed before the drop, each answered the same yes /
no per prefix (with `types: ['Stance']`, `author_id` and `!term`
negation, a hidden reason's first word fell out in 74 calls).

## Participation report (`GET /b2/reports`, Loomio ≥ 3.7.0)

`Api::B2::ReportsController#index` is one line:
`ParticipationReportService.fetch(actor: current_user, params:,
instance_admin_access: false)` — the service behind the participation
page every member sees. What it reads, and what happens when it is
wrong:

| Param | Values | Wrong value |
|---|---|---|
| `section` | `base` (per-interval totals + tag counts), `users` (per-member table), `countries` | falls back to `base` |
| `group_scope` | `custom` (default; reads `group_ids`), `my` (member groups + subgroups it can see), `all` (needs instance admin access, which b2 switches OFF → read as `my`) | read as `custom` |
| `group_ids` | a COMMA-SEPARATED STRING (`"7,12"`; `.split(',')` — an array is silently ignored), INTERSECTED with `actor.group_ids` (un-revoked memberships, pending included). Non-member ids are dropped WITHOUT error; when nothing is left the report runs on group −1 and `users` is empty. The response's `group_ids` echoes what survived — the built-in fence, and the only way to know a group was dropped (test "does not report a group the API user cannot access"). `is_admin` changes nothing. | — |
| `start_month`, `end_month` | `YYYY-MM`; window = [start-01, end-01 + 1 month) — the end month is included whole. Defaults: 12 months ago / the current month. | `Date.parse(value + "-01")` raises → **HTTP 500** |
| `interval` | `day` / `week` / `month` (default) / `year` — shapes ONLY the `base` section's series; `users_data` never consults it, so there is **no per-user per-month breakdown** | **500** |
| `member_type` | absent, or `delegate` (only users with an active delegate membership) | **500** |

`section=users` returns a plain hash (no `meta`; `compact` /
`exclude_types` have no effect): `first_year`, `all_groups[{id,name}]`,
`group_ids` (effective), `group_scope`, `current_user_is_admin: false`,
`users[]` rows — `id`, `name`, `country`, `delegate`, `threads`,
`comments`, `polls`, `votes`, `votes_cast`, `votes_issued`,
`votes_missed`, `all_votes_cast`, `outcomes`, `reactions` — and the same
numbers as `*_per_user` maps keyed by user-id STRINGS. Semantics
(ReportService, scoped to topics of the effective groups and `created_at`
inside the window): `threads` / `comments` / `polls` / `outcomes`
authored; `reactions` given; `votes` = `votes_cast` = latest stances with
`cast_at` set on polls with `anonymous = false`; `votes_issued` = latest
stances with a participant on those polls (Loomio creates one stance per
invited voter when a poll opens, so this is "ballots handed to the
user"); `votes_missed` = issued − cast; `all_votes_cast` = issued > 0 and
every one cast. So **anonymous polls contribute nothing to the vote
columns**, and a vote is attributed to the month the COUNTED stance
ROW was created — the ballot issued when the poll opened or the voter
was added later (`PollService.create_stances`, also from
`group_members_added`), or, for a vote Loomio replaced on change, the
change: `StanceService.update` builds a new row with `cast_at = now`
and flips the old one to `latest: false` when the position changed
after a reply or more than 15 minutes later (`creates_replacement`),
and `uncast` does the same — so the original month loses the vote and
the month of the change gains it. Not necessarily the month the vote
was first cast. The row
set is `Membership.where(group_id: ids).pluck(:user_id)` — no `.active`
— so everyone who EVER held a membership in the groups gets a row,
revoked and deactivated accounts included; content authored by
non-member guests is not counted. Authorization is
`authenticate_api_key!` only: a 403 here is the key.

The connector validates months with `/^\d{4}-(0[1-9]|1[0-2])$/` before
sending, never sends `interval`, and sends `start_month=2000-01` when a
caller asks for all history (Loomio's own default would silently narrow
"ever" to twelve months; the users section builds no per-interval
series, so a wide window costs nothing extra).

## Memberships

Loomio 3.8.1, `Api::B2::MembershipsController`, `MembershipQuery`,
`MembershipSerializer`, and `test/controllers/api/b2/memberships_controller_test.rb`.

**Reading (`GET /b2/memberships?group_id=`).**

- `accessible_records` is `MembershipQuery.visible_to(user:
  current_user).where(group_id:)`: **any member** of the group sees its
  roster — user id, name, username, `admin` / `delegate`, `title`,
  `accepted_at` (null = invited, not yet accepted), inviter — and so do
  admins of the parent group for subgroups visible to parent members.
  No admin role is needed (test: "group member can list names and roles
  without other members' email addresses").
- `user_email` is serialized only when the group is in the caller's
  `adminable_group_ids` (the controller passes them as
  `membership_email_group_ids`) or the caller invited that member
  (`MembershipSerializer#include_user_email?`). A plain member gets the
  roster **without** emails — silently, no error (test: "group admin can
  list member email addresses"). The connector relays the field only on
  a writable deployment and never on the API user's own row (0.0.17):
  one coordinator promoting the bot, or one old invitation sent as the
  bot, would otherwise publish addresses through a read-only connector.
- A **non-member is not refused**: the query scopes to the caller's own
  groups, finds nothing, and the controller answers `200` with
  `memberships: []` (tests: "non-member cannot list a private group's
  memberships" and "instance admin not in group cannot list memberships
  or email addresses" both assert `:success` + empty). Instance
  `is_admin` does not widen this. That is why the connector adds
  `scope.note` to an empty roster.
- Unknown **or missing** `group_id` → 404 (`Group.find`, which raises
  `RecordNotFound` for a nil id as well; Loomio's own test "missing group
  id" asserts 404). There is no 400 path: the route is flat, nothing
  `require`s `group_id`.
- No `ORDER BY` (still so at 3.13.1 — this route did not get
  `page_collection_bounded`), so paging with `offset` is not guaranteed
  stable across calls: pages can repeat or skip rows.
- `weight` (3.10.0+, 14c07ef6c): the member's vote weight as a decimal
  string, on the API user's own rows and on rows of groups it
  administers.
- `compact=1` drops the group, parent, reaction, tag and translation
  side-loads; `users` still arrives (verified on a live capture: roots
  `memberships`, `users`, `meta`). `user_email` is a serializer scope
  decision, not a side-load, and is unaffected.
- The `users[]` root never carries a MEMBER's email (Loomio's test
  "group admin can list member email addresses" asserts
  `refute serialized_user.key?("email")`; the entitlement lives on
  `memberships[].user_email`). It does carry the API user's OWN email:
  `AuthorSerializer#include_email?` is `scope[:current_user_id] ==
  object.id || …`, and every b2 index sets `current_user_id`
  (`SnorlaxBase#default_scope`; the memberships controller merges its
  own keys into that scope without removing it) — confirmed on the live
  groups-index capture, where only the own row has `email`. The
  connector drops `users[].email` on this endpoint for that reason.

**Writing (`POST /b2/memberships`).**

- `authorize_manage_group!`: the caller must be in the group's
  `adminable_group_ids`, else `raise CanCan::AccessDenied, "User is not
  an admin"` → `403 {"error":"User is not an admin"}`. Parent-group
  admin and instance admin do **not** count (tests: "instance admin not
  in group cannot add members" / "… remove members").
- Always additive for `emails` not already present
  (`GroupService.invite` → `invite_users`). Invitees get ballots in the
  group's polls ASYNCHRONOUSLY: `invite_users` enqueues
  `PollGroupMembersAddedWorker`, and `PollService.group_members_added`
  covers every kept, unclosed poll of the group that is not
  specified-voters-only — scheduled and draft polls too. (Through 3.9
  the controller ALSO ran `PollService.group_members_added`
  synchronously; 3.10 dropped that call, the worker remained — the
  0.0.14 note that invitees are "no longer auto-enrolled" was wrong.) A
  re-invite of a previously revoked member restores the row
  (`admin: false`, pending), their thread access and their open-poll
  votes in that group (`MembershipService.restore_topic_access`). A
  group whose subscription is inactive answers HTTP 500, not a readable
  403.
- `remove_absent` is read as **`params[:remove_absent].to_i == 1`**
  (since Loomio 2.24.0; the OpenAPI document says "Pass `1`"). A JSON
  `true` has no `#to_i` in Ruby → `NoMethodError` → HTTP 500, **after**
  the invitations were sent. The connector sends the integer `1` or
  omits the key.
- When set, every current member (`User.active` with a membership in
  `group.memberships` — the *active* scope, which still contains
  pending invitees) whose email is not in the list is revoked via
  `MembershipService.revoke`, which cascades to the same user's
  memberships in subgroups. The caller's own membership is revoked if
  its email is absent. Empty `emails` → empty group. No server-side
  dry-run. The comparison is `current_emails - params_emails` on the
  STORED addresses, case-sensitively and without normalising the list:
  a member stored as `alice@example.org` and listed as
  `Alice@example.org` is revoked (the invite half resolves the same
  account and changes nothing).
- Response: `{added_emails: [...], removed_emails: [...]}`.

## b3 admin (opt-in)

`Api::B3::UsersController` (and, since 3.13.0, the groups and
memberships controllers; the module is `Api::Server0` since 3.14.0,
mounted under `/server0` and the legacy `/b3`) — bearer token
`secure_compare`d against `ENV['SERVER_API_KEY']` (3.14+; `B3_API_KEY`
before, and still read while `SERVER_API_KEY` is unset; must be >16
chars — since 3.14 a shorter configured key stops Loomio from starting)
by `authenticate_api_key!`, which lives in the base controller since
3.13.0 (ee6befeb7; a `prepend_before_action`, same rule as
UsersController's own before); a wrong or missing secret, *or a server
with neither `SERVER_API_KEY` nor `B3_API_KEY` set*, answers the
generic 403 body. No per-user authorization is applied — the secret
authenticates the server.
The connector's 403 classifier therefore names `LOOMIO_B3_API_KEY` on
`/server0/` and `/b3/` paths — never the per-user key,
`/profile/api_access` or the `/health` verdict, which probes the
per-user key.

- `POST /b3/users/{id}/deactivate`: finds the user in `User.active`
  (else 404), enqueues `DeactivateUserWorker` and answers
  `{ success: true, user: {…} }` **at once**; the echoed user can still
  show `active: true` / `deactivated_at: null`. The worker
  (`perform_later(user.id, user.id)`: the user is recorded as its OWN
  deactivator and revoker, deactivate_user_worker.rb:9,11) stamps
  `deactivated_at`, revokes active memberships (with that timestamp),
  revokes mobile devices and drops pending membership requests; since
  3.11.0 (6ba2253c4) votes already cast in open polls are preserved and
  only undecided ballots are revoked.
- `POST /b3/users/{id}/reactivate`: finds the user in `User.deactivated`
  (else 404), runs `UserService.reactivate` synchronously — clears
  `deactivated_at` and **restores the memberships whose `revoked_at`
  equals the deactivation timestamp** — and, since 3.10.0 (12c02dcd3),
  the open-poll ballots revoked at that timestamp, then enqueues
  `PollGroupMembersAddedWorker` per restored group — and answers the
  same shape with `active: true`.
- `GET /b3/users/{id}` and `GET /b3/users/identity/{identity_type}/{uid}`
  (`Identity.with_user.find_by!(identity_type:, uid:)`) answer
  `{ user }`; `GET /b3/users[?is_admin=true|false]` answers `{ users }`
  — every account on the instance, active or not, ordered by id,
  **unpaginated** (tests "index returns users with identities", "index
  filters users by admin status", "show returns a user", "show by
  identity returns a user").
- `user` fields (`user_json`): `id, name, username, email, is_admin,
  active, deactivated_at, identities[{id, identity_type, uid, email,
  name}]`. No `api_key`. Every row carries the email, which is why the
  two reads are gated like the writes and documented single-tenant only.
- Identity route caveat: Rails' default segment pattern excludes `.`, so
  a `uid` containing a dot (most email addresses) is split into uid +
  format and answers 404 — in 3.8.1 and still in 3.15.0 (no
  `constraints:` on the identity routes, routes.rb@5cde393b9:118-123).
  Address such users by numeric id.

**Provisioning (Loomio ≥ 3.13.0, ee6befeb7).** Routes
(routes.rb@v3.13.1:113-115): `resources :groups, only: [:index]`,
`resources :memberships, only: [:index, :create, :update, :destroy]`,
and `users` gains `:create`. Controllers b3/groups_controller.rb:1-11
and b3/memberships_controller.rb:1-57 over
`ServerMembershipService`; behaviour pinned by
test/integration/b3_provisioning_test.rb and documented in
docs/help/en/user_manual/integrations/api/server-api.md. **No actor**:
the service passes `actor: nil` everywhere (no inviter, no revoker, no
notification actor; the PATCH's PaperTrail `whodunnit` is nil).

- `GET /b3/groups?limit&offset` → `Group.kept.order(:id)`: every
  non-deleted group — secret, subgroups, expired subscriptions — as
  `{id, key, name, handle, parent_id, group_privacy}`, `meta.total`.
  `page_collection_bounded` with the base `limit_max: 50` (the b3 base
  controller does not raise it), so `limit` is clamped to 1..50.
- `GET /b3/memberships?group_id&limit&offset` → the kept group's ACTIVE
  memberships (pending included, revoked excluded), direct members
  only, ordered by id: `{id, group_id, user_id, user_email, user_name,
  admin, delegate, accepted_at, pending}` (`membership_json`, no tokens
  or votes). Unknown / deleted group → 404.
- `POST /b3/memberships` `{group_id, emails, remove_absent?}` →
  `ServerMembershipService.sync`, one transaction: validates the list
  (array of strings ≤ 200 chars matching `EmailValidator::EMAIL_REGEXP`,
  else 400 — `raw_post` is parsed as JSON when the Content-Type says so,
  so `[null]` stays a 400), `Subscription::NotActive` unless
  `group.enabled?` (403 `{error:403}`), `strip.downcase` + `uniq`,
  `User.find_or_create_by!(email:)` (new accounts unverified; a NEW
  address matching the instance's `SPAM_REGEX` fails the User model's
  `no_spam_for :email` validation → `RecordInvalid` → 422
  `{errors:{email:["no spam"]}}`, whole call rolled back), 422
  `{errors:{email:["belongs to a deactivated account"]}}` if any is
  deactivated, `added = emails - current_emails` (stored addresses,
  case-sensitive), `UserInviter.check_members_limit!` (403),
  `GroupService.invite_users(actor: nil)` (pending rows + invitation
  emails; verified members of another enabled group of the organisation
  accepted at once; revoked rows restored). Skips the per-actor
  `ThrottleService` limit. The spam filter applies differently: b2's
  `UserInviter.safe_emails` (user_inviter.rb:181-188) silently drops a
  matching address, b3 fails the whole call with the 422 above (an
  existing account is found, not validated); the mailer's delivery-time
  spam / suppression filtering (notification_mailer.rb:154) still
  applies. `remove_absent: true`
  revokes everyone absent — admins too, across subgroups, no admin
  check (upstream "explicit sync revokes absent members" ends with
  `assert_empty @group.memberships`); the connector never sends it.
  Returns `{added_emails, removed_emails}`.
- `PATCH /b3/memberships/{id}` `{membership: {admin?, delegate?}}` →
  `params.require(:membership).permit(:admin, :delegate)` (any other key,
  a non-boolean or an empty hash → 400); `Membership.active.find` (a
  revoked row → 404); `NotActive` → 403; a role turned ON notifies once
  (`new_coordinator` / `new_delegate`); nothing stops demoting the last
  admin. Returns `{membership}`.
- `DELETE /b3/memberships/{id}` → `MembershipService.revoke_by_id(
  group.id_and_subgroup_ids, user_id, nil)` with `preserve_cast_votes:
  false`: the group AND its subgroups, thread access (guest flags too)
  and open-poll stances — cast votes included — revoked; no
  notification. `Membership.find` (revoked rows included), so a repeat
  succeeds (b3_provisioning_test.rb:156-157). Undo: a re-invite restores
  the target group's row, thread access and open-poll votes only;
  `invite_users` resets `admin`, `accepted_at`, `inviter_id` and the
  revocation stamps (group_service.rb:72-80), so `delegate` survives and
  the row comes back pending with a fresh invitation unless the person
  is a verified member of the organisation.
- `POST /b3/users` (not wrapped): `is_admin` permitted; with a name and
  `DEFAULT_ONBOARDING_GROUP_ID` set it joins that group.

## Canonical URLs

From `config/routes.rb` (`d/:key(/:slug)(/:sequence_id)`,
`p/:key(/:slug)(/:sequence_id)`, `g/:key(/:slug)`, `get ":id" =>
'groups#show'` for handles), `app/helpers/pretty_url_helper.rb`
(`comment_url` → `?comment_id=`, `no_slug_topic_url_options` →
`?sequence_id=`) and `vue/src/routes.js`:

| Record | URL |
|---|---|
| discussion | `/d/{key}[/{slug}]` — the slug is `title.parameterize` and cosmetic; any value or none resolves |
| poll | `/p/{key}[/{slug}]` |
| comment / item in a thread | `/d/{key}?comment_id={id}` or `/d/{key}?sequence_id={n}` (`/p/…` on a standalone poll's thread) |
| group | `/{handle}` when the group has a handle, else `/g/{key}[/{slug}]` |

`src/loomio/shape.ts` builds them on `siteBaseUrl()` (the API base minus
`/api`) with a `String#parameterize`-alike slug; a title with no ASCII
form yields no slug.

## Error shapes

All Loomio API errors are JSON (`render json:` in `Api::V1::SnorlaxBase`).
`src/loomio/client.ts` reads the body as text once and dispatches:

| Status | Body | Source | Connector |
|---|---|---|---|
| 400 | `{"error":400}` | `ActionController::UnpermittedParameters` / `ParameterMissing` — a key `PermittedParams` does not list (`discussion_id` on a poll, a nested `comment` hash, `compact` on a write) | `LoomioApiError` |
| 403 | `{"error":"You are not authorized to access this page."}` | CanCan's default message for a bare `raise CanCan::AccessDenied` (Loomio's `server.en.yml` defines no `unauthorized.default`). Raised by `authenticate_api_key!` (no active user owns the key) on every b2 path; by `records_visible_in_group` — called **only** from `DiscussionsController#index` and `PollsController#index` (the GET index, not `#create` on the same paths) — when the group is not visible to the caller; by `PollService.invite` on `POST /b2/polls` for an anonymous poll that is not active (no future `closing_at`), **after** the poll was saved; by `TagService.authorize_create_tag_names!` on a discussion / poll create carrying a tag name the user may not create (Loomio ≤ 3.12 only; 3.13 drops such tags silently); and by `authenticate_api_key!` (`Api::B3::BaseController` since 3.13.0, `Api::B3::UsersController` before) on every b3 path when the bearer does not `secure_compare` to the server's `ENV['SERVER_API_KEY']` (`B3_API_KEY` before 3.14, still read while the new name is unset) or that variable is unset / ≤ 16 chars. **Never** for visibility on `/b2/groups` (index), `/b2/threads…`, `/b2/search` or `/b2/reports` — those filter or 404 instead — so there the body means the key and nothing else. `MembershipsController#index` never raises it (a non-member gets `200 []`), `show` actions use `load_and_authorize` (the message-bearing body below). | `LoomioAuthError` kind `unauthenticated`; the message hedges towards visibility only on the two gated lists **and only on GET**, names the poll exception on `POST /b2/polls`, says "key, nothing else" on the filter-only paths, is definitive ("key rejected") when a **fresh** (< 60 s) health verdict says so, and on `/server0/` and `/b3/` paths names the b3 secret and ignores the health verdict |
| 403 | `{"error":"Not authorized to <action> <Model>."}` | CanCan `authorize!` with a message (`unauthorized.manage.all`) — per-record permission. `Not authorized to show Group.` on `GET /b2/groups/:id` = the group exists and is hidden from the user | kind `not_authorized`, message verbatim; the group-show case is explained as *hidden group, remedy is membership* |
| 403 | `{"error":"User is not an admin"}` | `memberships#create` `authorize_manage_group!` | kind `not_admin` |
| 403 | `{"error":403}` | `respond_with_standard_error` for `Subscription::MaxMembersExceeded`; on the b3 membership routes (3.13.0+) also `Subscription::NotActive` (b3/base_controller.rb:6: the target group's subscription is inactive or expired) | kind `plan_limit`; the message names the inactive-subscription cause, and on `/b3/memberships` says the b3 secret was accepted |
| 403 | `{"error":"…thread limit…","action":"upgrade"}` | `respond_with_thread_limit_reached` (`Subscription::MaxThreadsExceeded`) | kind `plan_limit` |
| 403 | non-JSON, or JSON whose `type` URL names cloudflare (e.g. title "Error 1010: Access denied") | **not Loomio** — a CDN/WAF in front | kind `waf` |
| 400 | `{"error":400}` on `/b3/memberships` (3.13.0+) | `ServerMembershipService::InvalidParameters` (an address failing the email check or over 200 chars, a non-boolean role, no role given), `ParameterMissing`, `UnpermittedParameters` — nothing changed | `LoomioApiError`, explained per tool |
| 404 | `{"error":404}` | `ActiveRecord::RecordNotFound` — an unknown id, **or** on `/b2/threads/{id}…` a thread the user may not see (`TopicQuery.visible_to(user).find`); on `POST /b2/comments` since 3.11.0 (ac5c1e044) also `ParentDeleted` — the target discussion / comment / poll / stance / outcome is missing or soft-deleted, raised before authorization; on `/b3/memberships…` an unknown or deleted group, an unknown (or, for PATCH, revoked) membership; also a plain routing miss for a removed route — or, on `/b3/groups` / `/b3/memberships`, a Loomio older than 3.13 | `LoomioApiError`; the thread tools say both readings, `get_group` says "wrong identifier, not restricted", `create_comment` and the b3 provisioning tools explain per operation |
| 422 | `{"errors":{"field":["message", …]}}` | `ActiveRecord::RecordInvalid` (a discussion's `private` against the group's policy, a poll's `closing_at` in the past, a frozen anonymous poll, STV `stv_seats` ≥ the option count on 3.10+); `{"errors":{"email":["belongs to a deactivated account"]}}` from `POST /b3/memberships` | `LoomioApiError` with fields joined; the STV case is refused client-side first; the b3 case adds "reactivate_user first, nothing changed" |
| 429 | `text/plain` "Retry later" (+ `Retry-After` only if the instance enables it) | Rack::Attack `throttle('req/ip', limit: 900 * RATE_MULTIPLIER, period: 5.minutes)`, keyed on client IP (`CF-Connecting-IP` when behind Cloudflare) | `LoomioApiError` with a retry message naming the remaining fan-out (`get_user_activity`, one report per group) |
| 429 | `{"flash":{"error":"Daily invitation limit reached…"}}` | `ThrottleService::LimitReached` (invitations) | `LoomioApiError` with Loomio's message |
| 500 | HTML / empty | `ParticipationReportService` on a malformed `start_month` / `end_month`, an unknown `interval` or `member_type`; `CommentsController#create` with a `parent_id` that does not exist (≤ 3.10; 3.11+ answers 404); b2 `memberships#create` on a group whose subscription is inactive | `LoomioApiError`; the connector validates months / member_type client-side so it never sends the malformed forms |
| 401 | anything, on a `/b2/` or `/b3/` path | **not Loomio's b2/b3** — both raise `CanCan::AccessDenied` for every authentication failure, rendered 403 by `SnorlaxBase`; a 401 here is a proxy / CDN / basic-auth gate in front | `LoomioAuthError` (status 401, no `kind`), explained as such |
| 401 | `{"error":"you gotta be signed in"}`, on a `/v1/` path | **Loomio itself**: `Api::V1::RestfulController#require_current_user` renders 401; v1 resolves its user from the session cookie only, so the API key is not a v1 credential. The connector's one v1 call (`boot#version`) carries no such guard | `LoomioAuthError` (status 401), message names both Loomio's session 401 and a possible proxy |

Loomio's error bodies since 3.1.1 also increment a Sentry
`http.forbidden` metric with the CanCan action, which is why they carry
the message.

## Loomio 3.1 → 3.9 changes that matter (written 2026-09-20, extended 2026-10-02)

Dates are commit dates from Loomio's repository; "release" is the
first tag containing the commit. Loomio publishes **no** API
deprecation or compatibility policy — its product changelog
(`docs/user_manual/changelog/`) mentioned the b3 bearer change and the
3.3.1 key rotation, and the only machine-readable markers are
`deprecated: true` flags in its OpenAPI document.

| Landed | Release | Change | Effect on the connector | Status |
|---|---|---|---|---|
| 2026-02-19 → 05-27 | 3.1.0 | **Topic model.** Threading state moved from Discussion/Poll to a `Topic` record. `DiscussionSerializer` gained `topic_id` + `has_one :topic` (root `topics`) and lost `items_count`, `last_activity_at`, `ranges`, `closed_at`/`locked_at`, `pinned_at`, `private`, `seen_by_count`, `members_count`, `max_depth`; `group_id` is now derived via the topic. `compact=1` (3.8.0) drops the `topics[]` side-load. | A thread's counters are in `topics[]`, joined by `topic_id`. | **Done 0.0.12**: `joinTopics`; reads never send `compact` where topics are needed |
| 2026-02-24 | 3.1.0 | `comment_attributes` drop `:discussion_id` (the controller reads it top-level); `poll_attributes` `:discussion_id` → `:topic_id`. | A poll attaches to a thread by `topic_id`; `discussion_id` is 400. | **Done 0.0.12**: `create_poll` resolves `discussion_id` → `topic_id` |
| 2026-05-21 | 3.1.0 | b2 discussions default `status` fall-through `is_open` → `kept` (locked included); `open`/`closed` aliases kept. | Omitting `status` silently widened the list. | **Done 0.0.11**: always sent, default `open` |
| 2026-05-28 / 07-19 | 3.1.0 | `DiscussionService.build` / `PollService.build` derive topic `private` from the group when omitted (`TopicService.private_default`). | Gotcha 3 (`create_poll` 422 on public-only groups) is fixed upstream; `create_discussion`'s privacy resolver is redundant. | **Done 0.0.12**: resolver removed; `private` sent only when the caller sets it |
| 2026-06-12 | 3.1.0 | Rails sessions replace Devise; **password change rotates `api_key`** (`UserService.rotate_credentials_after_password_change`). | The connector's key dies whenever its user changes password. | **Done 0.0.11**: health probe, classified 403, runbook |
| 2026-06-23 | 3.1.0 | b2 `update` + `destroy` on discussions, polls, comments. | update_/delete_ tools. | **Done 0.0.12**: six tools |
| 2026-06-23 / 07-06 | 3.1.0 | b3 reshaped: member routes `/b3/users/{id}/deactivate\|reactivate\|redact`, identity routes, index/show/update/destroy; response `{success: true, user}`; `b1` namespace removed. | Admin tools use member routes; index/show wrapped as reads. | **Done 0.0.11** (routes) / **0.0.12** (`get_user`, `list_users`) |
| 2026-06-30 | 3.1.0 | **`GET /api/b2/groups`** (`current_user.groups`, exact `meta.total`) and `GET /api/b2/groups/{id_or_key_or_handle}`. | Native replacement for the `list_groups` probe; 200 for any valid key → ideal key-health probe. | Probe **done 0.0.11**; `list_groups` / `get_group` / `check_connection` **done 0.0.12** |
| 2026-07-12 | 3.1.0 | Agent API: `GET /api/b2/threads`, `/threads/{id}`, `/threads/{id}/items` (ordered `TopicItem`s), `/threads/{id}/markdown`. | Successor to `v1/events`. | **Done 0.0.12**: `list_threads`, `list_thread_items`, `get_thread_markdown` |
| 2026-07-24 | 3.1.1 | **403 bodies carry the CanCan message** (`respond_with_access_denied` renders `{"error": e.message}`; before: `{"error":403}` for everything). | A 403 can be diagnosed from its body; the membership "fence" is obsolete. | **Done 0.0.11**: `classifyForbidden`; fence removed; **0.0.12** adds the filter-only paths and the group-show case |
| 2026-07-24 | 3.1.2 | `MembershipSerializer#include_user_email?` gated on `membership_email_group_ids` (caller's adminable groups) or inviter. | Emails are admin/inviter-only, silently. | **Done 0.0.11** |
| 2026-07-25 | 3.1.3 | **Bearer-only b2 auth**: query-string `api_key` rejected; `permitted_params` **prefers the wrapped resource hash** when present; comments controller override removed. | Query keys → generic 403. Flat JSON discussion / poll bodies lose their non-column keys (confirmed live 2026-09-20); form-encoded comments 400. | Auth **done 0.0.9**; write bodies **done 0.0.12** (nested / flat JSON, post-create guards) |
| 2026-07-31 | 3.1.5 | b3 bearer-only (body/query `b3_api_key` rejected). | — | **Done 0.0.9** |
| 2026-08-24 | 3.3.1 | **Every user's `api_key` rotated** (migration `RotateExposedUserApiKeys`); exports exclude keys. | Every deployed connector's key died on the instance's upgrade day. | **Done 0.0.11**: detection + runbook |
| 2026-08-23 | 3.4.0 | **Event → TopicItem.** `/api/v1/events` (controller + route) removed; `eventable_*` → `itemable_*`, `discussion_id` → `topic_id`. | `list_events` / the old `get_user_activity` cannot work. | **Done 0.0.12**: `list_events` removed, `list_thread_items` added, `get_user_activity` rewritten on the report |
| 2026-09-16 | 3.7.0 | `GET /api/b2/reports` — participation report per group set (delegates, votes issued/missed). | One call replaces the per-discussion fan-out. | **Done 0.0.12**: `get_participation_report`, `get_user_activity` |
| 2026-09-17 | 3.8.0 | **Public visibility honoured in User API lists**: `records_visible_in_group` = `can?(:show, group)` + `TopicQuery.visible_to`; non-members read public groups' public topics. | Access boundary = memberships **plus** public content (SECURITY.md). | **Done 0.0.11** (docs) / **0.0.12** (`get_group`, `list_threads`, `search_content` reach it) |
| 2026-09-17 | 3.8.0 | **Memberships**: any member lists the roster; emails admin/inviter only; **non-member → 200 empty**; `create` gated by `authorize_manage_group!` → `"User is not an admin"`. | `list_memberships` no longer 403s for role reasons; empty means "not a member". | **Done 0.0.11**: `scope.note`, descriptions |
| 2026-09-17 | 3.8.0 | **Instance `is_admin` removed from every b2 authorization check.** | The "an `is_admin` user sees every group" claim is false. | **Done 0.0.11**: claim removed |
| 2026-09-17 | 3.8.0 | `compact=1`, documented `exclude_types`, exact `meta.total` (omitted when undefined); `GET /api/b2/search` (typo-tolerant since 3.8.1); `/api/b2/chatbots`; OpenAPI 3.1 document in the repo. | Payload trimming; search tool. | **Done 0.0.12**: read profiles, `search_content`, `total` on every collection; chatbots deliberately not wrapped |
| 2026-09-18 → 09-23 | 3.8.2, 3.9.0 | **No b2 / b3 API change.** The `namespace :b2` and `namespace :b3` blocks of `config/routes.rb` (16 and 21 lines), the OpenAPI document and `app/models/permitted_params.rb` are byte-identical to 3.8.1; the 3.9.0 diff (206 files, mostly sign-in / passkey / session code) touches no b2 / b3 controller, `app/models/permitted_params.rb`, ability or b2-emitted serializer (only `current_user` and `pending`); `GroupService.invite` (under `manage_memberships`, via b2 `memberships#create`) gains an optional `recipient_audience` that resolves to `User.none` when absent, so the call is unchanged in effect; `Stance.redeemable`, `TopicItemService.move`, `Membership#remove_admin!` (removed) and the passkey rate limits alter no b2 request or response. | None. `TESTED_LOOMIO_VERSION` → 3.9.0 so the drift warning stays quiet on 3.9.x. | **Done 0.0.14**: the 14 read tools re-run live on the 3.9.0 instance (27/27, shapes identical to the 3.8.1 captures); writes and b3 not re-run (unchanged controllers and permitted parameters) |
| 2026-09-24 → 10-02 | master, **unreleased** (e96b61311) | **Vote weights and serializer trims.** `PollSerializer` drops `voting_system`, adds `result_heading_keys` and `weighted_voting` (917b2c2e4, c631bd475); `StanceSerializer` adds `weight`; poll `permitted_params` gain `weighted_voting`; user-scoped fields (`my_stance`, `current_user_followed`, …) are emitted only with a current user (7b6b52fdb); `threads#markdown` calls `authorize!(:export, thread)` with Topic `:export` = `can?(:show, topic)` (a117c62fa); `ThreadMarkdownService` (df28cf845) applies only the until-closed rule (`poll.results_available?`): an open `until_vote` poll's results are exported to every reader with `:show` on the thread, comments under votes of an open `until_closed` poll are omitted from the export and from the search index `/b2/search` reads, and replies to stances are no longer rejected (`Comment#parent_vote_results_visible_to_all` removed); its layout changes too (front matter gains `key`, `·`-joined H1, nested blockquotes, username fallback for nameless users); b2 `memberships#create` no longer calls `PollService.group_members_added`; OpenAPI moved to `docs/en/…` (c47d783cf, same bytes). | Already tolerant: `voting_system` is an optional passthrough read nowhere; new poll fields pass through on `get_poll`, `list_polls` rows and the write echoes (`shapePoll` removes a fixed deny-list) and are dropped on `list_thread_items` polls (`ITEM_POLL_FIELDS` allow-list); a stance `weight` is dropped everywhere (`STANCE_FIELDS`, `OWN_STANCE_FIELDS`); API-key requests always have a current user; a visible thread's markdown is still served (the new `authorize!(:export)` is `can?(:show)`) and passed through verbatim — `markdownHeading` still finds the first H1 — but `get_thread_markdown` will disclose an open `until_vote` poll's results to non-voters; newly added members are no longer auto-enrolled in open polls (Loomio-side). | **Superseded**: shipped in 3.10.0 – 3.13.x and handled in 0.0.16 — see the next section (one correction: invitees are still enrolled in open polls, asynchronously) |

## Loomio 3.9 → 3.13.1 changes that matter (written 2026-10-24)

From Loomio's source, tests and OpenAPI document at `v3.9.0` and
`v3.13.1` (`git diff v3.9.0..v3.13.1`), plus sanitized live captures of
the b2 reads from a 3.13.1 instance (2026-10-24, a non-admin key).
"Release" is the first tag containing the commit. The b2 route block is
byte-identical between the two tags; b3 gained the provisioning routes.
Everything here is handled in **0.0.16** unless the last column says
otherwise.

| Release | Commit | Change | Effect on the connector |
|---|---|---|---|
| 3.10.0 | df28cf845 (a117c62fa added, then reverted, an until_vote refusal) | **Markdown export ignores `until_vote`.** `ThreadMarkdownService` renders polls by `results_available?` alone (thread_markdown_service.rb:213-215; test :222-250): an open until_vote poll's votes and results table go to every reader with `:show`. `threads#markdown` calls `authorize!(:export)` = `can?(:show)`. New layout (front matter `key` / `url`, `·`-joined title, nested-blockquote reply tree, `#<seq>` item headers, `_Removed_` placeholders); comments under votes of an open until_closed poll are omitted. | **P0, live since 3.10**: `get_thread_markdown` disclosed what the JSON tools withhold. Now a guard reads the thread first and refuses (`VisibilityRefusalError`) when an open until_vote poll the user has not voted in is present — including a poll moved into a Poll topic and a poll whose `topic_id` was PATCHed away from its items (both below). Scope note and `heading` doc follow the new layout. |
| 3.10.0 | 917b2c2e4 | `voting_system` removed: anonymous polls always use ballots, which b2 does not serialize (no stances). | `ITEM_POLL_FIELDS` drops it; docs no longer claim anonymous stances carry `participant_id: null`. |
| 3.10.0 | 14c07ef6c, 42f7199e7, a3736458b, 159a9c7a9 | **Vote weights**: `weighted_voting` poll setting, `Stance#weight`, `Membership#weight` (decimal strings); weighted tallies; `result_heading_keys`; `total_score` a BigDecimal (JSON string `"3.0"`, integer 0 when empty); `results[]` adds `unweighted_score`; `voter_scores` is `{}` except on meeting polls. | Pass-through, no arithmetic. `result_heading_keys` kept on weighted polls only; stance / own-stance / membership `weight` surfaced (stances only on weighted polls); list rows drop `weighted_voting: false`; types widened. |
| 3.10.0 | 35b632cc7 | STV `stv_seats` must be fewer than the options (`Poll#stv_settings_are_valid`, poll.rb:870-896) — else 422. | `create_poll` refuses it before sending. |
| 3.10.0 | 3d9f313d0 | `maximum_stance_choices` = the option count for `dot_vote`, `score`, `ranked_choice`, `stv` (and `meeting`): no stored setting; ranked choice is "at least `minimum_stance_choices`". | Documented (HOWTO create_poll). |
| 3.10.0 | 12c02dcd3 | Reactivation restores the open-poll ballots revoked with the deactivation and enqueues `PollGroupMembersAddedWorker` per restored group. | `reactivate_user` text and docs. |
| 3.10.0 | 12c02dcd3 | b2 `memberships#create` no longer runs `PollService.group_members_added` synchronously; `GroupService.invite_users` still enqueues `PollGroupMembersAddedWorker` (every unclosed, non-specified-voters poll, drafts and scheduled ones included). | Invitees get ballots asynchronously — corrects the 0.0.14 "no longer auto-enrolled" note. |
| 3.11.0 | 79280ee7a, e3f18abfd | Counters retired: TopicSerializer drops `members_count`, `closed_polls_count`, `anonymous_polls_count` (adds `has_anonymous_polls`); GroupSerializer drops `closed_polls_count`, `delegates_count`, `discussion_templates_count`, `org_discussions_count`; `subgroups_count` counted per read; `active_polls_count` maintained transactionally (`Poll#update_poll_counts`, poll.rb:272-276, 312-331). | Kept in the join lists for ≤ 3.10 servers (`pick` skips absent keys). The Markdown guard does NOT rely on `active_polls_count`: it follows `polls.topic_id`, which a poll PATCH can change without moving the poll's items (see `/markdown` above). |
| 3.11.0 | 8eb9236a4 | `PollSerializer#voter_has_access` (the web client's vote-button state). | Dropped (`POLL_DROP`). |
| 3.11.0 | 56ca88d8e | `change_note` on `discussion_edited` / `poll_edited` items. | Surfaced on `list_thread_items` items when non-empty, capped by `body_max_chars`. |
| 3.11.0 | 70c5a5a93 | `TopicItemSerializer has_one :reply_parent` into `parent_topic_items`, gated by the cache scope, not `exclude_types`; `reply_parent_id` is a TopicItem id. | A few `parent_topic_items` rows arrive even under `compact`; ignored (not suppressible client-side). `reply_parent_id` not surfaced: a comment's `parent_id` / `parent_type` name the real parent. |
| 3.11.0 | ec3d359ac | `group_privacy` `parent_members` (subgroup visibility separated from joining rules; such subgroups were `closed` before). | Type widened; documented. |
| 3.11.0 | 6ba2253c4 | Deactivation (and deletion) preserves votes already cast in open polls. | `deactivate_user` text and docs. |
| 3.11.0 | ac5c1e044 | `CommentService.create` raises `ParentDeleted` (404) before authorizing when the parent is missing or soft-deleted. | `create_comment` explains the 404. |
| 3.11.1 | bc1a6cc02 | **Bounded pages**: `GET /b2/groups` and `GET /b2/threads/{id}/items` use `page_collection_bounded` — default 50, `limit` clamped to 1..500, `offset`, `meta.total` full; OpenAPI gains `LimitBounded` / `Offset` there and on chatbots. | **P0 / P1 silent truncation**: `list_thread_items` / `get_discussion(include_items)` returned at most 50 items with `next_offset: null`; `list_groups` / `check_connection` at most 50 groups (a member parent could be labelled a non-member). Now the pager (`loomioPager`) follows pages with caps and flags; the probe keeps its unbounded request (first page). |
| 3.12.0 | e5bd13dfc | `wrap_parameters false` on the B2 base controller: flat or nested bodies; flat top-level keys permit-checked (unknown → 400); `discussion_id` deleted for comments. | No write breaks: nested stays for discussions / polls, flat for comments; comment bodies carry exactly the five permitted keys and no read profile. |
| 3.13.0 | ee6befeb7 | **b3 provisioning**: `GET /b3/groups`, `GET/POST/PATCH/DELETE /b3/memberships`, `POST /b3/users`; auth moves to `Api::B3::BaseController#authenticate_api_key!`; `Subscription::NotActive` → `{error:403}`. | Five opt-in tools (`list_instance_groups`, `list_instance_memberships`, `add_group_members`, `update_membership_roles`, `revoke_membership`); `remove_absent`, `POST /b3/users` and the user update / destroy / redact routes deliberately not wrapped; `plan_limit` wording extended. Verified from source, tests and docs only. |
| 3.13.0 | 5934ab182 (6a4827de2, 7320f0cae) | **Contribution tags**: comments, polls and outcomes carry tags; a thread's `tags` is the union (`has_tagged_replies`); Markdown front matter adds `root_tags`; **search `tag` matches only contributions tagged with that name** (`pg_search_documents.tags`), no longer every item of a tagged thread; stances never carry tags; creates drop tags the actor may not create (`TagService.permitted_tag_names`) instead of 403. | `has_tagged_replies` joined; `search_content` `tag` describe and scope note say what changed (a silent behaviour change for the same parameter); create docs say tags may be dropped silently. |
| 3.13.0 | ad60e7728 | Vote weights apply to quorum; `quorum_reached` added — `false` even on polls with no quorum. | `quorum_count` / `quorum_votes_required` / `quorum_reached` dropped when `quorum_pct` is null. |
| 3.13.0 | c42eff3af | The id −1 results row is named `poll_receipts_page.not_voted` (was `poll_common_votes_panel.undecided` in 3.10–3.12); `results[]` adds `test_requirement_key`. | Pass-through; documented. |
| 3.13.0 | 11e5187e6 | Replies to a vote are refused while its poll is open with `hide_results: until_closed` (`Comment#parent_allows_replies?`, comment.rb:124-126; ability/comment.rb:9). | `create_comment` explains the 403 for `parent_type: 'Stance'`. |
| present at 3.13.1 | — | **A Poll topic can hold more than one poll**: v1 `topics#move_comments` → `MoveCommentsWorker` moves `poll_created` items and their polls into any topic the actor administers, Poll topics included (move_comments_worker.rb:22-25, 38); the thread show never side-loads a moved-in poll. | The Markdown guard scans the items of every thread holding more than its opening item (`items_count` > 1), which a move raises. |
| present at 3.13.1 | — | **`active_polls_count` is not where the export's polls are**: b2 `PATCH /b2/polls/{id}` permits `topic_id` (permitted_params.rb:39); the count moves with it (poll.rb:272, 312-331, 338-357) but PollService.update moves no item (poll_service.rb:75-140), and the export renders a poll through its `created_topic_item`, not scoped to the topic (has_topic_items.rb:7-17; thread_markdown_service.rb:81-92). The old thread reads 0 and still prints the poll's votes. | The Markdown guard never trusts the count: it scans the items unless `items_count` ≤ 1. |

**OpenAPI mismatches at 3.13.1** (code and tests win):

- `GET /b2/discussions` `status` is documented `default: open`; the
  controller's fall-through when absent is `kept` — locked threads
  included. The connector always sends `status`.
- `PollInput` lists `discussion_id`; `PermittedParams#poll_attributes`
  has `topic_id` only, so a `discussion_id` answers 400.
- b2 `POST /b2/memberships` documents `remove_absent` as `oneOf` boolean
  | integer; the controller reads `params[:remove_absent].to_i == 1`, and
  a JSON `true` has no `#to_i` → HTTP 500 after the invitations were
  sent. The connector sends the integer `1`. (b3's sync does take a
  boolean.)
- `GET /b2/search` documents `order` as `enum: [authored_at_desc]`; the
  controller also honours `authored_at_asc`, and anything else means
  relevance.
- The b3 indexes reference the shared `Limit` parameter (minimum 1,
  default 50, no maximum); the server clamps to 50 (the responses say
  "default and maximum page size 50"). The connector's schema stops at
  50.

## Loomio 3.13.1 → 3.15.0 changes that matter (written 2026-11-06)

From Loomio's source at `v3.13.1`, `v3.14.0`, `v3.14.1` and master
commit 5cde393b9 (what the reference instance runs: `v3.14.0-87`, with
`Version.current` = `3.15.0`; **v3.15.0 was not a tag on 2026-11-06 —
`v3.14.1` was the last**), its release notes
(`docs/release_notes/2026-11-01_v3.14.0.md`), `deploy/UPGRADING.md`
("User and Server API paths") and `docs/help/en/user_manual/
integrations/api/user-api.md`. "Release" is the first tag containing
the commit. Everything here is handled in **0.0.18** unless the last
column says otherwise.

| Release | Commit | Change | Effect on the connector |
|---|---|---|---|
| 3.14.0 | 81fbad246 | **Versioned API paths.** The User API is `/api/user0`, the Server API `/api/server0` ("the number increases when a release breaks one of these APIs", UPGRADING.md). `/api/b2` and `/api/b3` still answer — routes.rb:139-142 mounts the same controllers under both (`scope 'b2', module: 'user0'`, `scope 'b3', module: 'server0'`) — "but will be removed in a later release". Controllers moved to `app/controllers/api/user0/` and `api/server0/`. | `src/loomio/api-dialect.ts`: the generation follows the Loomio version the health probe reports — ≥ 3.14.0 `/user0` + `/server0`, else (and before any probe answered) `/b2` + `/b3`. The first probe of a process uses `/b2/groups`; later ones `/user0/groups` on 3.14+ (`healthProbePath`). The 403 catalogue and the log redactor recognise both generations. Tool names, `LOOMIO_B3_API_KEY` and `b3_enabled` are unchanged. |
| 3.14.0 | 81fbad246 | **`/api/b2` is a compatibility shim, not an alias**: `Api::User0::LegacyB2Fields` (app/controllers/api/user0/legacy_b2_fields.rb) runs on requests whose path starts with `/api/b2/`: a `before_action` renames the five poll settings a client may send and the `notify_on_closing_soon` / `recipient_audience` values back to the new names, an `after_action` renames every `polls[]` row and its `results[]` in the response to the OLD names. It renames keys only — the serializers still decide what a caller may see. It does NOT translate the thread setting below. | On `/b2` (Loomio < 3.14, or 3.14+ before the version is known) every response passes through `modernizePollsIn` (`src/loomio/poll-fields.ts`, applied in the HTTP client's `handleResponse`) and poll writes through `legacyPollParams`; on `/user0` nothing is translated. A caller never sees a pre-3.14 poll name. |
| 3.14.0 | af2dfa22a, 44bb45208, 81fbad246 | **Poll fields renamed** (columns, `PollSerializer`, `PermittedParams#poll_attributes`, CSV exports; migrations 20261027000001/3). Old → new: `voters_count` → `vote_count_eligible`, `decided_voters_count` → `vote_count_cast`, `undecided_voters_count` → `vote_count_uncast`, `cast_stances_pct` → `participation_pct`, `stance_counts` → `scores_by_option`, `quorum_count` → `quorum_threshold`, `quorum_votes_required` → `quorum_shortfall`, `min_score` → `score_min`, `max_score` → `score_max`, `minimum_stance_choices` → `choice_count_min`, `maximum_stance_choices` → `choice_count_max`, `dots_per_person` → `points_per_voter`; in `results[]` rows `voter_count` → `vote_count`, `voter_scores` → `scores_by_voter`. The `notify_on_closing_soon` value `undecided_voters` is `voters_uncast` (poll.rb:190); the audience ids `decided_voters` / `undecided_voters` are `voters_cast` / `voters_uncast` (migration 20261027000002 rewrites stored audiences). | The connector speaks the NEW names everywhere a caller sees them, on every Loomio version: tool inputs (`create_poll` / `update_poll` settings), outputs (`get_poll`, `list_polls`, `list_thread_items` polls, `get_discussion` side-loads, `search_content`) and docs. `POLL_FIELD_RENAMES` / `POLL_RESULT_FIELD_RENAMES` rename a legacy row; `POLL_PARAM_LEGACY_NAMES` translates the five write settings and the closing-soon value back on the legacy dialect. `HIDDEN_RESULT_FIELDS` strips by the new names. `recipient_audience` stays `'group'` only. |
| 3.14.0 | e50f78c34, 00423ec5b | **`allow_concurrent_polls` → `polls_one_at_a_time`, OPPOSITE meaning** (`PermittedParams` discussion / template attributes; migration 20261031000002 renames and inverts the stored value). New threads and discussion templates default to allowing several polls at once. `LegacyB2Fields` does not translate it, so from 3.14 `PATCH /b2/discussions/{id}` with `allow_concurrent_polls` is a 400 (`PermittedParams` in `:raise` mode). | **BREAKING fix in 0.0.18.** 0.0.17's `update_discussion(allow_concurrent_polls)` answered 400 on 3.14+. `update_discussion` now takes `polls_one_at_a_time` (boolean) and `allow_concurrent_polls` is gone from the schema; on a pre-3.14 server the value is sent inverted under the old name. A write carrying it resolves the dialect first (`resolveApiDialect` probes when no version is known). `create_discussion` never had the setting. `create_poll`'s "thread must allow another poll" rule now reads `polls_one_at_a_time: false`, or none active. |
| 3.14.0 | d1b51ef58 | **`attachments_admin_only`** on discussions and templates: only thread admins and group admins may add files and inline images (discussions, comments, votes, outcomes, email replies); existing attachments survive edits. Permitted on `PATCH …/discussions/{id}` (permitted_params.rb:57, 155, 188). | `update_discussion` takes `attachments_admin_only` (boolean, Loomio 3.14+); on a pre-3.14 server it is refused with a clear error before anything is written. |
| 3.14.0 | 162f52820 | **Polls editable before voting opens**: an authorized editor may change `anonymous`, the voting method and `hide_results` until `opened_at`; once voting has opened anonymity and voting method are fixed and `until_closed` cannot be relaxed. | No code change (`update_poll` offers neither `anonymous` nor `poll_type`); the "cannot change" caveat now applies once voting has opened. |
| 3.14.0 | 427412336 | **Voting times keep their minutes**: `closing_at` is no longer rounded down to the hour; scheduled opening and closing are checked every minute (`config/recurring.yml` schedules `OpenScheduledPollsWorker` and `ExpireLapsedPollsWorker` every minute; `hourly_task_job.rb` no longer runs them). | No code change. Docs: "next full hour" is no longer required on 3.14+ (any future minute closes within a minute); before 3.14 the hour rounding and hourly close still apply. `update_poll`'s `closing_at` text still suggests the next full hour, which works on every version. |
| 3.14.0 | b345d8838, 2d61abc01 | **Search indexing is asynchronous**: `after_save_commit :enqueue_search_index_update` (`Searchable`) into the prioritised `search_index` queue, instead of inside the request. | No code change. New or edited content can take a short time to appear in `search_content`; documented. |
| 3.13.2 | 133eb7f81 | `TopicItem` tag editing extended to context editors (ability/topic_item.rb). | None (the connector does not edit tags on items). |
| 3.14.0 | — | The collaboration (Y.js) server moved into Rails (`deploy/UPGRADING.md` "Collaborative editing runs in the app"). | None: no API effect. |
| 3.14.0 | 81fbad246 | Server API secret setting renamed `SERVER_API_KEY`; `B3_API_KEY` is read while the new one is unset; a configured key shorter than 17 characters stops Loomio from starting. | No code change: `LOOMIO_B3_API_KEY` must equal whichever the instance uses. Docs name both. |
| present at 3.15.0 | — | `/api/v1/profile` and the rest of v1 remain the browser's session-cookie API. | Not wrapped; the public `GET /v1/boot/version` stays the connector's only v1 call. |

The OpenAPI mismatches listed for 3.13.1 above were not re-checked
against the 3.15.0 document except where a row says so.

## Loomio 3.15.0 → 3.22.2 changes that matter (written 2026-12-27)

From Loomio's source, release notes (`docs/release_notes/`) and User API
guide at `5cde393b9` (the 3.15.0 reference) and tags `v3.22.1` /
`v3.22.2` (`git diff 5cde393b9..v3.22.2`). "Release" is the first tag
containing the change. **Unchanged across the range:** the route block
(same `user0` / `server0` resources; `/b2` and `/b3` still mounted, and
`LegacyB2Fields` still translates poll fields there), the threads and
reports controllers, `ThreadMarkdownService` (byte-identical: the export
still ignores `until_vote`, so the connector's guard stays), the
result-visibility predicate (`participation_visible?` moved to the model,
same rule), and `GET /v1/boot/version`. Everything here is handled in
**0.0.20**.

| Release | Commit | Change | Effect on the connector |
|---|---|---|---|
| 3.16.0 | d1c14ad64 | **The group poll list includes polls inside discussions**: the index selects by `topic_id` of every visible topic of the group, no longer by `topicable` (which found only polls that started their own thread). | `list_polls` returns more rows on 3.16+ for the same call; documented. Join a poll to its discussion by `topic_id`. |
| 3.16.0 | — | Locked threads refuse edits, outcomes, invitations and notifications until unlocked, thread admins included. GroupSerializer drops `enabled` and `subscription.active` (raw `subscription.state` / `expires_at` instead); tasks expose `done_at`. | `enabled` stays in the group allow-list for ≤ 3.15 servers (`pick` skips it). Writes to a locked thread answer 403 as before, for more actions. |
| 3.17.0 | 55cea06d4 | **Spam rules on the User API**: after resolving the key's user, `SpamRules.authorize_email!(user.email, action: 'access')`; a matching rule answers 403 `{"error":"Forbidden"}` (`errors.403.title`). | New 403 kind `blocked` in `classifyForbidden`: the key is valid, an instance admin's rule blocks the address; rotating does not help. The health probe files it as `unreachable` / `unrecognised_403`. |
| 3.18.0 | 63a0e6acc | Search highlights are HTML-escaped on the server and only the match is wrapped in `<b>`; exact search capped at 16 tokens / 256 chars (3.22.0). Subgroups are single-level. | `highlightToMarkdown` already maps `<b>` to `**` and decodes entities, so snippets read the same. |
| 3.18.0 | — | Creating a poll in an existing thread no longer overwrites the author's reader record or promotes the author to thread admin. | None (a fix). |
| 3.21.0 | 19a1e2caa | **Moderator role** between member and admin: `moderator` on membership rows; thread-admin capabilities across the group, member management only with `moderators_can_add_members`. **Member emails stay admin-only** (`UserEmailVisibility`: `adminable_group_ids`). Server API `PATCH …/memberships/{id}` permits `moderator`. | `list_memberships`, `list_groups` / `check_connection` (own membership), `list_instance_memberships` relay `moderator` when sent; `update_membership_roles` takes `moderator` (refused before any request when the version is unknown or < 3.21, where the param 400s); the forced `loomio.groups_changed` event carries `moderator_gained` / `moderator_lost`. `loomio.admin_scope` stays about admin rows (emails). |
| 3.21.0 | 7544823f9, e86931067, 76cc33873 | **Event polls** (`poll_type: 'event'`, `event_starts_at`, `event_ends_at`, `event_all_day`, `event_location`, `event_cancelled_at`, RSVP options, `.ics`), `time_zone` on every poll, **quorum operators** (`quorum_operator`: `gte` at least, `gt` more than), poll options with `exclude_from_votes_cast` (Abstain not counted as a vote cast). Groups gain `calendar_enabled`, `tasks_enabled`, `moderators_can_add_members`, `active_polls_count`. | Read side: the event fields are relayed on event polls (dropped elsewhere), `time_zone` on event and meeting polls, `quorum_operator` with a quorum, `exclude_from_votes_cast: true` on the options it applies to, the four group fields on `get_group`. Creating an event poll is NOT wrapped (`create_poll` keeps its ten types). |
| 3.22.0 | b83b1b764 | **`POST …/polls` saves a DRAFT unless `opening_at` or `open_now: true` is sent** (`PollService.build`: `opened_at` is set only when `opening_at` is present and ≤ now with a future `closing_at`; through 3.21 a future `closing_at` alone opened the poll). A draft opens later through an update that sets `opening_at` ≤ now, and only once it has a voter (`open_poll_if_ready`). `open_now` is a permitted poll param from 3.22.0 only. | **`create_poll` produced unopened drafts on 3.22.** Now: `closing_at` given and no `opening_at` → `open_now: true` on Loomio ≥ 3.22 (the version is resolved first; when it stays unknown nothing is sent and an unopened echo carries a warning). New optional `opening_at` on `create_poll` / `update_poll` (Loomio 3.14+; it became a permitted param in 3.13.2): now / past opens, future schedules; a scheduled create answers `scheduled_for` instead of the warning. |
| 3.22.0 / 3.22.2 | d63e72e5d (3.22.2) | Anonymous polls can be weighted (3.22.0); from 3.22.2 weighted polls serialise `vote_weight_eligible` / `_cast` / `_uncast` (participation rule) and `vote_weight_none_of_the_above` (gated on `results_visible?`, which ignores `until_vote`). | Relayed; `vote_weight_none_of_the_above` joined `HIDDEN_RESULT_FIELDS`, so the connector hides it from a reader who has not voted exactly like the other tallies. |
| 3.19.0 | f3b8ffac8 | User API `POST …/memberships`: `remove_absent` is cast with `ActiveModel::Type::Boolean` (was `.to_i == 1`). | The connector's integer `1` still means true; a JSON `true` no longer 500s. |
| 3.22.1 / 3.22.2 | GHSA-9xrq-j8jr-58h6 and follow-up | v1 only: email-discovery oracles closed in reader / voter / membership / announcement search; `User.search` no longer matches emails. | None: the connector calls none of those v1 routes. |

**Loomio 3.23.0** (2026-12-28; compared by git tree with v3.22.2 on
2027-01-02): routes, `user0` / `server0` controllers, permitted params
and the poll, thread and Markdown services are identical. The one
serializer change is `AuthorSerializer`: the placeholder name of an
invited account no longer contains its email domain. No connector
change; `TESTED_LOOMIO_VERSION` is 3.23.0 since 0.0.21. Live on 3.23.0:
the read tools only; writes and the Markdown guard were last run live on
3.22.1.

## Verified live (2026-09-20 on Loomio 3.8.1; reads re-verified 2026-10-02 on 3.9.0; reads, writes and the Markdown guard on 3.13.1 on 2026-10-24/25; reads, writes and the Markdown guard on 3.15.0 on 2026-11-06; reads, writes, poll opening and the Markdown guard on 3.22.1 on 2026-12-27)

**2026-12-27, Loomio 3.22.1 (tag v3.22.1), connector 0.0.20, sandbox
group.** Reads: every read tool once (27 calls, 0 errors). Writes: the
round-trip below (create / update / delete of a discussion, comment,
reply and proposal) passed over `/user0`, `update_discussion` with
`polls_one_at_a_time` / `attachments_admin_only` included. New in this
run: `create_poll` with `closing_at` answers `opened: true` with
`opened_at` set (the connector sent `open_now: true`); without
`closing_at` it stays a draft with the warning; `update_poll` with
`closing_at` + `opening_at` (a few seconds in the past) opens that
draft; `create_poll` with a future `opening_at` answers
`scheduled_for`; `list_polls` returns a poll that lives inside a
discussion (3.16+); membership rows carry `moderator`. The Markdown
guard refuses an open `until_vote` poll's thread by `topic_id` and
`discussion_id` — Loomio's own export of the same thread still prints
the results — and allows an `until_closed` one. The server's request
log shows one `GET /b2/groups` (the first probe) and every other call on
`/user0`. Everything created was soft-deleted. The `vote_weight_*`
fields (3.22.2) and event polls were not exercised live: the instance
ran 3.22.1 and had no event poll.

**2026-11-06, Loomio 3.15.0 (master 5cde393b9), connector 0.0.18,
non-admin key, the same sandbox group.** After the reference instance
moved from 3.13.1 to the 3.15.0 master build, the read tools and the
write round-trip below were re-run over `/user0` (the dialect the probe
selects on 3.14+): poll rows arrive in the new vocabulary
(`vote_count_eligible`, `scores_by_option`, …) and pass through
`modernizePollsIn` untouched, `update_discussion({polls_one_at_a_time})`
— the write 0.0.17 could no longer make, Loomio answering 400 on `/b2`
— succeeds, `create_poll` / `update_poll` send `score_min` /
`choice_count_max` under their new names, and the Markdown guard
refuses an open `until_vote` poll's thread exactly as on 3.13.1. The
same reads over `/b2` return the old names and are normalised to
identical output. Everything created was deleted.

**2026-10-25, Loomio 3.13.1, connector 0.0.16, non-admin key, sandbox group
(`private_only`, `group_privacy: parent_members`).** Write round-trip
13/13: `create_discussion` (nested body lands in the group) →
`update_discussion` → `create_comment` (flat JSON, `parent_type:
Discussion`) → `update_comment` → threaded reply (`parent_type: Comment`) →
`delete_comment` → `create_poll` (proposal inside the thread, options
title-cased by Loomio, `notify_on_open: false`) → `update_poll` →
`list_thread_items` / `get_thread_markdown` → `delete_comment` /
`delete_poll` / `delete_discussion` (soft-discard). `wrap_parameters false`
(3.12) changed nothing for these bodies. Markdown guard, with real polls:
an open in-thread `hide_results: until_vote` poll the connector's user had
not voted in — `get_poll` and `list_thread_items` withhold its results,
Loomio's own `GET /b2/threads/{id}/markdown` **does render a results
section** for it (the 3.10 behaviour the guard exists for), and
`get_thread_markdown` refuses by `topic_id` and by `discussion_id`, naming
the poll; a standalone `until_vote` poll is refused by `poll_id`; an open
`until_closed` poll's thread is served (Loomio's export says the results
are hidden). Everything created was deleted.

Reads were captured with a non-admin key (roots and `meta.total`
presence are what `tests/fixtures.ts` follows, anonymised); writes ran
in a private sandbox group where the key's user is a plain member and
every record was discarded afterwards.

**2026-10-24, Loomio 3.13.1.** Sanitized captures of the b2 reads with
the connector's non-admin key: thread items default to a page of 50,
`limit` is honoured (a larger value is clamped to 500 by the code;
the captured thread had only 33 items, so the clamp itself is proven
by `base_controller.rb:13-16` and Loomio's
`groups_controller_test.rb:54-68`, not by the capture), `offset` works
and `meta.total` is the full count; the groups index pages the same way
(a `limit=2&offset=2` capture shows two subgroups in `groups` and their
member parent only under `parent_groups`, with its own membership
row); poll, search and report shapes match the 3.10–3.13 serializer
changes above. No write and no b3 route was run live on 3.13.1.

**2026-10-02, Loomio 3.9.0.** After the reference instance's 3.8.1 →
3.9.0 upgrade (2026-09-23) the 14 read tools were re-run against it:
27/27 checks passed with response shapes identical to the 3.8.1
captures below. The write tools were **not** re-run; their request
bodies target controllers and `permitted_params.rb` that are
byte-identical between the two tags, and the sandbox results below
stand as the write-path evidence.

| Call | Result |
|---|---|
| `GET /b2/groups` (+ `exclude_types=tag translation`, + `compact=1`) | 200; roots `groups`, `memberships`, `parent_groups`, `users`, `meta.total`; compact drops `memberships` / `parent_groups` and the `_id` keys |
| `GET /b2/groups/{id}` member group | 200; roots as the index plus `tags` |
| `GET /b2/groups/{id}` hidden group | `403 {"error":"Not authorized to show Group."}` |
| `GET /b2/discussions?group_id=&limit=` (+ list profile) | 200; `topics[]` carries the counters; the profile drops `groups`, `memberships`, `parent_groups`, `reactions`, `tags` |
| `GET /b2/discussions/{id}` | 200; `discussions`, `groups`, `topics`, `users` |
| `GET /b2/polls?group_id=&status=all` | 200; `polls`, `topics`, `poll_options`, `outcomes`, `users`, `meta.total` |
| `GET /b2/threads?limit=&compact=1` | 200; `threads` + `discussions` / `polls` (+ `poll_options`, `outcomes`) + `users`, `meta.total` |
| `GET /b2/threads/{topic_id}` | 200; `threads`, `discussions`, `users` |
| `GET /b2/threads/{topic_id}/items?compact=1` | 200; `items`, `comments`, `discussions`, `users`, `meta.total` |
| `GET /b2/threads/{topic_id}/markdown` | 200; `{markdown}` |
| `GET /b2/memberships?group_id=&compact=1` as a member | 200; `memberships`, `users`, `meta.total` |
| `GET /b2/memberships?group_id=` as a non-member | `200 {"memberships":[],"meta":{…}}` |
| `GET /b2/search?query=&compact=1` | 200; `search_results`, `users`, `polls`, `poll_options`; no `meta.total` |
| `GET /b2/search?author_id=&compact=1` | 200; author mode |
| `GET /b2/reports?section=users&group_ids=` (one and two groups, with `start_month`/`end_month`) | 200; plain hash, effective `group_ids` echoed |
| `GET /b2/reports?section=base&group_scope=my` | 200 (not wrapped) |
| `GET /v1/boot/version` (no credential) | 200; `{version, release, …}` |
| `POST /b2/discussions` nested / flat | 200 correct / **200 orphan** (see "Request body shape") |
| `POST /b2/comments` flat JSON / form / nested | 200 / **400** / **400** |
| `POST /b2/polls` nested (`group_id`; `topic_id`) / flat / nested `discussion_id` | 200 / **200 orphan, no options** / **400** |
| `PATCH /b2/discussions/{id}`, `/b2/polls/{id}` nested; `/b2/comments/{id}` flat | 200 |
| `DELETE /b2/{discussions,polls,comments}/{id}` | 200, `discarded_at` set, title / body nulled |

Not run live (source and upstream tests only): `recipient_*` /
`notify_recipients` variants, `specified_voters_only` and anonymous
polls, replies via `parent_id` + `parent_type` (any parent type — the
live comment probes all used a top-level `discussion_id`; Loomio's own
b2 comments controller test posts no `parent_id` either, so replies are
verified from `permitted_params.rb` / `comments_controller.rb` / the
Comment model alone), `update_poll`'s `options` (its replacement
semantics come from `poll.rb` / `poll_option.rb` and Loomio's model
tests), `GET /b2/threads/{topic_id}` on its own (`create_poll`'s
`topic_id` + `group_id` cross-check; its row shape is the one
`GET /b2/threads` returns per row), creates in a `public_only` group,
every b3 route.

## Historical: Gotcha 1 — the `create_discussion` privacy resolver (removed in 0.0.12)

Every group has `discussion_privacy_options ∈ {public_only,
private_only, public_or_private}` and the Topic validator rejects a
mismatch (422 "must be public" / "must be private"). Topic's column
default is `private: true`, so on Loomio ≤ 3.0.x an omitted `private`
failed on every public-only group; the connector fetched
`GET /api/v1/groups/{id}` (an ANONYMOUS read — v1 ignores the key) and
picked `false` only for `public_only`. Loomio 3.1.0's
`TopicService.private_default` derives the value from the group when
`private` is omitted, so the lookup was redundant on current Loomio and
was one v1 call per create. 0.0.12 sends `private` only when the caller
sets it and makes no lookup. The 422 still applies when a caller sets
`private` against the group's policy; the schema description says so.

## Historical: Gotcha 2 — form-encoded `create_comment` (removed in 0.0.12)

On Loomio ≤ 3.1.2 the b2 base controller stripped `:discussion` / `:poll`
/ `:discussion_id` / `:api_key` / `:format` before re-wrapping but not
the auto-wrapped `:comment` key, so a JSON body `{body, body_format}`
became `{comment: {comment: {…}, …}}` and strict mode raised 400. Form
bodies are not subject to `wrap_parameters`, so the connector posted
`application/x-www-form-urlencoded` with `discussion_id` in the query.
Loomio 3.1.3 removed the override and reads a top-level `discussion_id`;
on 3.8.1 the form path answers **400** (verified live) and flat JSON is
the tested shape. The form encoding option is gone from the client.

## Historical: Gotcha 3 — `create_poll` on public-only groups (fixed upstream in 3.1.0)

`PermittedParams#poll_attributes` did not include `:private` while
`PollService.build` extracted it, so a new poll's Topic always carried
`private: true` and any group with `public_discussions_only?` 422'd with
an empty `{"errors":{}}`. Loomio 3.1.0's `TopicService.private_default`
fixed it. Not re-verified live on a public-only group (the 2026-09-20
sandbox was `private_only`); per source it works.

## Historical: Gotcha 4 — enumerating groups by probe (removed in 0.0.12)

Before Loomio 3.1.0 b2 had no `groups` resource, so `list_groups` probed
a `group_id` range with `GET /b2/polls?group_id=N&limit=1&status=all`
and collected the groups side-loaded in 200 responses: 50–500 calls per
invocation, blind to groups without polls (the group only reached the
response as a side-load of its polls), unable to tell "hidden group"
from "rejected key" per probe, and — once 3.8.0 let any user read public
groups — listing public groups the user had never joined. Replaced by
the native index; the three probe inputs survive as ignored no-ops so an
older client's call still parses.

## Historical: Gotcha 5 — `{"error":403}` and "the fence" (Loomio ≤ 3.1.0)

On Loomio ≤ 3.1.0 every refusal answered the byte-identical
`{"error":403}`: a bogus key, a valid key whose user was not a member,
and (when `b2/memberships` was admin-only) a member without the admin
role. Because the body carried no information, 0.0.4 introduced an
"access fence" (`src/loomio/access.ts`) that probed a member-gated
endpoint with the same key to tell the cases apart. Loomio 3.1.1 made
the 403 body say why and 3.8.0 made `list_memberships` readable by any
member (a non-member gets an empty 200); the fence was removed in
0.0.11 and `classifyForbidden` replaces it.

## Historical: verified live 2026-05-27 (self-hosted Loomio 3.0.24)

Kept for the record; superseded by the 2026-09-20 table. `get_discussion`,
`list_discussions`, `get_poll`, `list_polls`, `list_memberships` (as an
admin), `list_groups` (probe), `create_discussion` (with the privacy
resolver), `create_comment` (form-encoded) and `manage_memberships`
(additive; `remove_absent` was a boolean, which 500s) passed;
`create_poll` failed on Gotcha 3.

## Things we don't know yet

- Whether the CanCan `authorize!` message casing is exactly
  `Not authorized to <action> <Model>.` on every path — the connector
  matches `/^not authorized to /i`, case-insensitively, for that reason.
- Whether any instance enables Rack::Attack's `Retry-After` header; the
  connector includes it when present and says so when not.
- How `pg_search_words` (the "did you mean" vocabulary) is refreshed on a
  given instance — typo tolerance in `search_content` depends on it.
- The b3 provisioning routes (3.13.0+) have not been exercised live:
  everything the five tools assume comes from Loomio's source,
  `test/integration/b3_provisioning_test.rb` and server-api.md.
- Whether a discussion / poll create echo carries the `tags` that
  survived `TagService.permitted_tag_names` (3.13+); no upstream test
  asserts it, so the connector does not compare request and echo.
