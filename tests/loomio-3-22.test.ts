/**
 * Loomio 3.16 – 3.22 behaviour the connector follows from 0.0.20
 * (NOTES-ON-LOOMIO-API.md "Loomio 3.15.0 → 3.22.2 changes that matter"):
 * polls saved as drafts unless told to open (3.22.0), the `opening_at`
 * input, event / quorum / vote-weight fields, the Moderator role (3.21.0)
 * and spam-rule refusals (3.17.0).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fetch } from "undici";
import {
  loomioVersionAtLeast,
  MODERATOR_ROLE_SINCE,
  POLL_OPEN_NOW_SINCE,
} from "../src/loomio/api-dialect.js";
import { classifyForbidden } from "../src/loomio/client.js";
import { diffSnapshots, moderatorGroupIds, snapshotOf } from "../src/loomio/group-watch.js";
import { setCachedHealth } from "../src/loomio/health-cache.js";
import { resetHealthForTests } from "../src/loomio/health.js";
import {
  groupsIndexBody,
  membershipsListBody,
  ownStanceRow,
  pollOptionRow,
  pollRow,
  pollShowBody,
  topicRow,
} from "./fixtures.js";
import { fetchCallsTo, mockFetchRoutes, setupLoomioTest } from "./test-helpers.js";

vi.mock("undici", () => ({ fetch: vi.fn() }));
setupLoomioTest({ LOOMIO_B3_API_KEY: "long-enough-server-secret-for-tests-01" });
afterEach(() => resetHealthForTests());

/** Seed the health cache as a probe that saw `version` would (age 0 unless `agoMs`). */
function seenVersion(version: string | null, agoMs = 0): void {
  setCachedHealth(
    { key_status: "unreachable", loomio_version: version, checked_at: "2026-12-27T00:00:00Z" },
    Date.now() - agoMs,
  );
}

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse(String((call[1] as { body?: unknown }).body)) as Record<string, unknown>;
}

function pollEcho(overrides: Partial<ReturnType<typeof pollRow>> = {}) {
  const poll = pollRow({
    id: 11,
    key: "newPOLL11",
    group_id: 3,
    topic_id: 5,
    poll_option_names: ["A", "B"],
    poll_option_ids: [41, 42],
    ...overrides,
  });
  return {
    polls: [poll],
    poll_options: [
      pollOptionRow({ id: 41, poll_id: 11, name: "A", priority: 0 }),
      pollOptionRow({ id: 42, poll_id: 11, name: "B", priority: 1 }),
    ],
    topics: [topicRow({ id: 5, topicable_type: "Poll", topicable_id: 11 })],
  };
}

const NEW_POLL = {
  title: "Choose",
  poll_type: "poll" as const,
  group_id: 3,
  options: ["A", "B"],
  closing_at: "2030-01-01T12:00:00Z",
};

describe("loomioVersionAtLeast", () => {
  it("compares the known version; false when none is known", () => {
    expect(POLL_OPEN_NOW_SINCE).toBe("3.22.0");
    expect(MODERATOR_ROLE_SINCE).toBe("3.21.0");
    expect(loomioVersionAtLeast("3.22.0", "3.22.1")).toBe(true);
    expect(loomioVersionAtLeast("3.22.0", "3.22.0")).toBe(true);
    expect(loomioVersionAtLeast("3.22.0", "3.21.9")).toBe(false);
    expect(loomioVersionAtLeast("3.22.0", "4.0.0")).toBe(true);
    expect(loomioVersionAtLeast("3.22.0", null)).toBe(false);
    expect(loomioVersionAtLeast("3.22.0", "latest")).toBe(false);
    resetHealthForTests();
    expect(loomioVersionAtLeast("3.22.0")).toBe(false);
    seenVersion("3.22.1");
    expect(loomioVersionAtLeast("3.22.0")).toBe(true);
  });
});

