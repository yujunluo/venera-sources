/**
 * 大鸟禁漫 (daniao5.com) Venera 漫画源
 * 版本: 1.1.0（图片失败自动换镜像域名）
 * 2026-12 实测四环全通（直连秒开、含 3D漫画/韩漫/日漫/真人/短篇）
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

class Daniao5 extends ComicSource {
    name = "大鸟禁漫"

    key = "daniao5"

    version = "1.1.4"

    tags = ["A级", "18+", "中文"]

    minAppVersion = "1.6.3"

    url = "https://yujunluo.github.io/venera-sources/daniao5.js"

    UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

    settings = {
        domains: {
            title: "域名（不要带 https:// 和斜杠）",
            type: "input",
            default: "daniao5.com",
        },
    }

    get baseUrl() {
        let domain = this.loadSetting("domains") || "daniao5.com";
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
        const m = s.match(/\/manga-detail\/(\d+)/);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        throw new Error("无效漫画ID");
    }

    parseCards(doc) {
        const list = [];
        const seen = new Set();
        const items = doc.querySelectorAll(".vodlist_item");
        for (const item of items) {
            const thumb = item.querySelector("a.vodlist_thumb");
            const titleLink = item.querySelector(".vodlist_titbox a") || thumb;
            const href = (thumb?.attributes?.href || titleLink?.attributes?.href || "").trim();
            const m = href.match(/\/manga-detail\/(\d+)/);
            if (!m) continue;
            const id = m[1];
            if (seen.has(id)) continue;
            seen.add(id);

            const title = (titleLink?.attributes?.title || this.text(titleLink) || thumb?.attributes?.title || "").trim();
            if (!title) continue;
            const cover = this.absolute(
                thumb?.attributes?.["data-original"] ||
                thumb?.attributes?.["data-src"] ||
                thumb?.attributes?.src ||
                ""
            );
            const centers = item.querySelectorAll(".vodlist_titbox center");
            const sub = centers.length >= 2 ? this.text(centers[1]) : this.text(item.querySelector(".pic_text"));

            list.push(new Comic({
                id,
                title,
                subTitle: sub,
                cover,
                tags: [],
                description: sub,
            }));
        }
        return list;
    }

    async loadCataPage(cat, sort, status, page) {
        const c = cat === "all" ? "all" : encodeURIComponent(cat);
        const path = `/manga-cata/${c}/ob/${sort}/st/${status}/page/${page}`;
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
            title: "3D漫画",
            type: "multiPageComicList",
            load: async (page) => this.loadCataPage("3D漫画", "time", "all", page),
        },
        {
            title: "韩漫",
            type: "multiPageComicList",
            load: async (page) => this.loadCataPage("韩漫", "time", "all", page),
        },
        {
            title: "日漫",
            type: "multiPageComicList",
            load: async (page) => this.loadCataPage("日漫", "time", "all", page),
        },
    ]

    category = {
        title: "大鸟禁漫",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: ["全部", "3D漫画", "韩漫", "日漫", "真人", "短篇"],
                itemType: "category",
                categoryParams: ["all", "3D漫画", "韩漫", "日漫", "真人", "短篇"],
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
            const path = `/manga-search/${encodeURIComponent(kw)}/page/${page}`;
            const html = await this.get(path);
            const doc = new HtmlDocument(html);
            try {
                const comics = this.parseCards(doc);
                return { comics, maxPage: comics.length >= 10 ? page + 1 : page };
            } finally {
                doc.dispose();
            }
        },
        optionList: [],
    }

    comic = {
        loadInfo: async (id) => {
            const cid = this.comicId(id);
            const detailUrl = `/manga-detail/${cid}`;
            const html = await this.get(detailUrl);
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("h1.title")) ||
                    this.text(doc.querySelector("h1")) ||
                    this.text(doc.querySelector("title")).split("-")[0].trim();
                const thumb = doc.querySelector(".content_thumb a") || doc.querySelector(".content_thumb img");
                const cover = this.absolute(
                    thumb?.attributes?.["data-original"] ||
                    thumb?.attributes?.["data-src"] ||
                    thumb?.attributes?.src ||
                    ""
                );

                const descNode = doc.querySelector("li.desc");
                const description = this.text(descNode).replace(/^简介[：:]\s*/, "").trim();

                const tags = {};
                const dataItems = doc.querySelectorAll(".content_detail li.data");
                for (const li of dataItems) {
                    const line = this.text(li);
                    if (line.startsWith("作者")) {
                        const items = li.querySelectorAll("a").map(a => this.text(a)).filter(Boolean);
                        if (items.length) tags["作者"] = items;
                    } else if (line.startsWith("标签")) {
                        const items = li.querySelectorAll("a").map(a => this.text(a)).filter(Boolean);
                        if (items.length) tags["标签"] = items;
                    } else {
                        const catLinks = li.querySelectorAll("a[href*='/manga-cata/']").map(a => this.text(a)).filter(Boolean);
                        if (catLinks.length) tags["分类"] = catLinks;
                    }
                }

                const chapters = new Map();
                const chLinks = doc.querySelectorAll(".content_playlist a");
                for (const a of chLinks) {
                    const href = (a.attributes?.href || "").trim();
                    const m = href.match(/\/manga-read\/\d+\/([^"'/?#]+)/);
                    if (!m) continue;
                    const epId = m[1];
                    const name = this.text(a);
                    if (!name) continue;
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
                    url: this.baseUrl + detailUrl,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const cid = this.comicId(comicId);
            const chapterUrl = `/manga-read/${cid}/${epId}`;
            const html = await this.get(chapterUrl, `${this.baseUrl}/manga-detail/${cid}`);
            const doc = new HtmlDocument(html);
            try {
                const images = [];
                const seen = new Set();
                const imgs = doc.querySelectorAll("img[data-src], img[data-original]");
                for (const img of imgs) {
                    const src = this.absolute(img.attributes?.["data-src"] || img.attributes?.["data-original"] || "");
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

        // 2026-12 实测：img.nnpic.xyz 与 thumb.niaopic.com 同路径互为镜像；
        // new.niaopic.com 是独立存储，无镜像，只能原样重试。
        // 注意：comic 的方法都是箭头函数，this 是 ComicSource 实例，
        // 所以兜底逻辑必须内联在这里，不能挂到 comic 对象上。
        onImageLoad: (url, comicId, epId) => {
            const mirrors = {
                "img.nnpic.xyz": ["thumb.niaopic.com"],
                "thumb.niaopic.com": ["img.nnpic.xyz"],
            };
            const build = (u, allowMirror) => {
                return {
                    url: u,
                    headers: {
                        "User-Agent": this.UA,
                        "Referer": this.baseUrl + "/",
                    },
                    onLoadFailed: () => {
                        try {
                            const m = String(u).match(/^https?:\/\/([^\/?#]+)(\/[^?#]*)?(\?[^#]*)?/i);
                            const host = m ? m[1] : "";
                            const pathname = (m && m[2]) || "";
                            const search = (m && m[3]) || "";
                            const alts = allowMirror ? (mirrors[host] || []) : [];
                            if (alts.length > 0) {
                                // 换镜像域名，新配置继续带兜底（App 最多重试 5 次）。
                                return build("https://" + alts[0] + pathname + search, false);
                            }
                            // 无镜像可换：原样再试一次（新连接），应对瞬时故障。
                            return build(u, false);
                        } catch (e) {
                            return null;
                        }
                    },
                };
            };
            return build(url, true);
        },

        onThumbnailLoad: (url) => {
            const mirrors = {
                "img.nnpic.xyz": ["thumb.niaopic.com"],
                "thumb.niaopic.com": ["img.nnpic.xyz"],
            };
            const build = (u, allowMirror) => {
                return {
                    url: u,
                    headers: {
                        "User-Agent": this.UA,
                        "Referer": this.baseUrl + "/",
                    },
                    onLoadFailed: () => {
                        try {
                            const m = String(u).match(/^https?:\/\/([^\/?#]+)(\/[^?#]*)?(\?[^#]*)?/i);
                            const host = m ? m[1] : "";
                            const pathname = (m && m[2]) || "";
                            const search = (m && m[3]) || "";
                            const alts = allowMirror ? (mirrors[host] || []) : [];
                            if (alts.length > 0) {
                                return build("https://" + alts[0] + pathname + search, false);
                            }
                            return build(u, false);
                        } catch (e) {
                            return null;
                        }
                    },
                };
            };
            return build(url, true);
        },
    }
}
