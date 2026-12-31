import assert from "node:assert/strict";
import test from "node:test";
import {
  announceRelease,
  announcementMarker,
  buildReleaseEmbed,
  classifyRelease,
  findAnnouncement,
} from "./announce-release.mjs";

function sampleRelease(overrides = {}) {
  return {
    tag_name: "v0.37.3",
    name: "Khaoyu Board 0.37.3",
    body: "A short summary.\n\n## Highlights\n- One user-visible outcome.",
    html_url: "https://github.com/dezuhan/khaoyu-board/releases/tag/v0.37.3",
    published_at: "2027-01-01T00:00:00Z",
    draft: false,
    prerelease: false,
    ...overrides,
  };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
    async text() {
      return typeof body === "string" ? body : JSON.stringify(body);
    },
  };
}

function createHarness({
  release = sampleRelease(),
  messages = [],
  channelType = 0,
} = {}) {
  const calls = [];
  const fetchImpl = async (input, options = {}) => {
    const url = new URL(String(input));
    const method = options.method || "GET";
    calls.push({
      host: url.hostname,
      method,
      path: url.pathname,
      body: options.body ? JSON.parse(options.body) : null,
    });
    if (url.hostname === "github.test") {
      if (release === null) return jsonResponse(404, { message: "Not Found" });
      return jsonResponse(200, release);
    }
    if (url.hostname !== "discord.test") {
      throw new Error(`Unexpected host: ${url.hostname}`);
    }
    if (url.pathname === "/channels/123/messages" && method === "GET") {
      return jsonResponse(200, messages);
    }
    if (url.pathname === "/channels/123/messages" && method === "POST") {
      return jsonResponse(200, { id: "999", channel_id: "123" });
    }
    if (url.pathname === "/channels/123" && method === "GET") {
      return jsonResponse(200, { id: "123", type: channelType });
    }
    if (url.pathname === "/channels/123/messages/999/crosspost" && method === "POST") {
      return jsonResponse(200, { id: "999" });
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  };
  return { calls, fetchImpl };
}

async function runAnnouncement(harness, tag = "v0.37.3") {
  const logs = [];
  const result = await announceRelease({
    repository: "dezuhan/khaoyu-board",
    tag,
    githubToken: "github-token",
    botToken: "bot-token",
    channelId: "123",
    fetchImpl: harness.fetchImpl,
    sleep: async () => {},
    log: (line) => logs.push(line),
    githubApiBase: "https://github.test",
    discordApiBase: "https://discord.test",
  });
  return { result, logs };
}

test("classifies release state", () => {
  assert.equal(classifyRelease(null), "missing");
  assert.equal(classifyRelease(sampleRelease({ draft: true })), "draft");
  assert.equal(classifyRelease(sampleRelease({ prerelease: true })), "prerelease");
  assert.equal(classifyRelease(sampleRelease()), "stable");
});

test("builds an embed from the release notes", () => {
  const release = sampleRelease();
  const embed = buildReleaseEmbed(release, "v0.37.3");
  assert.equal(embed.title, "Khaoyu Board 0.37.3");
  assert.equal(embed.url, release.html_url);
  assert.equal(embed.description, release.body.trim());
  assert.equal(embed.footer.text, "Release v0.37.3");
  assert.equal(embed.timestamp, release.published_at);
  assert.equal(embed.color, 0x5865f2);
});

test("truncates long descriptions and titles to Discord limits", () => {
  const release = sampleRelease({
    name: "K".repeat(300),
    body: "B".repeat(5000),
  });
  const embed = buildReleaseEmbed(release, "v0.37.3");
  assert.ok(embed.description.length <= 4096);
  assert.ok(embed.description.includes(release.html_url));
  assert.ok(embed.title.length <= 256);
});

test("detects an existing announcement by its footer marker", () => {
  const messages = [
    { id: "1", embeds: [{ footer: { text: announcementMarker("v0.37.2") } }] },
    { id: "2", embeds: [{ footer: { text: announcementMarker("v0.37.3") } }] },
  ];
  assert.equal(findAnnouncement(messages, "v0.37.3").id, "2");
  assert.equal(findAnnouncement(messages, "v0.37.4"), null);
  assert.equal(findAnnouncement(null, "v0.37.3"), null);
});

test("posts a stable release once and skips a duplicate run", async () => {
  const harness = createHarness();
  const first = await runAnnouncement(harness);
  assert.equal(first.result.status, "posted");
  assert.equal(first.result.messageId, "999");
  assert.equal(harness.calls.filter((call) => call.method === "POST").length, 1);

  const duplicate = createHarness({
    messages: [
      {
        id: "999",
        embeds: [{ footer: { text: announcementMarker("v0.37.3") } }],
      },
    ],
  });
  const second = await runAnnouncement(duplicate);
  assert.equal(second.result.status, "skipped");
  assert.equal(second.result.reason, "already-announced");
  assert.equal(duplicate.calls.filter((call) => call.method === "POST").length, 0);
});

test("skips a deleted, draft or pre-release release", async () => {
  for (const [release, reason] of [
    [null, "missing"],
    [sampleRelease({ draft: true }), "draft"],
    [sampleRelease({ prerelease: true }), "prerelease"],
  ]) {
    const harness = createHarness({ release });
    const { result } = await runAnnouncement(harness);
    assert.equal(result.status, "skipped");
    assert.equal(result.reason, reason);
    assert.equal(
      harness.calls.filter((call) => call.host === "discord.test").length,
      0,
    );
  }
});

test("crossposts when the target channel is an announcement channel", async () => {
  const announcement = createHarness({ channelType: 5 });
  await runAnnouncement(announcement);
  assert.equal(
    announcement.calls.filter((call) => call.path.endsWith("/crosspost")).length,
    1,
  );

  const text = createHarness({ channelType: 0 });
  await runAnnouncement(text);
  assert.equal(
    text.calls.filter((call) => call.path.endsWith("/crosspost")).length,
    0,
  );
});
