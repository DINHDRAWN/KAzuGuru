import type { ServerResponse } from 'node:http';

/**
 * Tells open apps that something changed, so they fetch it at once (sync rule 3).
 * Each open app keeps one server-sent-events connection.
 */
export class ChangeHub {
  private readonly listeners = new Map<string, Set<ServerResponse>>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor() {
    // Comments keep the connection open through proxies such as Tailscale Serve.
    this.heartbeat = setInterval(() => this.writeAll(': still here\n\n'), 25_000);
    this.heartbeat.unref();
  }

  add(userId: string, response: ServerResponse): void {
    const set = this.listeners.get(userId) ?? new Set();
    set.add(response);
    this.listeners.set(userId, set);
    response.on('close', () => {
      set.delete(response);
      if (set.size === 0) this.listeners.delete(userId);
    });
  }

  /** Something changed for this account; null means for everyone (server events before an account). */
  notify(userId: string | null): void {
    const message = 'event: change\ndata: {}\n\n';
    if (userId === null) return this.writeAll(message);
    for (const response of this.listeners.get(userId) ?? []) response.write(message);
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const set of this.listeners.values()) for (const response of set) response.end();
    this.listeners.clear();
  }

  private writeAll(message: string) {
    for (const set of this.listeners.values()) for (const response of set) response.write(message);
  }
}
