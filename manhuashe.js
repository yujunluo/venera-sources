/**
 * 漫画社 (m206.com / 311s.com / mh03.com) Venera 漫画源
 * 版本: 1.0.0
 * 经实测核验：m206.com、311s.com 与 mh03.com (漫画Manga) 为同一套 MCCMS 数据库与 5um.net 图床的同源镜像站，
 * 按“新镜像不拆分为重复新源”原则合并入 settings.domains 域名切换列表，默认选用国内直连延迟最低的 m206.com。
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
        return "触发 Cloudflare 拦截（该站在国内直连下免盾，海外代理可能触发拦截）：请在源设置中切换其他镜像域名或切回国内直连（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：建议在漫画源设置中切换镜像域名（m206 / 311s / mh03）或使用国内直连" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁（源站搜索限流间隔约 1.5 秒），请稍候 2 秒再试（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器或图床暂时异常（HTTP " + status + "），可在源设置中切换备用域名后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到漫画社服务器，请尝试在源设置中切换备用域名" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换镜像域名" + suffix;
}

class Manhuashe extends ComicSource {
    name = "漫画社";

    key = "manhuashe";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/manhuashe.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0";

    settings = {
        domains: {
            title: "选择镜像域名",
            type: "select",
            options: [
                { value: "https://www.m206.com", text: "m206.com (直连极速·默认)" },
                { value: "https://www.311s.com", text: "311s.com (漫画社主站)" },
                { value: "https://www.mh03.com", text: "mh03.com (漫画Manga镜像)" }
            ],
            default: "https://www.m206.com"
        },
        domainCheck: {
            title: "检测当前域名连通性",
            type: "callback",
            buttonText: "测速",
            callback: () => {
                const currentDomain = this.baseUrl;
                const startTime = Date.now();
                let done = false;
                const loadingId = UI.showLoading(() => {
                    UI.showMessage("测速已取消");
                    done = true;
                });
                setTimeout(() => {
                    if (!done) {
                        UI.cancelLoading(loadingId);
                        UI.showMessage("❌ 连接超时，请尝试切换其他镜像域名");
                        done = true;
                    }
                }, 10000);
                Network.get(currentDomain + "/category/order/hits/page/1", this.headers()).then(res => {
                    if (done) return;
                    const delay = Date.now() - startTime;
                    UI.cancelLoading(loadingId);
                    if (res.status === 200) {
                        UI.showMessage("✅ 镜像可用，响应耗时: " + delay + "ms");
                    } else {
                        UI.showMessage("⚠️ 响应状态异常: HTTP " + res.status + "，建议切换域名");
                    }
                    done = true;
                }).catch(() => {
                    if (done) return;
                    UI.cancelLoading(loadingId);
                    UI.showMessage("❌ 网络连接失败，请切换其他镜像域名");
                    done = true;
                });
            }
        }
    };

    get baseUrl() {
        return this.loadSetting("domains") || "https://www.m206.com";
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absUrl(raw) {
        const u = String(raw || "").trim();
        if (!u) return "";
        if (/^https?:\/\//i.test(u)) return u;
        if (u.indexOf("//") === 0) return "https:" + u;
        if (u.indexOf("/") === 0) return this.baseUrl + u;
        return this.baseUrl + "/" + u;
    }

    normalizePath(raw) {
        const s = String(raw || "").trim();
        if (!s) return "";
        const m = s.match(/^https?:\/\/[^/]+(\/.*)$/i);
        const path = m ? m[1] : (s.indexOf("/") === 0 ? s : ("/" + s));
        return path.replace(/^\/index\.php/, "");
    }

    async fetchDoc(pathOrUrl, referer) {
        const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : (this.baseUrl + pathOrUrl);
        const res = await Network.get(target, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("源站返回空页面，请稍后重试或切换镜像域名");
        }
        if (res.body.indexOf("/err/comic") !== -1 && res.body.length < 1024) {
            throw new Error("该漫画在源站不可用或已被移除");
        }
        return new HtmlDocument(res.body);
    }

    parseComicList(doc) {
        if (doc.querySelector("#code-div") != null) {
            throw new Error("搜索请求触发了源站频率验证码保护，请间隔几秒后再试");
        }
        const comics = [];
        const seen = new Set();
        for (const el of doc.querySelectorAll(".comic-list .comic-item")) {
            const link = el.querySelector("h3 a") || el.querySelector("a[href*='/comic_']");
            if (!link) continue;
            const id = this.normalizePath(link.attributes?.href);
            if (!id || id.indexOf("/comic_") !== 0 || seen.has(id)) continue;
            let title = this.text(link).replace(/^《|》$/g, "").trim();
            const img = el.querySelector("img");
            const cover = this.absUrl(
                img?.attributes?.["data-src"] ||
                img?.attributes?.["data-original"] ||
                img?.attributes?.src
            );
            if (!title || !cover) continue;
            const sub = this.text(el.querySelector(".comic-update, .comic-chapter, p"));
            seen.add(id);
            comics.push(new Comic({
                id: id,
                title: title,
                subtitle: sub,
                cover: cover,
                tags: []
            }));
        }
        const pagination = doc.querySelector(".pagination");
        const nextHref = pagination?.querySelector("a.next")?.attributes?.href || "";
        const curHref = pagination?.querySelector("a.on")?.attributes?.href || "";
        const hasNext = Boolean(nextHref && nextHref !== curHref);
        return { comics, hasNext };
    }

    explore = [
        {
            title: "热门人气",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const doc = await this.fetchDoc("/category/order/hits/page/" + p);
                try {
                    const { comics, hasNext } = this.parseComicList(doc);
                    return {
                        comics: comics,
                        maxPage: hasNext ? (p + 1) : p
                    };
                } finally {
                    doc.dispose();
                }
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const doc = await this.fetchDoc("/category/order/addtime/page/" + p);
                try {
                    const { comics, hasNext } = this.parseComicList(doc);
                    return {
                        comics: comics,
                        maxPage: hasNext ? (p + 1) : p
                    };
                } finally {
                    doc.dispose();
                }
            }
        }
    ];

    category = {
        title: "漫画社",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "热血", "恋爱", "玄幻", "冒险", "校园", "搞笑", "修真",
                    "穿越", "霸总", "后宫", "科幻", "悬疑", "古风", "都市", "百合",
                    "耽美", "恐怖", "奇幻", "动作", "竞技", "励志", "灵异", "生活"
                ],
                categoryParams: [
                    "", "6", "17", "10", "7", "11", "13", "12",
                    "14", "9", "15", "8", "18", "28", "31", "27",
                    "16", "19", "32", "21", "23", "24", "26", "29"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const sort = (options && options[0]) || "hits";
            const status = (options && options[1]) || "all";
            let path = "/category";
            if (status && status !== "all") {
                path += "/finish/" + encodeURIComponent(status);
            }
            path += "/order/" + encodeURIComponent(sort);
            if (param) {
                path += "/tags/" + encodeURIComponent(param);
            }
            path += "/page/" + p;

            const doc = await this.fetchDoc(path);
            try {
                const { comics, hasNext } = this.parseComicList(doc);
                return {
                    comics: comics,
                    maxPage: hasNext ? (p + 1) : p
                };
            } finally {
                doc.dispose();
            }
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "hits-热门人气",
                    "addtime-最新更新",
                    "score-最高评分"
                ]
            },
            {
                label: "进度",
                options: [
                    "all-全部",
                    "1-连载中",
                    "2-已完结"
                ]
            }
        ]
    };

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) throw new Error("请输入搜索关键词");
            const p = page || 1;
            const doc = await this.fetchDoc("/search/" + encodeURIComponent(q) + "/" + p);
            try {
                const { comics, hasNext } = this.parseComicList(doc);
                return {
                    comics: comics,
                    maxPage: hasNext ? (p + 1) : p
                };
            } finally {
                doc.dispose();
            }
        },
        optionList: []
    };

    comic = {
        loadInfo: async (id) => {
            const mangaPath = this.normalizePath(id);
            if (!mangaPath || mangaPath.indexOf("/comic_") !== 0) {
                throw new Error("无效的漫画路径: " + id);
            }
            const doc = await this.fetchDoc(mangaPath);
            try {
                // 兼容 m206/311s (.comic-meta-info) 与 mh03 (.comic-main-info)
                const infoBox = doc.querySelector(".comic-meta-info") || doc.querySelector(".comic-main-info") || doc;
                const rawTitle = this.text(infoBox.querySelector("h1"));
                const title = rawTitle.replace(/^《|》$/g, "").trim();
                if (!title) throw new Error("漫画标题解析失败，该作品可能已被下架");

                const coverImg = doc.querySelector(".comic-cover-large img") || infoBox.querySelector("img");
                const cover = this.absUrl(
                    coverImg?.attributes?.src ||
                    coverImg?.attributes?.["data-src"] ||
                    coverImg?.attributes?.["data-original"]
                );
                if (!cover) throw new Error("漫画封面解析失败");

                let author = "";
                let scoreNum = undefined;
                for (const stat of doc.querySelectorAll(".comic-stats .stat-item")) {
                    const line = this.text(stat);
                    if (line.indexOf("作者：") !== -1) {
                        author = line.split("作者：")[1].trim();
                    } else if (line.indexOf("评分：") !== -1) {
                        const val = parseFloat(line.split("评分：")[1]);
                        if (!isNaN(val) && val > 0) {
                            scoreNum = Math.min(5, val / 2);
                        }
                    }
                }

                const tagSpans = doc.querySelectorAll(".comic-tags span, .comic-tags .tag");
                let genres = [];
                let statusStr = "";
                if (tagSpans.length > 0) {
                    genres = this.text(tagSpans[0]).split(/\s+/).filter(Boolean);
                    for (let i = 1; i < tagSpans.length; i++) {
                        const t = this.text(tagSpans[i]);
                        if (/连载|完结/.test(t)) {
                            statusStr = t;
                        }
                    }
                }

                const description = this.text(doc.querySelector(".comic-description p") || doc.querySelector(".comic-description"));

                const tags = {};
                if (author) tags["作者"] = [author];
                if (statusStr) tags["状态"] = [statusStr];
                if (genres.length) tags["题材"] = genres;

                const chapters = new Map();
                const chNodes = doc.querySelectorAll("#chapter-list .chapter-item a, #chapter-list a.chapter-item");
                for (const a of chNodes) {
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
                    subtitle: author,
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    stars: scoreNum,
                    url: this.baseUrl + mangaPath
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const chPath = this.normalizePath(epId);
            if (!chPath) throw new Error("无效的章节路径: " + epId);
            const referer = comicId ? (this.baseUrl + this.normalizePath(comicId)) : (this.baseUrl + "/");
            const doc = await this.fetchDoc(chPath, referer);
            try {
                const images = [];
                const seen = new Set();
                // 兼容 m206/311s (.comic-content img[src]) 与 mh03 (img[data-src])
                for (const img of doc.querySelectorAll(".comic-content img, img[data-src]")) {
                    const raw = img.attributes?.["data-src"] ||
                        img.attributes?.["data-original"] ||
                        img.attributes?.src || "";
                    const full = this.absUrl(raw);
                    if (!full || seen.has(full)) continue;
                    if (/logo|favicon|avatar|loading/i.test(full)) continue;
                    seen.add(full);
                    images.push(full);
                }
                if (!images.length) {
                    throw new Error("未在阅读页解析到正文图片");
                }
                return { images: images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        link: {
            domains: ["www.m206.com", "m206.com", "www.311s.com", "311s.com", "www.mh03.com", "mh03.com"],
            linkToId: (url) => {
                const p = this.normalizePath(url);
                return p.indexOf("/comic_") === 0 ? p : null;
            }
        }
    };
}
