import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const site = process.env.WP_ORIGIN;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-sandbox"],
});
const errors = [];
async function screenshot(page, name) {
  await page.screenshot({ path: "output/playwright/" + name + ".png" });
}
async function login(name, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    colorScheme: width < 600 ? "dark" : "light",
  });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(page.url().split("?")[0], err.stack);
  });
  await page.goto(site + "/wp-login.php");
  await page.fill("#user_login", name);
  await page.fill("#user_pass", process.env.TEST_PASSWORD);
  await Promise.all([
    page.waitForURL("**/wp-admin/**"),
    page.click("#wp-submit"),
  ]);
  if (name === "member") {
    await page.locator("#your-profile").waitFor({ state: "attached" });
  }
  // WordPress registers beforeunload before its jQuery ready callback sets $form.
  await page.evaluate(
    () => new Promise((resolve) => window.jQuery(() => resolve(true))),
  );
  assert.equal(
    await page
      .locator('[data-wp-chat],script[src*="/centrifugo-wordpress/"]')
      .count(),
    0,
  );
  await page.goto(site + "/");
  await page.getByText("已连接", { exact: true }).waitFor();
  return page;
}
try {
  const guest = await browser.newPage();
  await guest.goto(site);
  await guest.getByText("登录后进入交流群").waitFor({ timeout: 10000 });
  assert.equal(await guest.locator("[data-wp-chat]").count(), 0);
  const tokenUrl = site + "/?rest_route=/centrifugo/v1/token";
  const noAuth = await guest.request.post(tokenUrl);
  assert([401, 403].includes(noAuth.status()));
  const admin = await login("moderator", 1180, 980);
  const user = await login("member", 390, 844);
  const noNonce = await user.request.post(tokenUrl);
  assert([401, 403].includes(noNonce.status()));
  const input = user.getByRole("textbox", { name: "发送消息" });
  await input.fill("有人在吗？");
  await user.getByRole("button", { name: "表情", exact: true }).click();
  await user.getByRole("button", { name: "😀", exact: true }).click();
  await user.getByRole("button", { name: "发送", exact: true }).click();
  await admin.getByText("有人在吗？😀", { exact: true }).waitFor();
  await admin.getByRole("button", { name: "消息操作" }).first().click();
  await admin.getByRole("button", { name: "回复", exact: true }).click();
  await admin
    .getByRole("textbox", { name: "发送消息" })
    .fill("在的，欢迎加入！");
  await admin.getByRole("button", { name: "发送", exact: true }).click();
  await user.getByText("在的，欢迎加入！", { exact: false }).first().waitFor();
  await user.reload();
  await user.getByText("有人在吗？😀", { exact: true }).first().waitFor();
  assert.equal(await user.locator("input[type=file]").count(), 0);
  assert.equal(await user.getByRole("button", { name: "群管理" }).count(), 0);
  for (const [page, name] of [
    [admin, "desktop"],
    [user, "mobile"],
  ]) {
    await page.locator(".panel").scrollIntoViewIfNeeded();
    await page
      .locator(".panel")
      .screenshot({ path: "output/playwright/" + name + ".png" });
    assert(
      await page
        .locator(".panel")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
  }
  await admin.getByRole("button", { name: "群管理" }).click();
  await admin.getByRole("button", { name: "开启全员禁言" }).click();
  await user.getByText(/已连接 · 全员禁言/).waitFor();
  assert(await input.isDisabled());
  await admin.getByRole("button", { name: "解除全员禁言" }).click();
  await user.getByText("已连接", { exact: true }).waitFor();
  await admin.getByRole("button", { name: "返回聊天" }).click();
  await admin.getByRole("button", { name: "消息操作" }).first().click();
  await admin.getByRole("button", { name: "置顶", exact: true }).click();
  await user.locator(".pin").waitFor();
  await user.goto(site + "/?s=room");
  await user.getByRole("button", { name: "交流群" }).click();
  await user.getByText("有人在吗？😀", { exact: true }).first().waitFor();
  await screenshot(user, "drawer");
  await user.getByRole("button", { name: "关闭", exact: true }).click();
  await user.getByRole("button", { name: "交流群" }).click();
  await user.getByText("已连接", { exact: true }).waitFor();
  await admin.getByRole("button", { name: "消息操作" }).first().click();
  await admin.getByRole("button", { name: "封禁", exact: true }).click();
  await user.getByText("登录失效或已被封禁").first().waitFor();
  assert.equal(await user.locator(".bubble").count(), 0);
  await admin.getByRole("button", { name: "群管理" }).click();
  await admin.getByRole("button", { name: "解除", exact: true }).click();
  await user.goto(site + "/");
  await user.getByText("有人在吗？😀", { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Guest, two WP sessions, emoji, reply, history, moderation, mobile drawer, ban and restore passed",
  );
} catch (error) {
  for (const [i, c] of browser.contexts().entries())
    for (const page of c.pages()) {
      console.log(
        "page",
        page.url().split("?")[0],
        (await page.locator("body").innerText()).slice(0, 300),
      );
      await screenshot(page, "failure-" + i);
    }
  throw error;
} finally {
  await browser.close();
}
