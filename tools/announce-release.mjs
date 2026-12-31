#!/usr/bin/env node
// Announce a stable GitHub release to Discord. The workflow waits for the
// release to settle, then this script re-checks the release state, skips an
// already announced tag, and posts the fresh release notes as an embed.
import path from "node:path";
import { fileURLToPath } from "node:url";

const DISCORD_API_BASE = "https://discord.com/api/v10";
const GITHUB_API_BASE = "https://api.github.com";
const EMBED_DESCRIPTION_LIMIT = 4096;
const EMBED_TITLE_LIMIT = 256;
const EMBED_COLOR = 0x5865f2;
const HISTORY_PAGE_SIZE = 100;
const HISTORY_MAX_PAGES = 10;
const MAX_RATE_LIMIT_RETRIES = 4;
const USER_AGENT = "khaoyu-board-release-announcer";
const GUILD_ANNOUNCEMENT_CHANNEL = 5;

const defaultSleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function baseUrl(url) {
  return url.replace(/\/$/, "");
}

export function announcementMarker(tag) {
  return `Release ${tag}`;
}

export function classifyRelease(release) {
  if (!release) return "missing";
  if (release.draft) return "draft";
  if (release.prerelease) return "prerelease";
  return "stable";
}

export function buildReleaseEmbed(release, tag) {
  const url = release.html_url;
  const title = (release.name || `Khaoyu Board ${tag.replace(/^v/i, "")}`).slice(0, EMBED_TITLE_LIMIT);
  let description = String(release.body || "").trim() || "See the release page for the full notes.";
  if (description.length > EMBED_DESCRIPTION_LIMIT) {
    const suffix = `\n\n… [Read the full release notes](${url})`;
    const limit = EMBED_DESCRIPTION_LIMIT - suffix.length;
    let cut = description.slice(0, limit);
    const lastBreak = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(" "));
    if (lastBreak > limit * 0.5) cut = cut.slice(0, lastBreak);
    description = `${cut.trimEnd()}${suffix}`;
  }
  return {
    title,
    url,
    description,
    color: EMBED_COLOR,
    footer: { text: announcementMarker(tag) },
    timestamp: release.published_at || release.created_at,
  };
}

export function findAnnouncement(messages, tag) {
  const marker = announcementMarker(tag);
  if (!Array.isArray(messages)) return null;
  return (
    messages.find((message) =>
      (message.embeds || []).some((embed) => embed?.footer?.text === marker),
    ) || null
  );
}

