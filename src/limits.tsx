import { useState } from "react";
import { Gauge } from "lucide-react";
import { Input } from "./arc/input/input";
import { Button } from "./arc/button/button";
import type { Review } from "./client";

export type LimitChange =
  | { scope: "room"; limit: number }
  | { scope: "user"; user: string; limit: number }
  | { scope: "inherit"; user: string };

type Target = { user: string; name: string };
const validLimit = (v: string) => /^\d+$/.test(v) && Number(v) <= 1000000;
const count = (n: number) => (n ? n + " 条" : "不限");

export function Limits({
  review,
  target,
  save,
}: {
  review: Review;
  target?: Target;
  save: (change: LimitChange) => Promise<boolean>;
}) {
  const [room, setRoom] = useState(String(review.dailyLimit));
  const [uid, setUid] = useState(target?.user ?? "");
  const selected = review.overrides.find((o) => o.user === uid);
  const [amount, setAmount] = useState(String(selected?.limit ?? ""));
  const [busy, setBusy] = useState(false);
  const canSave = validLimit(amount) && /^[1-9]\d{0,19}$/.test(uid);
  const name = selected?.name || (uid === target?.user ? target?.name : "");
  function select(value: string) {
    setUid(value);
    setAmount(
      String(review.overrides.find((o) => o.user === value)?.limit ?? ""),
    );
  }
  async function submit(change: LimitChange) {
    if (busy) return;
    setBusy(true);
    try {
      if ((await save(change)) && change.scope !== "room") select("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="limits" aria-label="每日发言上限">
      <h3>
        <Gauge size={17} />
        每日发言上限
      </h3>
      <p>每人每天单独计数，管理员也适用。北京时间 00:00 重置，0 表示不限。</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (validLimit(room))
            void submit({ scope: "room", limit: Number(room) });
        }}
      >
        <Input
          label="全群默认上限"
          type="text"
          inputMode="numeric"
          maxLength={7}
          required
          value={room}
          onChange={(e) => setRoom(e.target.value)}
          disabled={busy}
        />
        <Button
          type="submit"
          disabled={
            busy || !validLimit(room) || Number(room) === review.dailyLimit
          }
        >
          保存默认上限
        </Button>
      </form>
      <div className="limit-heading">单独设置</div>
      <p>个人上限优先。可从消息菜单选人，或输入 WordPress 用户 ID。</p>
      <form
        className="personal"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave)
            void submit({ scope: "user", user: uid, limit: Number(amount) });
        }}
      >
        <Input
          label="用户 UID"
          inputMode="numeric"
          maxLength={20}
          placeholder="输入 UID"
          value={uid}
          onChange={(e) => select(e.target.value.trim())}
          disabled={busy}
        />
        <Input
          label="个人每日上限"
          inputMode="numeric"
          maxLength={7}
          placeholder="条 / 天"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          disabled={busy}
        />
        <Button type="submit" variant="secondary" disabled={busy || !canSave}>
          保存个人上限
        </Button>
      </form>
      {name && (
        <p>
          当前用户　{name} · #{uid}
        </p>
      )}
      {((room && !validLimit(room)) || (amount && !validLimit(amount))) && (
        <p role="alert">请输入 0 至 1,000,000 之间的整数。</p>
      )}
      {review.overrides.map((o) => (
        <div className="override" key={o.user}>
          <div>
            <strong>
              {o.name || "用户"} · #{o.user}
            </strong>
            <small>
              今日已发 {o.used} 条 · 上限{count(o.limit)}
            </small>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => select(o.user)}
          >
            编辑
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => submit({ scope: "inherit", user: o.user })}
          >
            恢复默认
          </Button>
        </div>
      ))}
    </section>
  );
}
