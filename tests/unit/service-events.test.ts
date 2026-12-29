import { afterEach, describe, expect, test } from "bun:test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createServiceEventEmitter } from "../../src/service/events.ts";

const servers: Array<() => void> = [];

afterEach(() => {
  for (const close of servers.splice(0)) close();
});

describe("service events", () => {
  test("is a no-op without the host callback environment", () => {
    const emit = createServiceEventEmitter({});
    expect(() => emit("snapshot")).not.toThrow();
  });

  test("posts panels.emit to the host callback listener with the service token", async () => {
    const received: Array<{ url: string; authorization?: string; body: unknown }> = [];
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        received.push({
          url: request.url ?? "",
          authorization: request.headers.authorization,
          body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
        });
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ result: { delivered: true } }));
      });
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
    });
    servers.push(() => server.close());

    const emit = createServiceEventEmitter({
      OPENCHAMBER_HOST_CALLBACK_URL: `http://127.0.0.1:${port}`,
      OPENCHAMBER_SERVICE_TOKEN: "service-token",
    });
    emit("settings");

    for (let attempt = 0; attempt < 50 && received.length === 0; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(received).toEqual([
      {
        url: "/service/call",
        authorization: "Bearer service-token",
        body: { method: "panels.emit", input: { topic: "settings" } },
      },
    ]);
  });

  test("stays quiet when the host refuses an emit", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(500, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: { code: "SERVICE_FAILED", message: "No open frame." } }));
    });
    const port = await new Promise<number>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
    });
    servers.push(() => server.close());

    const emit = createServiceEventEmitter({
      OPENCHAMBER_HOST_CALLBACK_URL: `http://127.0.0.1:${port}`,
      OPENCHAMBER_SERVICE_TOKEN: "service-token",
    });
    expect(() => emit("snapshot")).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
});
