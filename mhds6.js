/**
 * 漫画大湿 (mhds6.com) Venera 漫画源
 * 版本: 1.0.0
 * 2026-12 实测四环全通（直连秒开、高清无删减韩漫直出）
 */

// [WorkBuddy] 统一中文状态码与拦截原因格式化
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
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：临时访问凭证可能已过期，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请点击「完成人机验证」或切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换代理节点或分流" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（如共享节点被封禁），请切换代理节点 IP 或稍后再试（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换分流" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换分流" + suffix;
}

class Mhds6 extends ComicSource {
    name = "漫画大湿"

    key = "mhds6"

    version = "1.0.4"

    tags = ["A级", "综合", "中文", "直连"]

    minAppVersion = "1.6.3"

    url = "https://yujunluo.github.io/venera-sources/mhds6.js"

    UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

    settings = {
        domains: {
            title: "域名（不要带 https:// 和斜杠）",
            type: "input",
            default: "mhds6.com",
        },
    }

    get baseUrl() {
        let domain = this.loadSetting("domains") || "mhds6.com";
        domain = String(domain).trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        return "https://" + domain;
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || this.baseUrl + "/",
        };
    }

    async get(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : this.baseUrl + path;
        const response = await Network.get(full, this.headers(referer));
        if (response.status !== 200) throw new Error(__wbHttpErr(response));
        if (typeof response.body !== "string" || !response.body.trim()) throw new Error("原站返回空响应，请重试");
        return response.body;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absolute(value) {
        const url = String(value === null || value === undefined ? "" : value).trim();
        if (!url) return "";
        if (/^https?:\/\//i.test(url)) return url;
        if (url.indexOf("//") === 0) return "https:" + url;
        if (url.indexOf("/") === 0) return this.baseUrl + url;
        return "";
    }

    comicId(value) {
        const s = String(value === null || value === undefined ? "" : value).trim();
        const m = s.match(/\/manhua\/(\d+)/);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        throw new Error("无效漫画ID");
    }

    parseCards(doc) {
        const list = [];
        const seen = new Set();
        const items = doc.querySelectorAll(".item");
        for (const item of items) {
            const link = item.querySelector("a.link") || item.querySelector("a.title");
            const href = (link?.attributes?.href || "").trim();
            const m = href.match(/\/manhua\/(\d+)$/);
            if (!m) continue;
            const id = m[1];
            if (seen.has(id)) continue;
            seen.add(id);

            const titleEl = item.querySelector("a.title") || link;
            const title = (titleEl?.attributes?.title || this.text(titleEl) || "").trim();
            if (!title) continue;
            const img = item.querySelector("img");
            const cover = this.absolute(img?.attributes?.["data-src"] || img?.attributes?.src || "");
            const tag1 = this.text(item.querySelector(".tag1"));
            const desc = this.text(item.querySelector(".desc"));
            const tags = [];
            if (tag1) tags.push(tag1);

            list.push(new Comic({
                id,
                title,
                subTitle: desc || tag1,
                cover,
                tags,
                description: desc,
            }));
        }
        return list;
    }

    async loadCataPage(cat, sort, status, page) {
        const c = cat === "all" ? "all" : encodeURIComponent(cat);
        const path = `/cata/${c}/ob/${sort}/st/${status}/page/${page}`;
        const html = await this.get(path);
        const doc = new HtmlDocument(html);
        try {
            const comics = this.parseCards(doc);
            return { comics, maxPage: comics.length >= 12 ? page + 1 : page };
        } finally {
            doc.dispose();
        }
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => this.loadCataPage("all", "time", "all", page),
        },
        {
            title: "热门排行",
            type: "multiPageComicList",
            load: async (page) => this.loadCataPage("all", "hits", "all", page),
        },
        {
            title: "已完结",
            type: "multiPageComicList",
            load: async (page) => this.loadCataPage("all", "time", "completed", page),
        },
    ]

    category = {
        title: "漫画大湿",
        parts: [
            {
                name: "热门题材",
                type: "fixed",
                categories: ["全部", "正妹", "恋爱", "浪漫", "女大生", "校園", "人妻", "調教", "出軌"],
                itemType: "category",
                categoryParams: ["all", "正妹", "恋爱", "浪漫", "女大生", "校園", "人妻", "調教", "出軌"],
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            const cat = param || (category === "全部" ? "all" : category);
            const sort = (options && options[0]) || "time";
            const status = (options && options[1]) || "all";
            return this.loadCataPage(cat, sort, status, page);
        },
        optionList: [
            {
                options: [
                    "time-最新更新",
                    "hits-热门排行",
                ],
            },
            {
                options: [
                    "all-全部状态",
                    "serialized-连载中",
                    "completed-已完结",
                ],
            },
        ],
    }

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const path = `/search/${encodeURIComponent(kw)}/page/${page}`;
            const html = await this.get(path);
            const doc = new HtmlDocument(html);
            try {
                const comics = this.parseCards(doc);
                return { comics, maxPage: comics.length >= 12 ? page + 1 : page };
            } finally {
                doc.dispose();
            }
        },
        optionList: [],
    }

    comic = {
        loadInfo: async (id) => {
            const cid = this.comicId(id);
            const detailUrl = `/manhua/${cid}`;
            const html = await this.get(detailUrl);
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("h1")) ||
                    this.text(doc.querySelector("title")).split("-")[0].trim();
                const coverImg = doc.querySelector(".detail img") || doc.querySelector(".cover img") || doc.querySelector("img.img");
                const cover = this.absolute(coverImg?.attributes?.["data-src"] || coverImg?.attributes?.src || "");

                let description = "";
                let updateTime = "";
                const tags = {};
                const infos = doc.querySelectorAll(".info");
                for (const info of infos) {
                    const line = this.text(info);
                    if (line.startsWith("作者") || line.startsWith("編繪")) {
                        const items = info.querySelectorAll("a").map(a => this.text(a)).filter(Boolean);
                        if (items.length) tags["作者"] = items;
                    } else if (line.startsWith("題材") || line.startsWith("题材")) {
                        const items = info.querySelectorAll("a").map(a => this.text(a)).filter(Boolean);
                        if (items.length) tags["题材"] = items;
                    } else if (line.startsWith("進度") || line.startsWith("进度")) {
                        updateTime = line.replace(/^[^：:]+[：:]/, "").trim();
                    } else if (line.startsWith("劇情") || line.startsWith("剧情")) {
                        description = line.replace(/^[^：:]+[：:]/, "").trim();
                    }
                }

                // 章节默认倒序，反转为升序方便连续阅读
                const rawList = [];
                const chLinks = doc.querySelectorAll("#dom-source .list a");
                for (const a of chLinks) {
                    const href = (a.attributes?.href || "").trim();
                    const m = href.match(/\/manhua\/\d+\/([^"'/?#]+)/);
                    if (!m) continue;
                    const epId = m[1];
                    const name = this.text(a);
                    if (!name) continue;
                    rawList.push([epId, name]);
                }
                rawList.reverse();
                const chapters = new Map();
                for (const [epId, name] of rawList) {
                    if (!chapters.has(epId)) {
                        chapters.set(epId, name);
                    }
                }

                return new ComicDetails({
                    title,
                    cover,
                    description,
                    tags,
                    chapters,
                    updateTime,
                    url: this.baseUrl + detailUrl,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const cid = this.comicId(comicId);
            const chapterUrl = `/manhua/${cid}/${epId}`;
            const html = await this.get(chapterUrl, `${this.baseUrl}/manhua/${cid}`);
            const doc = new HtmlDocument(html);
            try {
                const images = [];
                const seen = new Set();
                const imgs = doc.querySelectorAll("img[data-src]");
                for (const img of imgs) {
                    const src = this.absolute(img.attributes?.["data-src"] || "");
                    if (src && !seen.has(src)) {
                        seen.add(src);
                        images.push(src);
                    }
                }
                if (images.length === 0) {
                    throw new Error("未解析到章节图片");
                }
                return { images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/",
                },
            };
        },

        onThumbnailLoad: (url) => {
            return {
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/",
                },
            };
        },
    }
}
