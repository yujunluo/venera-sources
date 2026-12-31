/**
 * 布丁漫画 (hxy4.com) Venera 漫画源
 * 版本: 1.0.0
 * 国内直连免盾直出 1225×1164 S 级高锐度 JPEG 原图。
 * 注意：
 *   1. 必须固定移动端 User-Agent 以获取标准 H5 列表与章节高清图结构；
 *   2. 站内少量早期历史条目指向已停用旧图床 (res.xiaoqinre.com)，本源在列表与搜索层自动剔除死链旧条目，
 *      确保展示作品均来自稳定存活的主力图床 (img.ddmhjpg.top)，并支持单话跨多页 (>30P) 自动无缝拼接。
 */

function __wbHttpErr(resOrStatus, extraReason) {
    const isObj = resOrStatus && typeof resOrStatus === "object";
    const status = isObj ? Number(resOrStatus.status || 0) : Number(resOrStatus || 0);
    const body = isObj && typeof resOrStatus.body === "string" ? resOrStatus.body : "";
    const hdrs = (isObj && resOrStatus.headers) || {};
    const cfMitigated = String(hdrs["cf-mitigated"] || hdrs["CF-Mitigated"] || "").toLowerCase();
    const isCfChallenge = cfMitigated.indexOf("challenge") !== -1 ||
        body.indexOf("challenge-platform") !== -1 ||
        body.indexOf("cf-browser-verification") !== -1 ||
        body.indexOf("Just a moment") !== -1 ||
        body.indexOf("__cf_chl_") !== -1;
    const suffix = extraReason ? "（" + String(extraReason).trim() + "）" : "";
    if (status === 401) {
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切回国内直连或更换节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：建议切换直连或更换网络后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发限流（HTTP 429），请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到布丁漫画服务器，请检查网络连接" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class BudingManhua extends ComicSource {
    name = "布丁漫画";

    key = "budingmanhua";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/budingmanhua.js";

    HOST = "https://hxy4.com";

    // 必须使用 Mobile UA 才会返回移动端 H5 清晰 DOM 模板
    UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    DEAD_IMG_HOSTS = ["xiaoqinre.com"];

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/")
        };
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absUrl(raw) {
        const u = String(raw || "").trim();
        if (!u || u.indexOf("data:") === 0) return "";
        if (/^https?:\/\//i.test(u)) return u;
        if (u.indexOf("//") === 0) return "https:" + u;
        if (u.indexOf("/") === 0) return this.HOST + u;
        return this.HOST + "/" + u;
    }

    isDeadImageHost(urlStr) {
        const s = String(urlStr || "").toLowerCase();
        for (const h of this.DEAD_IMG_HOSTS) {
            if (s.indexOf(h) !== -1) return true;
        }
        return false;
    }

    normalizePath(raw) {
        const s = String(raw || "").trim();
        if (!s) return "";
        const m = s.match(/^https?:\/\/[^/]+(\/.*)$/i);
        return m ? m[1] : (s.indexOf("/") === 0 ? s : ("/" + s));
    }

    async getHtml(pathOrUrl, referer) {
        const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.HOST + pathOrUrl);
        const res = await Network.get(target, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("源站返回空页面，请稍后重试");
        }
        return res.body;
    }

    parseBookListPage(html) {
        const doc = new HtmlDocument(html);
        try {
            const comics = [];
            const seen = new Set();
            for (const item of doc.querySelectorAll("ul.manga-list-2 li")) {
                const link = item.querySelector("p.manga-list-2-title a") ||
                    item.querySelector("a[href^='/book/'], a[href^='/manhua/']");
                if (!link) continue;
                const id = this.normalizePath(link.attributes?.href);
                if (!id || seen.has(id)) continue;
                const title = this.text(link) || String(link.attributes?.title || "").trim();
                const img = item.querySelector("img.manga-list-2-cover-img") || item.querySelector("img");
                const cover = this.absUrl(img?.attributes?.["data-original"] || img?.attributes?.src);
                // 自动过滤早期已失效死图床条目，保证列表作品 100% 可读出图
                if (!title || !cover || this.isDeadImageHost(cover)) continue;
                const sub = this.text(item.querySelector("p.manga-list-2-tip"));
                seen.add(id);
                comics.push(new Comic({
                    id: id,
                    title: title,
                    subtitle: sub,
                    cover: cover,
                    tags: []
                }));
            }
            const paginationItems = doc.querySelectorAll("ul.pagination li");
            let hasNext = false;
            if (paginationItems.length > 0) {
                const lastLi = paginationItems[paginationItems.length - 1];
                const nextA = lastLi.querySelector("a[href*='page=']");
                hasNext = nextA != null;
            }
            return { comics, hasNext };
        } finally {
            doc.dispose();
        }
    }

    async fetchBookList(page, cate, area, end) {
        const p = page || 1;
        const buildQuery = (pg) => {
            const q = [];
            if (cate) q.push("cate=" + encodeURIComponent(cate));
            if (area && area !== "all") q.push("area=" + encodeURIComponent(area));
            if (end && end !== "all") q.push("end=" + encodeURIComponent(end));
            q.push("page=" + pg);
            return "/booklist?" + q.join("&");
        };

        const firstHtml = await this.getHtml(buildQuery(p));
        const first = this.parseBookListPage(firstHtml);
        const merged = [...first.comics];
        let hasNext = first.hasNext;

        // 若当页过滤失效旧图床后条目偏少且还有下一页，自动顺延补齐一页
        if (merged.length < 6 && hasNext) {
            try {
                const secondHtml = await this.getHtml(buildQuery(p + 1));
                const second = this.parseBookListPage(secondHtml);
                const seen = new Set(merged.map(c => c.id));
                for (const c of second.comics) {
                    if (!seen.has(c.id)) {
                        seen.add(c.id);
                        merged.push(c);
                    }
                }
                hasNext = second.hasNext;
            } catch (_) {}
        }

        return {
            comics: merged,
            maxPage: hasNext ? (p + 1) : p
        };
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchBookList(page || 1, null, null, null);
            }
        }
    ];

    category = {
        title: "布丁漫画",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "恋爱", "校园", "搞笑", "奇幻", "热血",
                    "玄幻", "修真", "后宫", "穿越", "霸总", "生活",
                    "科幻", "悬疑", "恐怖", "战争", "真人"
                ],
                categoryParams: [
                    "", "恋爱", "校园", "搞笑", "玄幻", "热血",
                    "玄幻", "修真", "后宫", "穿越", "霸总", "生活",
                    "科幻", "悬疑", "恐怖", "战争", "真人"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const area = (options && options[0]) || "all";
            const end = (options && options[1]) || "all";
            const cate = param ? String(param) : null;
            return await this.fetchBookList(page || 1, cate, area, end);
        },
        optionList: [
            {
                label: "地区",
                options: [
                    "all-全部地区",
                    "2-日漫",
                    "3-韩漫",
                    "1-国漫"
                ]
            },
            {
                label: "进度",
                options: [
                    "all-全部进度",
                    "2-连载中",
                    "1-已完结"
                ]
            }
        ]
    };

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) throw new Error("请输入搜索关键词");
            const html = await this.getHtml("/search?keyword=" + encodeURIComponent(q));
            const doc = new HtmlDocument(html);
            try {
                const comics = [];
                const seen = new Set();
                for (const link of doc.querySelectorAll("div.book-list-cover a, ul.book-list li a[href^='/book/'], ul.book-list li a[href^='/manhua/']")) {
                    const id = this.normalizePath(link.attributes?.href);
                    if (!id || seen.has(id)) continue;
                    const img = link.querySelector("img");
                    const cover = this.absUrl(img?.attributes?.["data-original"] || img?.attributes?.src);
                    const title = String(link.attributes?.title || "").trim() || this.text(link);
                    if (!title || !cover || this.isDeadImageHost(cover)) continue;
                    seen.add(id);
                    comics.push(new Comic({
                        id: id,
                        title: title,
                        cover: cover,
                        tags: []
                    }));
                }
                // 源站搜索仅返回单页最多 20 条结果
                return {
                    comics: comics,
                    maxPage: 1
                };
            } finally {
                doc.dispose();
            }
        },
        optionList: []
    };

    comic = {
        loadInfo: async (id) => {
            let mangaPath = this.normalizePath(id);
            if (!mangaPath || (mangaPath.indexOf("/book/") !== 0 && mangaPath.indexOf("/manhua/") !== 0)) {
                if (/^\d+$/.test(String(id || "").trim())) {
                    mangaPath = "/book/" + String(id).trim();
                } else {
                    throw new Error("无效的漫画路径: " + id);
                }
            }
            if (mangaPath.indexOf("/manhua/") === 0) {
                mangaPath = "/book/" + mangaPath.slice("/manhua/".length);
            }
            const html = await this.getHtml(mangaPath);
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("p.detail-main-info-title")) || this.text(doc.querySelector("h1"));
                if (!title) throw new Error("漫画详情标题缺失，该作品可能已被移除");

                const coverImg = doc.querySelector("div.detail-main-cover img");
                const cover = this.absUrl(coverImg?.attributes?.["data-original"] || coverImg?.attributes?.src);
                if (!cover) throw new Error("漫画封面解析失败");

                let areaStr = "";
                for (const p of doc.querySelectorAll("p.detail-main-info-author")) {
                    const t = this.text(p);
                    if (t.indexOf("地区") !== -1) {
                        areaStr = this.text(p.querySelector("a"));
                    }
                }
                const genres = doc.querySelectorAll("p.detail-main-info-class a").map(a => this.text(a)).filter(Boolean);
                const description = this.text(doc.querySelector("p.detail-desc"));

                const updateRaw = this.text(doc.querySelector("span.detail-list-title-3")).replace(/更新$/, "").trim();
                const dateMatch = updateRaw.match(/\d{4}-\d{2}-\d{2}/);

                const tags = {};
                if (areaStr) tags["地区"] = [areaStr];
                if (genres.length) tags["题材"] = genres;

                const chapters = new Map();
                for (const a of doc.querySelectorAll("#detail-list-select a.chapteritem")) {
                    const chPath = this.normalizePath(a.attributes?.href);
                    const chTitle = this.text(a);
                    if (chPath && chTitle && !chapters.has(chPath)) {
                        chapters.set(chPath, chTitle);
                    }
                }
                if (!chapters.size) {
                    throw new Error("未获取到任何章节列表");
                }

                return new ComicDetails({
                    title: title,
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    updateTime: dateMatch ? dateMatch[0] : "",
                    url: this.HOST + mangaPath
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const chPath = this.normalizePath(epId);
            if (!chPath) throw new Error("无效的章节路径: " + epId);
            const referer = comicId ? (this.HOST + this.normalizePath(comicId)) : (this.HOST + "/");

            const images = [];
            const seenPages = new Set();
            let nextUrl = this.HOST + chPath;
            let guard = 0;

            // 单话超过 30 张图时源站会拆分为多个子页，自动循环拼接完整一话
            while (nextUrl && !seenPages.has(nextUrl) && guard < 15) {
                seenPages.add(nextUrl);
                guard++;
                const html = await this.getHtml(nextUrl, referer);
                const doc = new HtmlDocument(html);
                try {
                    for (const img of doc.querySelectorAll("div.readForm img")) {
                        const u = this.absUrl(img.attributes?.["data-original"] || img.attributes?.src);
                        if (u) {
                            if (this.isDeadImageHost(u)) {
                                throw new Error("该早期作品的原图床（xiaoqinre）已失效停用，请阅读站内其他漫画");
                            }
                            images.push(u);
                        }
                    }
                    let foundNext = null;
                    for (const a of doc.querySelectorAll("a.view-bottom-bar-item[href]")) {
                        const titleAttr = String(a.attributes?.title || "").trim();
                        const txt = this.text(a);
                        if (titleAttr === "下一页" || txt === "下一页") {
                            const href = String(a.attributes?.href || "").trim();
                            if (href && href.indexOf("javascript") !== 0) {
                                foundNext = this.absUrl(href);
                                break;
                            }
                        }
                    }
                    nextUrl = foundNext;
                } finally {
                    doc.dispose();
                }
            }

            if (!images.length) {
                throw new Error("未在章节页解析到有效正文图片");
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        link: {
            domains: ["hxy4.com", "www.hxy4.com", "qimeitj.com", "hxy10.com"],
            linkToId: (url) => {
                const p = this.normalizePath(url);
                const m = p.match(/^(\/(?:book|manhua)\/[^/?#]+)/);
                return m ? m[1].replace(/^\/manhua\//, "/book/") : null;
            }
        }
    };
}
