import { Centrifuge, UnauthorizedError } from "centrifuge";

export type Config = {
  endpoint: string;
  nonce: string;
  server: string;
  css: string;
  drawer: boolean;
};
export type Message = {
  id: number;
  user: string;
  name: string;
  badge: string;
  sent: string;
  text: string;
  reply: number;
};
export type Room = {
  messages: Message[];
  locked: boolean;
  muted: boolean;
  pins: Message[];
};
export type Review = {
  reports: Message[];
  users: { user: string; name: string; banned: boolean }[];
};
export type Event = { message?: Message; removed?: number; sync?: boolean };
type Ticket = { token: string; user: string; admin: boolean };

const errors: Record<string, string> = {
  locked: "全员禁言中",
  muted: "你暂时无法发言",
  invalid: "请输入 1 至 500 个字符，最多 13 行",
  slow: "发送太快了，请稍后再试",
  missing: "这条消息已失效",
  forbidden: "操作权限不足",
};

export class Client {
  private ticket?: Ticket;
  private refreshing?: Promise<string>;
  private freshUntil = 0;
  private nonce: string;
  readonly socket: Centrifuge;
  get user() {
    return this.ticket?.user;
  }
  get admin() {
    return this.ticket?.admin === true;
  }

  constructor(
    private config: Config,
    private revoke: () => void,
  ) {
    this.nonce = config.nonce;
    const endpoint =
      config.server.replace(/^http/, "ws") + "/connection/websocket";
    this.socket = new Centrifuge(endpoint, {
      getToken: () => this.token(true),
    });
  }

  private reject(): never {
    this.ticket = undefined;
    this.revoke();
    throw new UnauthorizedError("登录失效");
  }

  private async issue() {
    const res = await fetch(this.config.endpoint, {
      method: "POST",
      headers: { "X-WP-Nonce": this.nonce },
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401 || res.status === 403) return this.reject();
    if (!res.ok) throw new Error("暂时无法验证登录状态");
    this.nonce = res.headers.get("X-WP-Nonce") || this.nonce;
    const ticket: Ticket = await res.json();
    if (
      !ticket.token ||
      !ticket.user ||
      (this.ticket && this.ticket.user !== ticket.user)
    )
      return this.reject();
    this.ticket = ticket;
    this.freshUntil = Date.now() + 90000;
    return ticket.token;
  }

  private token(force = false) {
    if (!force && this.ticket && this.freshUntil > Date.now())
      return Promise.resolve(this.ticket.token);
    return (this.refreshing ??= this.issue().finally(() => {
      this.refreshing = undefined;
    }));
  }

  async api<T>(route: string, data?: unknown, retry = true): Promise<T> {
    const token = await this.token();
    const res = await fetch(this.config.server + "/v1/" + route, {
      method: data ? "POST" : "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        ...(data ? { "Content-Type": "application/json" } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 401 && retry) {
      await this.token(true);
      return this.api(route, data, false);
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if (res.status === 401 || (res.status === 403 && !err.error))
        return this.reject();
      throw new Error(errors[err.error] || "服务暂时不可用，请重试");
    }
    return res.json();
  }
}
