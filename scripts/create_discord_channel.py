#!/usr/bin/env python3
"""Create a Discord channel for the guild that Charlie is already in."""
import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

CONFIG_PATH = Path.home() / ".openclaw" / "openclaw.json"


def load_token_and_guild(guild_id):
    config = json.loads(CONFIG_PATH.read_text())
    discord_cfg = config.get("channels", {}).get("discord", {})
    token = discord_cfg.get("token")
    if not token:
        raise RuntimeError("Discord token not configured in ~/.openclaw/openclaw.json")
    available_guilds = discord_cfg.get("guilds", {})
    if guild_id:
        if guild_id not in available_guilds:
            raise RuntimeError(f"Guild {guild_id} is not configured in openclaw.json")
        return token, guild_id
    if available_guilds:
        return token, next(iter(available_guilds))
    raise RuntimeError("No guild configured in openclaw.json")


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a Discord channel via the bot configured for OpenClaw.")
    parser.add_argument("name", help="Channel name (e.g., 'mission-readouts')")
    parser.add_argument("--type", type=int, default=0, help="Discord channel type (0=text, 2=voice).")
    parser.add_argument("--topic", help="Optional topic/description for text channels.")
    parser.add_argument("--guild", help="Guild ID to target (defaults to first configured guild).")
    parser.add_argument("--parent", help="Parent category ID to place the channel under.")
    parser.add_argument("--permission-overwrite", action="append", default=[],
                        help="Permission overwrite JSON string (can be repeated). Example: '{\"id\":\"role-id\",\"type\":0,\"allow\":\"1024\"}'")
    args = parser.parse_args()

    token, guild_id = load_token_and_guild(args.guild)
    body = {
        "name": args.name,
        "type": args.type,
    }
    if args.topic:
        body["topic"] = args.topic
    if args.parent:
        body["parent_id"] = args.parent
    if args.permission_overwrite:
        body["permission_overwrites"] = [json.loads(entry) for entry in args.permission_overwrite]

    url = f"https://discord.com/api/v10/guilds/{guild_id}/channels"
    headers = {
        "Authorization": f"Bot {token}",
        "Content-Type": "application/json",
        "User-Agent": "Idris/1.0"
    }

    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req) as response:
            resp_body = json.loads(response.read().decode())
            print("Channel created:", resp_body.get("id"))
            print(json.dumps(resp_body, indent=2))
            return 0
    except urllib.error.HTTPError as exc:
        message = exc.read().decode().strip()
        print("Discord API error", exc.code, message, file=sys.stderr)
        return 1
    except urllib.error.URLError as exc:
        print("Network error:", exc.reason, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
