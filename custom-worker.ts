// @ts-expect-error `.open-next/worker.js` is generated at build time by @opennextjs/cloudflare
import handler from "./.open-next/worker.js";

interface WorkerEnv {
  CRON_SECRET?: string;
  [key: string]: unknown;
}

const worker = {
  fetch: handler.fetch,
  async scheduled(
    controller: { cron: string; scheduledTime: number },
    env: WorkerEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ) {
    const headers = new Headers();
    if (env.CRON_SECRET) {
      headers.set("authorization", `Bearer ${env.CRON_SECRET}`);
    }
    const targetPath =
      controller.cron === "0 11 * * *"
        ? "/api/cron/daily-notify"
        : "/api/cron/schedule-reminders";

    const cronRequest = new Request(
      `https://h-study.internal${targetPath}`,
      {
        method: "GET",
        headers,
      }
    );
    ctx.waitUntil(
      Promise.resolve(handler.fetch(cronRequest, env, ctx)).then(
        async (res) => {
          if (!res.ok) {
            const text = await res.text().catch(() => "");
            console.error(
              `[H-Study Cron] ${targetPath} failed (${res.status}): ${text}`
            );
          } else {
            console.log(
              `[H-Study Cron] ${targetPath} completed (${res.status})`
            );
          }
        }
      )
    );
  },
};

export default worker;
