import {
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUp,
  Ellipsis,
  MessageCircle,
  MessagesSquare,
  Pin,
  Reply,
  ShieldCheck,
  Smile,
  X,
  ArrowDown,
  ArrowLeft,
  AtSign,
  Flag,
  Trash2,
  VolumeX,
  Ban,
  Gauge,
} from "lucide-react";
import "./arc/foundation.css";
import { Button } from "./arc/button/button";
import { Avatar } from "./arc/avatar/avatar";
import { Textarea } from "./arc/textarea/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  PopoverClose,
  PortalTarget,
} from "./arc/popover/popover";
import {
  Client,
  type Message,
  type Room,
  type Event,
  type Review,
  type Config,
} from "./client";
import { Limits, type LimitChange } from "./limits";
import "./chat.css";

const emoji =
  "😀 😄 😂 🥹 😍 🥰 😎 🤔 🫡 😭 😅 🫠 🤣 🥳 😮 😴 🤝 👍 👏 🙌 🫶 👀 💜 ❤️ 🔥 ✨ 🎉 🌙 🍀 🐱".split(
    " ",
  );
const clock = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const day = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });
function MenuItem({
  children,
  click,
  danger = false,
}: {
  children: ReactNode;
  click: () => void;
  danger?: boolean;
}) {
  return (
    <PopoverClose asChild>
      <Button variant="ghost" className={danger ? "red" : ""} onClick={click}>
        {children}
      </Button>
    </PopoverClose>
  );
}

