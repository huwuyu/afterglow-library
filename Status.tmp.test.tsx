import { expect, open, test } from "nsh/test";
test("status remains switchable after saving watched", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:你的批注", { timeout: 20000 });
  await app.press("text:已看");
  await app.press("text:保存修改");
  await new Promise((r) => setTimeout(r, 800));
  expect(app.texts().filter((x) => x === "想看").length).toBeGreaterThan(0);
  expect(app.texts().filter((x) => x === "进行中").length).toBeGreaterThan(0);
});
