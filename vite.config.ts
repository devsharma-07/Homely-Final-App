/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseEnv } from "node:util";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { trustSystemCertificates } from "./devCertificates.ts";

/**
 * Copies GEMINI_*, UNSPLASH_*, and VITE_SUPABASE_* settings from .env into the server's environment. Runs on
 * every scan so a newly saved key works right away. (Vite's loadEnv never
 * replaces a value that is already set, so an empty key from before would stick.)
 */
function loadLocalSecrets() {
  if (!existsSync(".env")) return;
  for (const [name, value] of Object.entries(parseEnv(readFileSync(".env", "utf8")))) {
    if (/^(GEMINI|UNSPLASH|VITE_SUPABASE)_/.test(name) && value !== undefined) process.env[name] = value;
  }
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** The API functions, served by Vercel in production and by this plugin during `npm run dev`. */
const API_FUNCTIONS = ["scan", "recipes", "nutrition", "photos", "import", "folder-picks", "meal-plan"];

/**
 * In production, Vercel runs each api/<name>.ts as a serverless function.
 * During `npm run dev` this plugin runs the same files so they work locally.
 */
function localApi(): Plugin {
  return {
    name: "homely-local-api",
    configureServer(server: ViteDevServer) {
      trustSystemCertificates();
      for (const name of API_FUNCTIONS) {
        server.middlewares.use(`/api/${name}`, async (req: IncomingMessage, res: ServerResponse) => {
          if (req.method !== "POST") {
            res.statusCode = 405;
            res.end();
            return;
          }
          loadLocalSecrets();
          const apiModule = await server.ssrLoadModule(`/api/${name}.ts`);
          const request = new Request(`http://localhost/api/${name}`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: req.headers.authorization ?? "",
              "X-Homely-Day": String(req.headers["x-homely-day"] ?? ""),
            },
            body: new Uint8Array(await readBody(req)),
          });
          const response: Response = await apiModule.POST(request);
          res.statusCode = response.status;
          res.setHeader("Content-Type", "application/json");
          res.end(await response.text());
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), localApi()],
  test: {
    environment: "jsdom",
    // Tests must never reach the real Supabase project named in .env; those that need one use src/fakeSupabase.ts.
    env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
  },
});
