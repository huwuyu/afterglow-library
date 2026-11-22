import { expect, open, test } from "nsh/test";

test("boots the library from the local API", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:全部藏品", { timeout: 20000 });
  expect(app.texts()).toContain("图书馆");
  expect(app.texts()).toContain("拾光");
  expect(app.texts()).toContain("全部藏品");
});

test("opens a work and shows the personal margin", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:全部藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:你的批注", { timeout: 10000 });
  expect(app.texts()).toContain("你的评分");
  expect(app.texts()).toContain("保存批注");
});

test("explores series and the taste portrait", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:全部藏品", { timeout: 20000 });
  await app.press("系列");
  await app.waitFor("text:故事从来不止一部。", { timeout: 10000 });
  expect(app.texts()).toContain("季播剧集");
  await app.press("发现");
  await app.waitFor("text:你不是一份口味清单。", { timeout: 10000 });
  await app.waitFor("text:CURATED FOR YOU", { timeout: 20000 });
  expect(app.texts()).toContain("暗房诗人");
});

test("opens the Douban connection screen", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:全部藏品", { timeout: 20000 });
  await app.press("豆瓣已连接");
  await app.waitFor("text:豆瓣已连接", { timeout: 10000 });
  expect(app.texts()).toContain("当前账户");
  expect(app.texts()).toContain("豆瓣已连接");
  expect(app.texts().filter((t) => t === "豆瓣导入").length).toBe(0);
  expect(app.texts()).toContain("HOW TO GET THE COOKIE");
});
