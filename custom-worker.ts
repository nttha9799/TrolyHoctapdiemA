// @ts-expect-error `.open-next/worker.js` is generated at build time by @opennextjs/cloudflare
import handler from "./.open-next/worker.js";

interface WorkerEnv {
  CRON_SECRET?: string;
  [key: string]: unknown;
}

const worker = {
  fetch: handler.fetch,
  async scheduled(
    _controller: { cron: string; scheduledTime: number },
    env: WorkerEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ) {
    const headers = new Headers();
    if (env.CRON_SECRET) {
      headers.set("authorization", `Bearer ${env.CRON_SECRET}`);
    }
    const cronRequest = new Request(
      "https://h-study.internal/api/cron/daily-notify",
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
              `[H-Study Cron] /api/cron/daily-notify failed (${res.status}): ${text}`
            );
          } else {
            console.log(
              `[H-Study Cron] daily-notify completed (${res.status})`
            );
          }
        }
      )
    );
  },
};

export default worker;
