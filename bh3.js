/**
 * 崩坏3漫画 (comic.bh3.com) Venera 漫画源
 * 版本: 1.0.0
 * 米哈游《崩坏3》IP 官方漫画站，支持全量官方漫画发现、分类、本地全字段关键词搜索、详情与高清原图直连。
 * 免登录直连，严禁配置假登录项。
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

class Bh3 extends ComicSource {
    name = "崩坏3漫画";

    key = "bh3";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "国漫", "直连"];

    url = "https://yujunluo.github.io/venera-sources/bh3.js";

    HOST = "https://comic.bh3.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

    headers(referer, isJson) {
        return {
            "User-Agent": this.UA,
            "Accept": isJson
                ? "application/json, text/javascript, */*; q=0.01"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/book"),
        };
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return this.HOST + "/" + s;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        const m = s.match(/\/book\/(\d+)/) || s.match(/^(\d+)$/) || s.match(/(\d+)/);
        if (!m) throw new Error("无效的崩坏3漫画 ID: " + s);
        return m[1];
    }

    async getHtml(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer, false));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("崩坏3漫画站返回空响应，请稍后重试");
        }
        return res.body;
    }

    async getJson(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer, true));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("崩坏3章节接口返回非 JSON 数据，请稍后重试");
        }
    }

    async fetchAllBooks() {
        const html = await this.getHtml("/book", this.HOST + "/");
        const doc = new HtmlDocument(html);
        try {
            const containers = doc.querySelectorAll("a[href*='book'] div.container, div.container[id]");
            const comics = [];
            const seen = new Set();
            for (const box of containers) {
                const bid = String(box.attributes?.id || "").trim();
                if (!/^\d+$/.test(bid) || seen.has(bid)) continue;
                const title = this.text(box.querySelector("div.container-title"));
                const cover = this.fixUrl(box.querySelector("img")?.attributes?.src || "");
                if (!title || !cover) continue;
                const desc = this.text(box.querySelector("div.container-description"));
                const isSide = /日常|假日|玩偶|女武神|料理|四格|番外|活动/.test(title + " " + desc);
                const catTag = isSide ? "角色与番外" : "主线篇章";
                seen.add(bid);
                comics.push(new Comic({
                    id: bid,
                    title,
                    subTitle: "米哈游 · 崩坏3官方漫画",
                    cover,
                    tags: ["崩坏3", catTag],
                    description: desc,
                }));
            }
            return comics;
        } finally {
            doc.dispose();
        }
    }

    explore = [
        {
            title: "崩坏3官方漫画",
            type: "singlePageWithMultiPart",
            load: async () => {
                const all = await this.fetchAllBooks();
                if (!all.length) throw new Error("未获取到崩坏3官方漫画列表");
                return {
                    "官方全系列漫画": all,
                };
            },
        },
    ];

    category = {
        title: "崩坏3漫画",
        parts: [
            {
                name: "篇章分类",
                type: "fixed",
                itemType: "category",
                categories: ["全部", "主线篇章", "角色与番外"],
                categoryParams: ["all", "main", "side"],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const all = await this.fetchAllBooks();
            let filtered = all;
            if (param === "main") {
                filtered = all.filter(c => (c.tags || []).includes("主线篇章"));
            } else if (param === "side") {
                filtered = all.filter(c => (c.tags || []).includes("角色与番外"));
            }
            return {
                comics: filtered.length > 0 ? filtered : all,
                maxPage: 1,
            };
        },
        optionList: [],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim().toLowerCase();
            if (!kw) return { comics: [], maxPage: 1 };
            const all = await this.fetchAllBooks();
            const matched = all.filter(c => {
                const haystack = [
                    c.id,
                    c.title,
                    c.subTitle,
                    c.description,
                    ...(c.tags || []),
                    "崩坏3",
                    "米哈游",
                    "女武神",
                    "honkai",
                    "bh3",
                    "mihoyo",
                ].join(" ").toLowerCase();
                return haystack.includes(kw);
            });
            return {
                comics: matched,
                maxPage: 1,
            };
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const bid = this.cleanId(id);
            const detailUrl = `${this.HOST}/book/${bid}`;
            const [html, chJson] = await Promise.all([
                this.getHtml(`/book/${bid}`, `${this.HOST}/book`),
                this.getJson(`/book/${bid}/get_chapter`, detailUrl),
            ]);

            const doc = new HtmlDocument(html);
            let title = "";
            let cover = "";
            let description = "";
            try {
                title = this.text(doc.querySelector("div.title")) ||
                    this.text(doc.querySelector("title")).split(/[-_]/)[0].trim();
                cover = this.fixUrl(
                    doc.querySelector("img.cover")?.attributes?.src ||
                    `https://act-webstatic.mihoyo.com/new_static_v2/comic/book_cover/${bid}.jpg`
                );
                description = this.text(doc.querySelector("div.detail_info1")) ||
                    this.text(doc.querySelector("div.detail_info"));
            } finally {
                doc.dispose();
            }

            if (!title) title = `崩坏3漫画 #${bid}`;

            const rawList = Array.isArray(chJson) ? [...chJson] : [];
            if (rawList.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            // 按 chapterid 升序排列，确保从序章/第1话开始正序阅读
            rawList.sort((a, b) => Number(a?.chapterid || 0) - Number(b?.chapterid || 0));

            const chapters = new Map();
            let latestTime = "";
            for (const ch of rawList) {
                if (!ch || ch.chapterid == null) continue;
                const cid = String(ch.chapterid);
                const cTitle = String(ch.title || `第${cid}话`).trim();
                if (!chapters.has(cid)) {
                    chapters.set(cid, cTitle);
                }
                if (ch.timestamp) {
                    const m = String(ch.timestamp).match(/\d{4}-\d{2}-\d{2}/);
                    if (m && m[0] > latestTime) latestTime = m[0];
                }
            }

            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            return new ComicDetails({
                title,
                subTitle: "米哈游",
                cover,
                description,
                tags: {
                    "作者": ["米哈游"],
                    "题材": ["科幻", "动作", "崩坏3官方"],
                },
                chapters,
                updateTime: latestTime,
                url: detailUrl,
            });
        },

        loadEp: async (comicId, epId) => {
            const bid = this.cleanId(comicId);
            const cid = String(epId == null ? "" : epId).trim().split("/").pop();
            if (!cid) throw new Error("无效的章节 ID");
            const html = await this.getHtml(`/book/${bid}/${encodeURIComponent(cid)}`, `${this.HOST}/book/${bid}`);
            const doc = new HtmlDocument(html);
            try {
                const nodes = doc.querySelectorAll("img.comic_img, img[data-original]");
                const images = [];
                for (const img of nodes) {
                    const src = img.attributes?.["data-original"] ||
                        img.attributes?.["data-src"] ||
                        img.attributes?.src ||
                        "";
                    const full = this.fixUrl(src);
                    if (/^https?:\/\//i.test(full)) {
                        images.push(full);
                    }
                }
                if (images.length === 0) {
                    throw new Error("未提取到章节图片");
                }
                return { images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            let referer = `${this.HOST}/book`;
            try {
                if (comicId && epId) {
                    referer = `${this.HOST}/book/${this.cleanId(comicId)}/${String(epId).trim()}`;
                }
            } catch (_) {}
            return {
                url: this.fixUrl(url),
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                },
            };
        },

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": `${this.HOST}/book`,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
