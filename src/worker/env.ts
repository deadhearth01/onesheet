/** Values from .env.local. Optional on purpose: the app starts without them and says what is missing. */
interface LocalSettings {
  SITE_URL?: string;
  STUDIO_PASSCODE?: string;
  TELEGRAM_BOT_TOKEN?: string;
  EXPERIENTIAL_API_KEY?: string;
  EXPERIENTIAL_MODEL?: string;
  CLOUDFLARE_MODEL?: string;
  MONID_API_KEY?: string;
}

export type Bindings = Cloudflare.Env & LocalSettings;

export function siteUrl(env: Bindings): string {
  return (env.SITE_URL ?? "http://localhost:5173").replace(/\/+$/, "");
}

export function logEvent(event: string, details: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, ...details }));
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