function discordHeaders(botToken, json = false) {
  const headers = {
    Authorization: `Bot ${botToken}`,
    "User-Agent": USER_AGENT,
  };
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

async function discordRequest(url, options, { fetchImpl = fetch, sleep = defaultSleep } = {}) {
  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    const response = await fetchImpl(url, options);
    if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
      let retryAfter = 1;
      try {
        const body = await response.json();
        if (Number(body?.retry_after) > 0) retryAfter = Number(body.retry_after);
      } catch {
        // Keep the fallback delay when the body is not JSON.
      }
      await sleep(retryAfter * 1000 + 250);
      continue;
    }
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Discord request failed (${response.status}): ${text.slice(0, 300)}`);
    }
    if (response.status === 204) return null;
    return response.json();
  }
  throw new Error("Discord request failed after rate-limit retries");
}

export async function fetchRelease({
  repository,
  tag,
  githubToken,
  fetchImpl = fetch,
  apiBase = GITHUB_API_BASE,
}) {
  const url = `${baseUrl(apiBase)}/repos/${repository}/releases/tags/${encodeURIComponent(tag)}`;
  const response = await fetchImpl(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${githubToken}`,
      "User-Agent": USER_AGENT,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`GitHub release lookup failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return response.json();
}

export async function findExistingAnnouncement({
  channelId,
  botToken,
  tag,
  fetchImpl = fetch,
  sleep = defaultSleep,
  apiBase = DISCORD_API_BASE,
}) {
  const base = baseUrl(apiBase);
  let before = null;
  for (let page = 0; page < HISTORY_MAX_PAGES; page++) {
    const query = new URLSearchParams({ limit: String(HISTORY_PAGE_SIZE) });
    if (before) query.set("before", before);
    const messages = await discordRequest(
      `${base}/channels/${channelId}/messages?${query}`,
      { headers: discordHeaders(botToken) },
      { fetchImpl, sleep },
    );
    const found = findAnnouncement(messages, tag);
    if (found) return found;
    if (!Array.isArray(messages) || messages.length < HISTORY_PAGE_SIZE) return null;
    before = messages[messages.length - 1].id;
    if (!before) return null;
  }
  return null;
}

export async function postAnnouncement({
  channelId,
  botToken,
  embed,
  fetchImpl = fetch,
  sleep = defaultSleep,
  apiBase = DISCORD_API_BASE,
}) {
  return discordRequest(
    `${baseUrl(apiBase)}/channels/${channelId}/messages`,
    {
      method: "POST",
      headers: discordHeaders(botToken, true),
      body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }),
    },
    { fetchImpl, sleep },
  );
}

export async function crosspostIfAnnouncementChannel({
  channelId,
  messageId,
  botToken,
  fetchImpl = fetch,
  sleep = defaultSleep,
  apiBase = DISCORD_API_BASE,
  log = console.log,
}) {
  const base = baseUrl(apiBase);
  const channel = await discordRequest(
    `${base}/channels/${channelId}`,
    { headers: discordHeaders(botToken) },
    { fetchImpl, sleep },
  );
  if (!channel || channel.type !== GUILD_ANNOUNCEMENT_CHANNEL) return false;
  try {
    await discordRequest(
      `${base}/channels/${channelId}/messages/${messageId}/crosspost`,
      { method: "POST", headers: discordHeaders(botToken) },
      { fetchImpl, sleep },
    );
    log(`Crossposted announcement ${messageId} to servers following the announcement channel.`);
    return true;
  } catch (error) {
    log(`Warning: announcement was posted, but crosspost failed: ${error.message}`);
    return false;
  }
}

export async function announceRelease({
  repository,
  tag,
  githubToken,
  botToken,
  channelId,
  fetchImpl = fetch,
  sleep = defaultSleep,
  log = console.log,
  githubApiBase = GITHUB_API_BASE,
  discordApiBase = DISCORD_API_BASE,
}) {
  const release = await fetchRelease({
    repository,
    tag,
    githubToken,
    fetchImpl,
    apiBase: githubApiBase,
  });
  const state = classifyRelease(release);
  if (state !== "stable") {
    const reason =
      state === "missing"
        ? `Release ${tag} no longer exists (deleted or unpublished); skipping announcement.`
        : `Release ${tag} is currently ${state}; skipping announcement.`;
    log(reason);
    return { status: "skipped", reason: state };
  }
  const existing = await findExistingAnnouncement({
    channelId,
    botToken,
    tag,
    fetchImpl,
    sleep,
    apiBase: discordApiBase,
  });
  if (existing) {
    log(`Release ${tag} is already announced (message ${existing.id}); skipping duplicate.`);
    return { status: "skipped", reason: "already-announced", messageId: existing.id };
  }
  const embed = buildReleaseEmbed(release, tag);
  const message = await postAnnouncement({
    channelId,
    botToken,
    embed,
    fetchImpl,
    sleep,
    apiBase: discordApiBase,
  });
  log(`Posted release announcement for ${tag} as message ${message.id}.`);
  await crosspostIfAnnouncementChannel({
    channelId,
    messageId: message.id,
    botToken,
    fetchImpl,
    sleep,
    apiBase: discordApiBase,
    log,
  });
  return { status: "posted", messageId: message.id, release };
}

async function main() {
  const required = {
    GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
    RELEASE_TAG: process.env.RELEASE_TAG,
    GH_TOKEN: process.env.GH_TOKEN || process.env.GITHUB_TOKEN,
    DISCORD_BOT_TOKEN: process.env.DISCORD_BOT_TOKEN,
    DISCORD_RELEASE_CHANNEL_ID: process.env.DISCORD_RELEASE_CHANNEL_ID,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missing.length) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    process.exitCode = 1;
    return;
  }
  await announceRelease({
    repository: required.GITHUB_REPOSITORY,
    tag: required.RELEASE_TAG,
    githubToken: required.GH_TOKEN,
    botToken: required.DISCORD_BOT_TOKEN,
    channelId: required.DISCORD_RELEASE_CHANNEL_ID,
  });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
