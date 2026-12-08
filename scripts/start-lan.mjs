import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const isDev = process.argv.includes("--dev");

if (isDev) {
  const publicDir = path.join(process.cwd(), "public");
  fs.mkdirSync(publicDir, { recursive: true });
  for (const file of fs.readdirSync(publicDir)) {
    if (file === "sw.js.map" || /^swe-worker-.*\.js$/i.test(file)) {
      try {
        fs.unlinkSync(path.join(publicDir, file));
      } catch {
        // Ignore file unlink errors
      }
    }
  }
  const devKillSw = `// Development kill-switch Service Worker (replaced by Serwist on production build)
self.addEventListener("install", () => {
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
      const windowClients = await self.clients.matchAll({ type: "window" });
      for (const client of windowClients) {
        if ("navigate" in client && typeof client.navigate === "function") {
          await client.navigate(client.url).catch(() => undefined);
        }
      }
    })()
  );
});
`;
  fs.writeFileSync(path.join(publicDir, "sw.js"), devKillSw, "utf8");
}
const mode = isDev ? "dev" : "start";
const port = process.env.PORT?.trim() || "3000";

function pickPrimaryLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const [ifaceName, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue;

      let score = 0;
      if (/wi-?fi|wlan|wireless/i.test(ifaceName)) score += 30;
      else if (/ethernet|eth/i.test(ifaceName)) score += 20;
      if (/vethernet|wsl|docker|hyper-v|vmware|virtualbox|loopback/i.test(ifaceName)) {
        score -= 50;
      }
      if (entry.address.startsWith("192.168.")) score += 10;
      else if (entry.address.startsWith("10.")) score += 5;

      candidates.push({ ifaceName, address: entry.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.address ?? "127.0.0.1";
}

const lanIp = pickPrimaryLanIp();
const hostName = os.hostname();
const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

console.log("");
console.log("==============================================================");
console.log(` H-Study LAN Server (${isDev ? "Development" : "Production"})`);
console.log("==============================================================");
console.log(` - Trên máy này (Local):     http://localhost:${port}`);
console.log(` - Domain cùng Wi-Fi (DNS):  http://h-study.${lanIp}.nip.io:${port}`);
console.log(` - Domain mDNS (iPad/iOS):   http://${hostName}.local:${port}`);
console.log(` - IP trực tiếp cùng Wi-Fi:  http://${lanIp}:${port}`);
console.log("==============================================================");
console.log("");

const child = spawn(process.execPath, [nextBin, mode, "-H", "0.0.0.0", "-p", port], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE ?? "true",
  },
});

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on("SIGINT", () => forwardSignal("SIGINT"));
process.on("SIGTERM", () => forwardSignal("SIGTERM"));

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