describe("create_poll opening (Loomio 3.22 saves a draft unless told to open)", () => {
  it("on 3.22+ a poll with closing_at carries open_now: true, nested, and no probe is paid for", async () => {
    seenVersion("3.22.1");
    mockFetchRoutes({ "/user0/polls": { status: 200, body: pollEcho() } });
    const { createPoll } = await import("../src/tools/polls.js");
    const r = await createPoll(NEW_POLL);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(1);
    const body = bodyOf(vi.mocked(fetch).mock.calls[0]!);
    expect((body["poll"] as Record<string, unknown>)["open_now"]).toBe(true);
    expect(body).not.toHaveProperty("open_now");
    expect(r.opened).toBe(true);
    expect(r).not.toHaveProperty("warning");
  });

  it("before 3.22 nothing is added: the param is not permitted there and the poll opens by itself", async () => {
    for (const version of ["3.15.0", "3.21.0"]) {
      resetHealthForTests();
      vi.mocked(fetch).mockReset();
      seenVersion(version);
      mockFetchRoutes({ "/user0/polls": { status: 200, body: pollEcho() } });
      const { createPoll } = await import("../src/tools/polls.js");
      await createPoll(NEW_POLL);
      expect(bodyOf(vi.mocked(fetch).mock.calls[0]!)["poll"], version).not.toHaveProperty(
        "open_now",
      );
    }
  });

  it("without closing_at it stays a draft on every version: no open_now, no probe, a warning", async () => {
    seenVersion("3.22.1");
    mockFetchRoutes({
      "/user0/polls": { status: 200, body: pollEcho({ opened_at: null, closing_at: null }) },
    });
    const { createPoll } = await import("../src/tools/polls.js");
    const { closing_at: _omit, ...draft } = NEW_POLL;
    const r = await createPoll(draft);
    expect(bodyOf(vi.mocked(fetch).mock.calls[0]!)["poll"]).not.toHaveProperty("open_now");
    expect(r.opened).toBe(false);
    expect(r.warning).toMatch(/NOT open for voting/);
  });

  it("a caller's opening_at is sent as given, without open_now; a future one reports scheduled_for, not a warning", async () => {
    seenVersion("3.22.1");
    mockFetchRoutes({
      "/user0/polls": {
        status: 200,
        body: pollEcho({ opened_at: null, opening_at: "2029-12-01T09:00:00Z" } as never),
      },
    });
    const { createPoll } = await import("../src/tools/polls.js");
    const r = await createPoll({ ...NEW_POLL, opening_at: "2029-12-01T09:00:00Z" });
    const poll = bodyOf(vi.mocked(fetch).mock.calls[0]!)["poll"] as Record<string, unknown>;
    expect(poll["opening_at"]).toBe("2029-12-01T09:00:00Z");
    expect(poll).not.toHaveProperty("open_now");
    expect(r.opened).toBe(false);
    expect(r.scheduled_for).toBe("2029-12-01T09:00:00Z");
    expect(r).not.toHaveProperty("warning");
  });

  it("opening_at on a pre-3.14 server is refused before any request, naming the version", async () => {
    seenVersion("3.13.1");
    const { createPoll, updatePoll } = await import("../src/tools/polls.js");
    await expect(createPoll({ ...NEW_POLL, opening_at: "2029-12-01T09:00:00Z" })).rejects.toThrow(
      /create_poll: opening_at needs Loomio 3\.14 or later.*reports version 3\.13\.1.*Nothing was changed/,
    );
    await expect(updatePoll({ id_or_key: 11, opening_at: "2029-12-01T09:00:00Z" })).rejects.toThrow(
      /update_poll: opening_at needs Loomio 3\.14 or later/,
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("with no version known it probes once, learns 3.22 and then asks Loomio to open", async () => {
    resetHealthForTests();
    mockFetchRoutes({
      "/b2/groups": { status: 200, body: { groups: [], memberships: [] } },
      "/v1/boot/version": { status: 200, body: { version: "3.22.1" } },
      "/user0/polls": { status: 200, body: pollEcho() },
    });
    const { createPoll } = await import("../src/tools/polls.js");
    await createPoll(NEW_POLL);
    await createPoll(NEW_POLL);
    expect(fetchCallsTo("/b2/groups")).toHaveLength(1);
    expect(fetchCallsTo("/v1/boot/version")).toHaveLength(1);
    const posts = fetchCallsTo("/user0/polls");
    expect(posts).toHaveLength(2);
    for (const call of posts) {
      expect((bodyOf(call)["poll"] as Record<string, unknown>)["open_now"]).toBe(true);
    }
  });

  it("when the version stays unknown nothing is guessed; an unopened echo carries the warning", async () => {
    resetHealthForTests();
    mockFetchRoutes({
      "/b2/groups": { status: 200, body: { groups: [], memberships: [] } },
      "/v1/boot/version": new Error("blocked"),
      "/b2/polls": { status: 200, body: pollEcho({ opened_at: null }) },
    });
    const { createPoll } = await import("../src/tools/polls.js");
    const r = await createPoll(NEW_POLL);
    const post = fetchCallsTo("/b2/polls")[0]!;
    expect(bodyOf(post)["poll"]).not.toHaveProperty("open_now");
    expect(r.opened).toBe(false);
    expect(r.warning).toMatch(/Loomio 3\.22\+ keeps every new poll a draft/);
  });

  it("update_poll sends opening_at on the versioned API (how a 3.22 draft is opened)", async () => {
    seenVersion("3.22.1");
    mockFetchRoutes({ "/user0/polls/11": { status: 200, body: pollEcho() } });
    const { updatePoll } = await import("../src/tools/polls.js");
    await updatePoll({
      id_or_key: 11,
      closing_at: "2030-01-01T12:00:00Z",
      opening_at: "2026-12-27T08:00:00Z",
    });
    expect(bodyOf(vi.mocked(fetch).mock.calls[0]!)).toEqual({
      poll: { closing_at: "2030-01-01T12:00:00Z", opening_at: "2026-12-27T08:00:00Z" },
    });
  });
});

describe("poll fields added in Loomio 3.21 / 3.22", () => {
  async function show(poll: Record<string, unknown>, extra: Record<string, unknown> = {}) {
    seenVersion("3.22.1");
    mockFetchRoutes({
      "/user0/polls/301": {
        status: 200,
        body: pollShowBody({ polls: [pollRow(poll as never)], ...extra }),
      },
    });
    const { getPoll } = await import("../src/tools/polls.js");
    return (await getPoll({ id_or_key: 301 })).poll as Record<string, unknown>;
  }

  it("an event poll keeps its event fields and time zone", async () => {
    const p = await show({
      poll_type: "event",
      time_zone: "Europe/Prague",
      event_starts_at: "2027-01-10T09:00:00Z",
      event_ends_at: "2027-01-10T10:00:00Z",
      event_all_day: false,
      event_location: "Room 1",
      event_cancelled_at: null,
    });
    expect(p).toMatchObject({
      poll_type: "event",
      time_zone: "Europe/Prague",
      event_starts_at: "2027-01-10T09:00:00Z",
      event_ends_at: "2027-01-10T10:00:00Z",
      event_all_day: false,
      event_location: "Room 1",
      event_cancelled_at: null,
    });
  });

  it("any other poll drops the event fields; time_zone stays on a meeting poll only", async () => {
    const proposal = await show({
      poll_type: "proposal",
      time_zone: "Europe/Prague",
      event_starts_at: null,
      event_location: null,
    });
    for (const k of ["time_zone", "event_starts_at", "event_ends_at", "event_location"]) {
      expect(proposal, k).not.toHaveProperty(k);
    }
    vi.mocked(fetch).mockReset();
    const meeting = await show({ poll_type: "meeting", time_zone: "Europe/Prague" });
    expect(meeting["time_zone"]).toBe("Europe/Prague");
    expect(meeting).not.toHaveProperty("event_starts_at");
  });

  it("quorum_operator travels with a quorum and is dropped without one", async () => {
    const withQuorum = await show({ quorum_pct: 50, quorum_operator: "gt" });
    expect(withQuorum["quorum_operator"]).toBe("gt");
    vi.mocked(fetch).mockReset();
    const without = await show({ quorum_pct: null, quorum_operator: "gte" });
    expect(without).not.toHaveProperty("quorum_operator");
  });

  it("vote-weight totals are relayed on a weighted poll; the none-of-the-above weight is a RESULT and hidden with the results", async () => {
    const weights = {
      weighted_voting: true,
      vote_weight_eligible: "10.0",
      vote_weight_cast: "4.0",
      vote_weight_uncast: "6.0",
      vote_weight_none_of_the_above: "1.0",
    };
    const open = await show({ ...weights, hide_results: "off" });
    expect(open).toMatchObject(weights);
    vi.mocked(fetch).mockReset();
    // until_vote, the API user has not voted: Loomio still serialises the tally.
    const hidden = await show({ ...weights, hide_results: "until_vote", closed_at: null });
    expect(hidden["results_visible"]).toBe(false);
    expect(hidden).not.toHaveProperty("vote_weight_none_of_the_above");
    expect(hidden).not.toHaveProperty("scores_by_option");
    expect(hidden["vote_weight_cast"]).toBe("4.0");
    vi.mocked(fetch).mockReset();
    const voted = await show(
      { ...weights, hide_results: "until_vote", closed_at: null },
      { stances: [ownStanceRow({ poll_id: 301 })] },
    );
    expect(voted["vote_weight_none_of_the_above"]).toBe("1.0");
  });

  it("an option excluded from votes cast says so; the others carry no flag", async () => {
    seenVersion("3.22.1");
    mockFetchRoutes({
      "/user0/polls/301": {
        status: 200,
        body: pollShowBody({
          poll_options: [
            pollOptionRow({ id: 1, poll_id: 301, name: "Agree", priority: 0 }),
            pollOptionRow({
              id: 2,
              poll_id: 301,
              name: "Abstain",
              priority: 1,
              exclude_from_votes_cast: true,
            } as never),
            pollOptionRow({
              id: 3,
              poll_id: 301,
              name: "Disagree",
              priority: 2,
              exclude_from_votes_cast: false,
            } as never),
          ],
        }),
      },
    });
    const { getPoll } = await import("../src/tools/polls.js");
    const options = (await getPoll({ id_or_key: 301 })).poll.poll_options as Array<
      Record<string, unknown>
    >;
    expect(options.map((o) => o["exclude_from_votes_cast"])).toEqual([undefined, true, undefined]);
  });
});

describe("the Moderator role (Loomio 3.21)", () => {
  it("list_memberships relays `moderator` when Loomio sends it", async () => {
    seenVersion("3.22.1");
    const body = membershipsListBody();
    (body.memberships![0] as Record<string, unknown>)["moderator"] = true;
    mockFetchRoutes({ "/user0/memberships": { status: 200, body } });
    const { listMemberships } = await import("../src/tools/memberships.js");
    const r = await listMemberships({ group_id: 7 });
    expect((r.memberships[0] as Record<string, unknown>)["moderator"]).toBe(true);
  });

  it("list_groups shows the own moderator flag on 3.21+ and omits the key before", async () => {
    seenVersion("3.22.1");
    const body = groupsIndexBody();
    const own = body.memberships![0] as Record<string, unknown>;
    own["moderator"] = true;
    mockFetchRoutes({ "/user0/groups": { status: 200, body } });
    const { listGroups } = await import("../src/tools/groups.js");
    const withRole = await listGroups({});
    const mine = withRole.groups.find((g) => g.membership !== undefined && g.membership !== null);
    expect(mine?.membership).toMatchObject({ moderator: true });

    vi.mocked(fetch).mockReset();
    delete own["moderator"];
    mockFetchRoutes({ "/user0/groups": { status: 200, body } });
    const before = await listGroups({});
    const old = before.groups.find((g) => g.membership !== undefined && g.membership !== null);
    expect(old?.membership).not.toHaveProperty("moderator");
  });

  it("the exposure watch reports a moderator role gained or lost", () => {
    const base = groupsIndexBody();
    const gid = base.memberships![0]!.group_id;
    const after = structuredClone(base);
    (after.memberships![0] as Record<string, unknown>)["moderator"] = true;
    expect(moderatorGroupIds(base)).toEqual([]);
    expect(moderatorGroupIds(after)).toEqual([gid]);
    const gained = diffSnapshots(snapshotOf(base), snapshotOf(after), "t");
    expect(gained?.moderator_gained).toEqual([gid]);
    expect(gained?.admin_gained).toEqual([]);
    const lost = diffSnapshots(snapshotOf(after), snapshotOf(base), "t");
    expect(lost?.moderator_lost).toEqual([gid]);
  });

  it("update_membership_roles sends moderator on 3.21+, nested, to the Server API", async () => {
    seenVersion("3.22.1");
    mockFetchRoutes({
      "/server0/memberships/9": {
        status: 200,
        body: {
          membership: {
            id: 9,
            group_id: 7,
            user_id: 5,
            user_email: "member@example.org",
            user_name: "Member",
            admin: false,
            moderator: true,
            delegate: false,
            accepted_at: "2026-01-01T00:00:00Z",
            pending: false,
          },
        },
      },
    });
    const { updateMembershipRoles } = await import("../src/tools/server-admin.js");
    const r = await updateMembershipRoles({ id: 9, moderator: true });
    expect(bodyOf(vi.mocked(fetch).mock.calls[0]!)).toEqual({ membership: { moderator: true } });
    expect(r.membership.moderator).toBe(true);
  });

  it("moderator is refused before any request on an older or unknown Loomio", async () => {
    const { updateMembershipRoles } = await import("../src/tools/server-admin.js");
    seenVersion("3.19.1");
    await expect(updateMembershipRoles({ id: 9, moderator: true })).rejects.toThrow(
      /moderator role needs Loomio 3\.21 or later.*reports version 3\.19\.1.*Nothing was changed/,
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();

    resetHealthForTests();
    mockFetchRoutes({
      "/b2/groups": { status: 200, body: { groups: [], memberships: [] } },
      "/v1/boot/version": new Error("blocked"),
    });
    await expect(updateMembershipRoles({ id: 9, moderator: false })).rejects.toThrow(
      /version is unknown or stale/,
    );
    expect(fetchCallsTo("/memberships/9")).toHaveLength(0);
  });

  it("admin / delegate alone never need the version", async () => {
    resetHealthForTests();
    mockFetchRoutes({
      "/b3/memberships/9": {
        status: 200,
        body: { membership: { id: 9, group_id: 7, user_id: 5, admin: true, delegate: false } },
      },
    });
    const { updateMembershipRoles } = await import("../src/tools/server-admin.js");
    await updateMembershipRoles({ id: 9, admin: true });
    expect(vi.mocked(fetch).mock.calls).toHaveLength(1);
  });
});

describe('spam-rule refusal (Loomio 3.17): 403 {"error":"Forbidden"} on the user API', () => {
  it("is named as a block on the user's address, not as a key problem", () => {
    const c = classifyForbidden(JSON.stringify({ error: "Forbidden" }), {
      path: "/api/user0/groups",
      keyStatus: "valid",
    });
    expect(c.kind).toBe("blocked");
    expect(c.message).toMatch(/spam rules? blocks? the connector user's email address/);
    expect(c.message).toMatch(/Rotating the key will not help/);
  });

  it("does not apply on the Server API, which has no user", () => {
    const c = classifyForbidden(JSON.stringify({ error: "Forbidden" }), {
      path: "/api/server0/users",
    });
    expect(c.kind).not.toBe("blocked");
  });
});
