# Discord Channel Utilities

## create_discord_channel.py

Use this helper when you want Charlie to create a Discord text/voice channel for you:

```bash
cd /home/zakwhich/.openclaw/workspace/scripts
./create_discord_channel.py mission-readouts --topic "Mission updates" --parent 123456789012345678
```

- Defaults to the first guild listed inside `~/.openclaw/openclaw.json`.
- `--type 0` is a text channel, `--type 2` is voice.
- Supply `--permission-overwrite` more than once to set role/user perms.
- The script reads the bot token straight from OpenClaw’s Discord config, so no extra secrets are needed.

It prints the new channel ID and the API response JSON for verification.
