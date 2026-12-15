import { queryCollection } from "@nuxt/content/server";
import rss from "rss";
import { sortBlogsByDateDesc } from "#shared/utils/crawl-docs";
import { SITE_URL, toAbsoluteUrl } from "#shared/utils/site";

export default defineEventHandler(async (event) => {
  const blogs = await queryCollection(event, "blog")
    .select("path", "title", "description", "create", "update")
    .all();

  const feed = new rss({
    feed_url: toAbsoluteUrl("/blog/rss.xml", SITE_URL),
    site_url: toAbsoluteUrl("/blog", SITE_URL),
    title: "RSS of Finley Blog",
    description: "feedId:61735729769595904+userId:61648799094321152",
    language: "zh-CN",
    pubDate: new Date(),
    copyright: "Copyright (c) 2023 - 2025 FinleyGe",
    webMaster: "finleyge@qq.com (FinleyGe)",
    managingEditor: "finleyge@qq.com (FinleyGe)",
  });

  for (const blog of sortBlogsByDateDesc(blogs)) {
    feed.item({
      title: blog.title,
      description: blog.description ?? "",
      url: toAbsoluteUrl(blog.path, SITE_URL),
      date: (blog.create ?? blog.update ?? "") as string,
    });
  }

  setResponseHeader(event, "Content-Type", "application/xml; charset=utf-8");
  return feed.xml({
    indent: true,
  });
});
