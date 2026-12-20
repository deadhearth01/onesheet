import apple from "@phosphor-icons/core/assets/fill/apple-logo-fill.svg?raw";
import discord from "@phosphor-icons/core/assets/fill/discord-logo-fill.svg?raw";
import facebook from "@phosphor-icons/core/assets/fill/facebook-logo-fill.svg?raw";
import instagram from "@phosphor-icons/core/assets/fill/instagram-logo-fill.svg?raw";
import patreon from "@phosphor-icons/core/assets/fill/patreon-logo-fill.svg?raw";
import soundcloud from "@phosphor-icons/core/assets/fill/soundcloud-logo-fill.svg?raw";
import spotify from "@phosphor-icons/core/assets/fill/spotify-logo-fill.svg?raw";
import telegram from "@phosphor-icons/core/assets/fill/telegram-logo-fill.svg?raw";
import tidal from "@phosphor-icons/core/assets/fill/tidal-logo-fill.svg?raw";
import tiktok from "@phosphor-icons/core/assets/fill/tiktok-logo-fill.svg?raw";
import x from "@phosphor-icons/core/assets/fill/x-logo-fill.svg?raw";
import youtube from "@phosphor-icons/core/assets/fill/youtube-logo-fill.svg?raw";
import globe from "@phosphor-icons/core/assets/bold/globe-simple-bold.svg?raw";
import share from "@phosphor-icons/core/assets/bold/share-network-bold.svg?raw";

const BY_HOST: Record<string, string> = {
  "apple.com": apple,
  "discord.com": discord,
  "discord.gg": discord,
  "facebook.com": facebook,
  "instagram.com": instagram,
  "patreon.com": patreon,
  "soundcloud.com": soundcloud,
  "spotify.com": spotify,
  "t.me": telegram,
  "tidal.com": tidal,
  "tiktok.com": tiktok,
  "twitter.com": x,
  "x.com": x,
  "youtu.be": youtube,
  "youtube.com": youtube,
};

export const SHARE_ICON = share;

export function iconFor(url: string): string {
  const host = new URL(url).hostname.toLowerCase();
  const match = Object.keys(BY_HOST).find((known) => host === known || host.endsWith(`.${known}`));
  return (match && BY_HOST[match]) || globe;
}