function Chat({ config, close }: { config: Config; close?: () => void }) {
  const [status, setStatus] = useState("连接中");
  const [client] = useState(
    () =>
      new Client(config, () => {
        setStatus("登录失效或已被封禁");
        setRoom(null);
        setReview(null);
        client.socket.disconnect();
      }),
  );
  const [room, setRoom] = useState<Room | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [target, setTarget] = useState<Pick<Message, "user" | "name">>();
  const [text, setText] = useState("");
  const [quote, setQuote] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [more, setMore] = useState(false);
  const [older, setOlder] = useState(false);
  const [unread, setUnread] = useState(false);
  const feed = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef(true);
  const previous = useRef(0);
  const generation = useRef(0);
  const ready = status === "已连接";
  const quota = room?.quota;
  const exhausted = quota && quota.limit > 0 && quota.used >= quota.limit;
  const disabled =
    !ready ||
    !room ||
    exhausted ||
    room.muted ||
    (!client.admin && room.locked);
  const list = room?.messages ?? [];
  const pin = room?.pins[0];

  function fail(error: unknown) {
    setNotice(
      error instanceof Error && !(error instanceof TypeError)
        ? error.message
        : "网络异常，请重试",
    );
  }
  function receive(message: Message) {
    setRoom((old) =>
      old && !old.messages.some((m) => m.id === message.id)
        ? {
            ...old,
            quota:
              message.user === client.user && old.quota
                ? { ...old.quota, used: old.quota.used + 1 }
                : old.quota,
            messages: [...old.messages, message].sort((a, b) => a.id - b.id),
          }
        : old,
    );
    if (!bottom.current) setUnread(true);
  }
  useEffect(() => {
    const socket = client.socket;
    let pending: Message[] | null = null;
    let alive = true;
    let timer: number | undefined;
    async function sync() {
      const current = ++generation.current;
      pending = [];
      window.clearTimeout(timer);
      try {
        const data = await client.api<Room>("room");
        if (!alive || current !== generation.current) return;
        setRoom({ ...data, messages: data.messages.reverse() });
        setMore(data.messages.length === 60);
        setStatus("已连接");
        for (const msg of pending) receive(msg);
        pending = null;
        if (data.muted || data.quota?.limit) {
          const reset = (data.quota?.resetIn ?? 86400) * 1000;
          timer = window.setTimeout(
            sync,
            data.muted ? Math.min(15000, reset) : reset,
          );
        }
      } catch (e) {
        if (!alive || current !== generation.current || !client.user) return;
        setStatus("同步中");
        timer = window.setTimeout(sync, 4000);
      }
    }
    socket.on("connecting", () => {
      setStatus("连接中");
      generation.current++;
      clearTimeout(timer);
    });
    socket.on("connected", sync);
    socket.on("disconnected", () => {
      generation.current++;
      clearTimeout(timer);
      if (alive) {
        setRoom(null);
        setReview(null);
        setQuote(undefined);
        setStatus("登录失效或已被封禁");
      }
    });
    socket.on("publication", ({ data }: { data: Event }) => {
      if (data.message) {
        if (pending) pending.push(data.message);
        else receive(data.message);
      }
      if (data.removed)
        setQuote((old) => (old?.id === data.removed ? undefined : old));
      if (data.sync) void sync();
    });
    socket.connect();
    return () => {
      alive = false;
      clearTimeout(timer);
      generation.current++;
      socket.disconnect();
      socket.removeAllListeners();
    };
  }, [client]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3600);
    return () => clearTimeout(id);
  }, [notice]);
  useLayoutEffect(() => {
    const node = feed.current;
    if (!node) return;
    if (previous.current) {
      node.scrollTop += node.scrollHeight - previous.current;
      previous.current = 0;
    } else if (bottom.current) node.scrollTop = node.scrollHeight;
  }, [room, review, quote]);
  async function loadOlder() {
    if (!list[0] || older) return;
    const current = generation.current;
    setOlder(true);
    try {
      const data = await client.api<Room>("room?before=" + list[0].id);
      if (current !== generation.current) return;
      previous.current = feed.current?.scrollHeight ?? 0;
      setMore(data.messages.length === 60);
      setRoom(
        (old) =>
          old && {
            ...old,
            messages: [...data.messages.reverse(), ...old.messages],
          },
      );
    } catch (e) {
      fail(e);
    } finally {
      setOlder(false);
    }
  }
  async function saveLimit(change: LimitChange) {
    try {
      await client.api("limits", change);
      setReview(await client.api<Review>("moderation"));
      setNotice(
        change.scope === "inherit" ? "已恢复全群默认上限" : "发言上限已保存",
      );
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }
  async function showReview(member?: Message) {
    setTarget(member ? { user: member.user, name: member.name } : undefined);
    try {
      setReview(await client.api<Review>("moderation"));
    } catch (e) {
      fail(e);
    }
  }
  async function act(action: string, m?: Partial<Message>) {
    try {
      await client.api("action", { action, id: m?.id, user: m?.user });
      if (review) await showReview();
      setNotice(action === "report" ? "已提交举报" : "已处理");
    } catch (e) {
      fail(e);
    }
  }
  async function send() {
    if (!text.trim() || disabled || busy) return;
    setBusy(true);
    try {
      const out = await client.api<{ message: Message }>("messages", {
        text,
        reply: quote?.id,
      });
      bottom.current = true;
      setUnread(false);
      receive(out.message);
      setText("");
      setQuote(undefined);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => field.current?.focus());
    }
  }
  function insert(value: string) {
    const input = field.current;
    if (!input) return;
    const pos = input.selectionStart;
    const next = text.slice(0, pos) + value + text.slice(input.selectionEnd);
    if (Array.from(next).length > 500) return;
    setText(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(pos + value.length, pos + value.length);
    });
  }
  function menu(m: Message) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" iconOnly aria-label="消息操作">
            <Ellipsis size={16} />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="menu"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <MenuItem
            click={() => {
              setQuote(m);
              requestAnimationFrame(() => field.current?.focus());
            }}
          >
            <Reply />
            回复
          </MenuItem>
          <MenuItem click={() => insert("@" + m.name + " ")}>
            <AtSign />
            提及
          </MenuItem>
          <MenuItem click={() => act("report", m)}>
            <Flag />
            举报
          </MenuItem>
          {client.admin && (
            <>
              <MenuItem
                click={() => act(pin?.id === m.id ? "unpin" : "pin", m)}
              >
                <Pin />
                {pin?.id === m.id ? "取消置顶" : "置顶"}
              </MenuItem>
              <MenuItem click={() => showReview(m)}>
                <Gauge />
                发言上限
              </MenuItem>
              {m.user !== client.user && (
                <>
                  <MenuItem click={() => act("mute", m)}>
                    <VolumeX />
                    禁言 10 分钟
                  </MenuItem>
                  <MenuItem click={() => act("ban", m)} danger>
                    <Ban />
                    封禁
                  </MenuItem>
                </>
              )}
              <MenuItem click={() => act("delete", m)} danger>
                <Trash2 />
                撤回
              </MenuItem>
            </>
          )}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <section className="panel" aria-label="交流群">
      <header>
        {review ? (
          <Button
            variant="secondary"
            iconOnly
            aria-label="返回聊天"
            onClick={() => setReview(null)}
          >
            <ArrowLeft />
          </Button>
        ) : (
          <div className="symbol">
            <MessagesSquare size={21} />
          </div>
        )}
        <div className="title">
          <strong>{review ? "群管理" : "交流群"}</strong>
          <small>
            <i className={ready ? "live" : ""} />
            {status}
            {room?.locked ? " · 全员禁言" : ""}
          </small>
        </div>
        {client.admin && room && !review && (
          <Button
            variant="ghost"
            iconOnly
            aria-label="群管理"
            onClick={() => showReview()}
          >
            <ShieldCheck />
          </Button>
        )}
        {close && (
          <Button variant="ghost" iconOnly aria-label="关闭" onClick={close}>
            <X />
          </Button>
        )}
      </header>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {review ? (
        <div className="review">
          <Button
            variant="secondary"
            onClick={() => act(room?.locked ? "unlock" : "lock")}
          >
            {room?.locked ? "解除全员禁言" : "开启全员禁言"}
          </Button>
          <Limits review={review} target={target} save={saveLimit} />
          <h3>待处理举报 · {review.reports.length}</h3>
          {review.reports.map((m) => (
            <article key={m.id}>
              <b>
                {m.name} · #{m.user}
              </b>
              <p>{m.text}</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => act("dismiss", m)}
              >
                忽略
              </Button>{" "}
              <Button
                size="sm"
                variant="danger"
                onClick={() => act("delete", m)}
              >
                撤回
              </Button>
            </article>
          ))}
          <h3>禁言与封禁 · {review.users.length}</h3>
          {review.users.map((u) => (
            <article key={u.user}>
              {u.name} · #{u.user} · {u.banned ? "已封禁" : "禁言中"}{" "}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => act("restore", u)}
              >
                解除
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <>
          {pin && (
            <div className="pin">
              <Pin size={14} />
              <b>置顶</b>
              <span>{pin.text}</span>
            </div>
          )}
          <div
            role="log"
            aria-label="消息"
            ref={feed}
            className="feed"
            onScroll={(e) => {
              const el = e.currentTarget;
              bottom.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 50;
              if (bottom.current) setUnread(false);
            }}
          >
            {more && (
              <div className="day">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={loadOlder}
                  loading={older}
                >
                  更早的消息
                </Button>
              </div>
            )}
            {!list.length && (
              <div className="empty">
                <MessageCircle size={30} />
                {ready ? "还没有消息，打个招呼吧" : status}
              </div>
            )}
            {list.map((m, i) => {
              const date = new Date(m.sent),
                prev = list[i - 1];
              const cited = m.reply
                ? list.find((item) => item.id === m.reply)
                : undefined;
              return (
                <div key={m.id}>
                  {(!prev ||
                    date.toDateString() !==
                      new Date(prev.sent).toDateString()) && (
                    <div className="day">
                      {date.toDateString() === new Date().toDateString()
                        ? "今天"
                        : day.format(date)}
                    </div>
                  )}
                  <article
                    className={m.user === client.user ? "row mine" : "row"}
                  >
                    <Avatar size="md" name={m.name} />
                    <div className="body">
                      <div className="meta">
                        <b title={"UID " + m.user}>{m.name}</b>
                        {m.badge && <em>{m.badge}</em>}
                        <time dateTime={m.sent}>{clock.format(date)}</time>
                      </div>
                      <div className="bubble">
                        {!!m.reply && (
                          <aside>
                            {cited
                              ? cited.name + " · " + cited.text
                              : "回复 #" + m.reply}
                          </aside>
                        )}
                        {m.text}
                      </div>
                    </div>
                    {menu(m)}
                  </article>
                </div>
              );
            })}
          </div>
          {unread && (
            <div className="new">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (feed.current)
                    feed.current.scrollTop = feed.current.scrollHeight;
                  setUnread(false);
                }}
              >
                <ArrowDown size={14} />
                新消息
              </Button>
            </div>
          )}
          <footer>
            {quote && (
              <div className="quote">
                <Reply size={15} />
                <span>
                  {quote.name} · {quote.text}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  iconOnly
                  aria-label="取消回复"
                  onClick={() => setQuote(undefined)}
                >
                  <X size={15} />
                </Button>
              </div>
            )}
            {quota && quota.limit > 0 && (
              <div className="quota" role="status">
                {exhausted
                  ? "已达今日发言上限 · 北京时间零点重置"
                  : "今日还可发送 " + (quota.limit - quota.used) + " 条"}
              </div>
            )}
            <Textarea
              ref={field}
              rows={2}
              label="发送消息"
              value={text}
              disabled={disabled}
              readOnly={busy}
              placeholder={
                room?.muted
                  ? "你被暂时禁言"
                  : exhausted
                    ? "今天的发言次数已用完"
                    : disabled
                      ? "暂时无法发言"
                      : "说点什么…"
              }
              onChange={(e) =>
                setText(Array.from(e.target.value).slice(0, 500).join(""))
              }
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229 &&
                  !e.shiftKey &&
                  !matchMedia("(pointer:coarse)").matches
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <div className="tools">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    iconOnly
                    variant="ghost"
                    aria-label="表情"
                    disabled={disabled || busy}
                  >
                    <Smile />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="emoji"
                  side="top"
                  onCloseAutoFocus={(e) => e.preventDefault()}
                >
                  {emoji.map((x) => (
                    <PopoverClose asChild key={x}>
                      <Button
                        iconOnly
                        variant="ghost"
                        aria-label={x}
                        onClick={() => insert(x)}
                      >
                        {x}
                      </Button>
                    </PopoverClose>
                  ))}
                </PopoverContent>
              </Popover>
              <small>{Array.from(text).length} / 500</small>
              <Button
                size="sm"
                onClick={send}
                disabled={disabled || busy || !text.trim()}
                loading={busy}
              >
                发送
                <ArrowUp size={15} />
              </Button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}

function App({ config }: { config: Config }) {
  const [open, setOpen] = useState(!config.drawer);
  useEffect(() => {
    if (!open || !config.drawer) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setOpen(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, config.drawer]);
  if (!open)
    return (
      <div className="launcher">
        <Button size="lg" onClick={() => setOpen(true)}>
          <MessagesSquare size={18} />
          交流群
        </Button>
      </div>
    );
  return (
    <div className={config.drawer ? "floating" : "inline"}>
      <Chat
        config={config}
        close={config.drawer ? () => setOpen(false) : undefined}
      />
    </div>
  );
}

for (const host of document.querySelectorAll<HTMLElement>("[data-wp-chat]")) {
  if (host.shadowRoot) continue;
  const config: Config = JSON.parse(host.dataset.wpChat!);
  const shadow = host.attachShadow({ mode: "open" });
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = config.css;
  const theme = document.createElement("div");
  theme.className = "cw";
  theme.dataset.accent = "violet";
  const root = document.createElement("div");
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  function syncTheme() {
    const html = document.documentElement;
    const choice = html.dataset.theme || document.body.dataset.theme;
    theme.dataset.theme =
      choice === "dark" || choice === "light"
        ? choice
        : html.classList.contains("dark") ||
            document.body.classList.contains("dark") ||
            scheme.matches
          ? "dark"
          : "light";
  }
  syncTheme();
  scheme.addEventListener("change", syncTheme);
  const observer = new MutationObserver(syncTheme);
  for (const node of [document.documentElement, document.body])
    observer.observe(node, { attributeFilter: ["data-theme", "class"] });
  theme.append(root);
  link.onload = () =>
    createRoot(root).render(
      <PortalTarget.Provider value={theme}>
        <App config={config} />
      </PortalTarget.Provider>,
    );
  shadow.append(link, theme);
}
