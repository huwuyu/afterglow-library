import { expect, open, test } from "nsh/test";

test("boots the library from the local API", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  expect(app.texts()).toContain("图书馆");
  expect(app.texts()).toContain("拾光");
  expect(app.texts()).toContain("影视藏品");
});

test("opens a work and shows the personal margin", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:你的批注", { timeout: 10000 });
  expect(app.texts()).toContain("你的评分");
  expect(app.texts()).toContain("保存修改");
  expect(app.texts()).toContain("10 分制 · 星星左半 0.5 / 右半 1 分");
});

test("explores series and the taste portrait", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("系列");
  await app.waitFor("text:故事从来不止一部。", { timeout: 10000 });
  expect(app.texts()).toContain("季播剧集");
  await app.press("发现");
  await app.waitFor("text:你不是一份口味清单。", { timeout: 10000 });
  await app.waitFor("text:YOUR ARCHETYPE", { timeout: 20000 });
  expect(app.texts()).toContain("暗房诗人");
});

test("opens Douban account management from Settings", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("设置");
  await app.waitFor("text:DOUBAN ACCOUNT", { timeout: 5000 });
  expect(app.texts()).toContain("豆瓣已连接");
  expect(app.texts()).toContain("资料缓存");
  expect(app.texts()).toContain("评分来源");
  expect(app.texts()).toContain("演员资料来源");
  expect(app.texts()).toContain("TMDB");
  await app.press("id:open-douban-settings");
  await app.waitFor("text:豆瓣已连接", { timeout: 10000 });
  expect(app.texts()).toContain("当前账户");
  expect(app.texts()).toContain("HOW TO GET THE COOKIE");
});


test("switches the library between film and books", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("id:library-books");
  await app.waitFor("text:全部图书", { timeout: 5000 });
  expect(app.texts()).toContain("图书藏品");
  expect(app.texts()).toContain("年代");
  expect(app.texts()).toContain("类型");
  await app.press("id:decade-2020");
  await app.press("id:library-movies");
  await app.press("id:genre-剧情");
  await app.waitFor("text:影视藏品", { timeout: 5000 });
});


test("opens a work detail from search", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("id:top-search-open");
  await app.waitFor("text:找一部作品", { timeout: 5000 });
  await app.type("id:search-input", "沙丘");
  await app.press("id:search-submit");
  await app.waitFor("id:search-result-3001114", { timeout: 20000 });
  await app.press("id:search-result-3001114");
  await app.waitFor("text:你的批注", { timeout: 20000 });
  expect(app.texts()).toContain("沙丘");
});


test("asks for a rating after marking a recommendation watched", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("发现");
  await app.waitFor("text:✓ 看过", { timeout: 20000 });
  await app.press("text:✓ 看过 >> nth=0");
  await app.waitFor("text:看完了，给它留句话？", { timeout: 5000 });
  expect(app.texts()).toContain("跳过，直接标记已看");
  await app.press("关闭");
});


test("clears the browser-like top search", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("id:top-search-open");
  await app.type("id:search-input", "沙丘");
  expect(app.value("id:search-input")).toBe("沙丘");
  await app.press("id:search-clear");
  expect(app.value("id:search-input")).toBe("");
});


test("lights half and full stars when clicked", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:你的评分", { timeout: 10000 });
  await app.press("id:star-5-left");
  await app.waitFor("text:4.5", { timeout: 5000 });
  await app.waitFor("id:star-5-fill", { timeout: 5000 });
  await app.press("id:star-5-right");
  await app.waitFor("text:5.0", { timeout: 5000 });
});


test("opens an actor profile and returns to a work", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:CAST · 演员", { timeout: 20000 });
  await app.press("id:cast-范伟");
  await app.waitFor("text:PERSON · 豆瓣人物", { timeout: 20000 });
  expect(app.texts()).toContain("相关作品");
  expect(app.texts()).toContain("全部年代");
  expect(app.texts()).toContain("海报");
  await app.press("id:person-work-35588177");
  await app.waitFor("text:你的批注", { timeout: 10000 });
});


test("returns from an actor to the work without a blank page", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:CAST · 演员", { timeout: 20000 });
  await app.press("id:cast-范伟");
  await app.waitFor("text:PERSON · 豆瓣人物", { timeout: 20000 });
  await app.press("text:← 返回");
  await app.waitFor("text:你的批注", { timeout: 10000 });
  expect(app.texts()).toContain("漫长的季节");
});


test("shows a summary after hovering a cover for three seconds", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000, platform: "web" });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.hover("id:hover-115");
  await app.waitFor("text:PREVIEW · 简介", { timeout: 6000 });
});

test("opens a full detail for an actor work outside the library", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:CAST · 演员", { timeout: 20000 });
  await app.press("id:cast-范伟");
  await app.waitFor("text:PERSON · 豆瓣人物", { timeout: 20000 });
  await app.press("text:漫长的季节");
  await app.waitFor("text:STORY · 简介", { timeout: 20000 });
});

test("opens an unowned season as a full detail page", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("系列");
  await app.waitFor("text:故事从来不止一部。", { timeout: 10000 });
  await app.waitFor("id:series-8-season-1", { timeout: 40000 });
  await app.press("id:series-8-season-1");
  await app.waitFor("text:ARCHIVE #0097", { timeout: 30000 });
  await app.waitFor("id:season-5", { timeout: 10000 });
  await app.press("id:season-4");
  await app.waitFor("text:ARCHIVE #0296", { timeout: 30000 });
  await app.waitFor("text:EPISODES · 分集", { timeout: 30000 });
  expect(app.texts()).toContain("你的批注");
  expect(app.texts()).toContain("季播剧集 · 5 部");
});

test("shows unowned seasons on the series page", async () => {
  const app = await open("./App.tsx", { network: "live", width: 1440, height: 1000 });
  await app.waitFor("text:影视藏品", { timeout: 20000 });
  await app.press("系列");
  await app.waitFor("text:故事从来不止一部。", { timeout: 10000 });
  await app.waitFor("id:series-12-season-5", { timeout: 40000 });
  await app.press("id:series-12-season-5");
  await app.waitFor("text:YOUR MARGIN", { timeout: 40000 });
  await app.waitFor("text:怪奇物语 第五季", { timeout: 10000 });
});
