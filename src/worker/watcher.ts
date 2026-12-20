import { DurableObject } from "cloudflare:workers";
import { type Bindings, errorText, logEvent } from "./env";
import { askMonid, FIRST_GLANCE, type Glance, glance } from "./watch";

/**
 * Looks at the channel every few seconds while a release waits for its upload.
 * Cloudflare's own timer can't run more than once a minute, so this one sets its own alarm, again and again,
 * and goes back to sleep when nothing is waiting.
 */
export class Watcher extends DurableObject<Bindings> {
  private isAskingMonid = false;

  async wake(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now());
  }

  override async alarm(): Promise<void> {
    const before = (await this.ctx.storage.get<Glance>("memory")) ?? FIRST_GLANCE;
    try {
      const { memory, wait, isMonidDue } = await glance(this.env, before);
      await this.ctx.storage.put("memory", memory);
      if (wait !== null) await this.ctx.storage.setAlarm(Date.now() + wait);
      // Monid can take many seconds, so it runs beside the quick looks instead of holding them up.
      if (isMonidDue && !this.isAskingMonid) this.ctx.waitUntil(this.alsoAskMonid());
    } catch (error) {
      // YouTube hiccups now and then. Give it a little longer and try again.
      logEvent("glance_failed", { error: errorText(error) });
      await this.ctx.storage.setAlarm(Date.now() + 10_000);
    }
  }

  private async alsoAskMonid(): Promise<void> {
    this.isAskingMonid = true;
    try {
      await askMonid(this.env);
    } catch (error) {
      logEvent("ask_monid_failed", { error: errorText(error) });
    } finally {
      this.isAskingMonid = false;
    }
  }
}
