# Discord release announcements

The workflow in `.github/workflows/discord-release-announce.yml` announces stable releases in the
`#releases` channel of the Khaoyu Studio Discord server. It runs from the default branch (`stable`).

## Behaviour

- A `published` or `released` release event starts the workflow. A draft is ignored until it is
  published, and a release created as a pre-release is skipped at publication; promoting it to a
  stable release fires `released`.
- The job waits 30 minutes before looking the release up again. The announcement is skipped when the
  release no longer exists, was moved back to a draft, or is still a pre-release. This gives the
  maintainer time to fix the notes, delete a broken release, or change its status before anything is
  posted.
- The embed uses the release look-up from the end of the wait, so notes edited during those 30
  minutes are included. Discord embeds allow 4096 characters of description; longer notes end with a
  link to the full release page.
- Before posting, the bot scans the latest 1,000 messages in the channel for an embed footer
  `Release <tag>`. A manual dispatch or a workflow re-run is therefore safe: the tag is not announced
  twice while the earlier message is in that window.
- On an Announcement channel the new message is crossposted to servers that follow the channel, so
  followers receive the release automatically. A crosspost failure is logged as a warning while the
  announcement itself stays posted.
- `workflow_dispatch` accepts `tag` and `settle_minutes` for a manual backfill or a test. Release
  events always use 30 minutes.

## Bot setup

1. Open the [Discord Developer Portal](https://discord.com/developers/applications), create an
   application for the release bot, and open **Bot**. Copy the bot token; it is the
   `DISCORD_BOT_TOKEN` secret. Never commit it.
2. Open **OAuth2 > URL Generator**. Select the `bot` scope and the permissions **View Channels**,
   **Send Messages**, **Embed Links** and **Read Message History**. Open the generated URL and add
   the bot to the Khaoyu Studio server.
3. Turn on **User Settings > Advanced > Developer Mode**, right-click the `#releases` channel and
   select **Copy Channel ID**. It is the `DISCORD_RELEASE_CHANNEL_ID` secret.
4. The workflow runs in the `BOT_DISCORD` GitHub environment. Add both secrets under
   **Settings > Environments > BOT_DISCORD > Environment secrets**, or run:

   ```bash
   gh secret set DISCORD_BOT_TOKEN --repo dezuhan/khaoyu-board --env BOT_DISCORD
   gh secret set DISCORD_RELEASE_CHANNEL_ID --repo dezuhan/khaoyu-board --env BOT_DISCORD
   ```

   Repository secrets under **Settings > Secrets and variables > Actions** work as well. The
   workflow needs both secrets before the next release.

If the bot token is ever exposed, reset it in the Developer Portal and update the
`DISCORD_BOT_TOKEN` secret.

## Manual test or backfill

After the workflow is on `stable`, a published release can be announced manually:

```bash
gh workflow run discord-release-announce.yml --repo dezuhan/khaoyu-board \
  -f tag=v0.37.3 -f settle_minutes=0
```

Keep `settle_minutes` at its default of `30` for a real release. Use `0` only to test the channel or
to re-post after the previous Discord message was removed.
