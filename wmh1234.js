/**
 * 漫画1234 (m.wmh1234.com) Venera 漫画源
 * 版本: 1.0.0
 * 实测直出 800×1132 高锐度干净 WebP，自动过滤章节列表中的 APP 导流项并自动跟随阅读器 JS 跳转。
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
        return "触发网站 Cloudflare 人机验证拦截：请切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：请检查代理节点或切换线路后重试" + suffix;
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
        return "网络连接失败：该站需通过代理访问，请检查代理连接设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Wmh1234 extends ComicSource {
    name = "漫画1234";

    key = "wmh1234";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "中文"];

    url = "https://yujunluo.github.io/venera-sources/wmh1234.js";

    HOST = "https://m.wmh1234.com";

    UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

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

    absUrl(raw, base) {
        const u = String(raw || "").trim();
        if (!u) return "";
        if (/^https?:\/\//i.test(u)) return u;
        if (u.indexOf("//") === 0) return "https:" + u;
        const origin = base || this.HOST;
        if (u.indexOf("/") === 0) return origin + u;
        return origin + "/" + u;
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

    parseMangaList(html, page) {
        const doc = new HtmlDocument(html);
        try {
            const comics = [];
            const seen = new Set();
            for (const card of doc.querySelectorAll(".comic-card")) {
                const link = card.querySelector("a.comic-card__link") || card.querySelector("a[href*='/comic/']");
                if (!link) continue;
                const id = this.normalizePath(link.attributes?.href);
                if (!id || seen.has(id)) continue;
                const title = this.text(link.querySelector(".comic-card__title")) || this.text(link);
                const img = link.querySelector("img.comic-card__image") || link.querySelector("img");
                const cover = this.absUrl(img?.attributes?.["data-src"] || img?.attributes?.src);
                if (!title || !cover) continue;
                const sub = this.text(card.querySelector(".comic-card__subtitle, .comic-card__desc"));
                seen.add(id);
                comics.push(new Comic({
                    id: id,
                    title: title,
                    subtitle: sub,
                    cover: cover,
                    tags: []
                }));
            }
            let hasNext = false;
            for (const a of doc.querySelectorAll(".pagination-wrapper a")) {
                const t = this.text(a);
                const href = String(a.attributes?.href || "");
                if ((t.indexOf("下一页") !== -1 || t === ">") && href && href.indexOf("javascript") !== 0) {
                    hasNext = true;
                    break;
                }
            }
            return {
                comics: comics,
                maxPage: hasNext ? (page + 1) : page
            };
        } finally {
            doc.dispose();
        }
    }

    explore = [
        {
            title: "热门排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const path = "/category/order/hits" + (p > 1 ? ("/page/" + p) : "");
                const html = await this.getHtml(path);
                return this.parseMangaList(html, p);
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const path = "/category/order/addtime" + (p > 1 ? ("/page/" + p) : "");
                const html = await this.getHtml(path);
                return this.parseMangaList(html, p);
            }
        }
    ];

    category = {
        title: "漫画1234",
        parts: [
            {
                name: "题材与地区",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "恋爱", "搞笑", "热血", "日漫", "国漫",
                    "都市", "少女", "科幻", "奇幻", "冒险", "校园",
                    "悬疑", "古风", "穿越", "后宫", "玄幻", "其他"
                ],
                categoryParams: [
                    "0", "17", "13", "6", "240", "257",
                    "31", "187", "8", "32", "7", "11",
                    "18", "28", "14", "15", "10", "97"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const genre = String(param || "0");
            const sort = (options && options[0]) || "hits";
            const status = (options && options[1]) || "0";
            let path = "/category";
            if (genre && genre !== "0") {
                path += "/tags/" + encodeURIComponent(genre);
            }
            if (status && status !== "0") {
                path += "/finish/" + encodeURIComponent(status);
            }
            if (sort) {
                path += "/order/" + encodeURIComponent(sort);
            }
            if (p > 1) {
                path += "/page/" + p;
            }
            const html = await this.getHtml(path);
            return this.parseMangaList(html, p);
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "hits-热门人气",
                    "addtime-最近更新",
                    "id-最新上架"
                ]
            },
            {
                label: "状态",
                options: [
                    "0-全部",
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
            const path = "/search/" + encodeURIComponent(q) + (p > 1 ? ("/page/" + p) : "");
            const html = await this.getHtml(path);
            return this.parseMangaList(html, p);
        },
        optionList: []
    };

    comic = {
        loadInfo: async (id) => {
            const mangaPath = this.normalizePath(id);
            if (!mangaPath) throw new Error("无效的漫画 ID");
            const html = await this.getHtml(mangaPath);
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("#mintWorkTitle")) || this.text(doc.querySelector("h1"));
                if (!title) throw new Error("漫画详情标题缺失，该作品可能已下架");

                const coverImg = doc.querySelector("img.mint-work-cover") ||
                    doc.querySelector(".mint-work-header img") ||
                    doc.querySelector(".mint-cover img");
                const cover = this.absUrl(coverImg?.attributes?.src || coverImg?.attributes?.["data-src"]);
                if (!cover) throw new Error("漫画封面缺失");

                const infoPs = doc.querySelectorAll(".mint-work-info p");
                const author = infoPs[0] ? this.text(infoPs[0]).replace(/\s*著$/, "").trim() : "";

                let statusStr = "";
                let genres = [];
                if (infoPs[1]) {
                    const statusTag = infoPs[1].querySelector(".mint-tag");
                    statusStr = this.text(statusTag);
                    const rawLine = this.text(infoPs[1]);
                    genres = rawLine.split(/\s+/).filter(t => t && t !== statusStr);
                }

                const description = this.text(doc.querySelector("#mintIntroPanel > div") || doc.querySelector("#mintIntroPanel"));

                const tags = {};
                if (author) tags["作者"] = [author];
                if (statusStr) tags["状态"] = [statusStr];
                if (genres.length) tags["题材"] = genres;

                const chapters = new Map();
                const chItems = [];
                const seenCh = new Set();
                // 源站底部会混入公告/推广伪章节（"预售开始""上线！""福利狂送"等），需剔除
                const NOT_CHAPTER = /预售|上线|福利|传奇|必看|公告|通知|活动|出品|周边|抽奖|新书|单行本|小说|爆更/;
                for (const a of doc.querySelectorAll(".mint-chapter-grid a")) {
                    const chTitle = this.text(a);
                    // 过滤源站底部的 APP 下载诱导伪章节
                    if (!chTitle || chTitle.indexOf("APP") !== -1) continue;
                    if (NOT_CHAPTER.test(chTitle)) continue;
                    const chPath = this.normalizePath(a.attributes?.href);
                    if (chPath && !seenCh.has(chPath)) {
                        seenCh.add(chPath);
                        chItems.push({ path: chPath, title: chTitle });
                    }
                }
                // 源站列表是"最新在前"的倒序，直接塞 Map 会导致章节错乱（132、121、179 混排）。
                // 按话数升序重排：序章/预告 → 正篇 1..N → 特别篇/番外（按数字）
                const chOrder = (t) => {
                    const s = String(t || "");
                    const n = s.match(/(\d+(?:\.\d+)?)/);
                    const num = n ? parseFloat(n[1]) : 0;
                    if (/特别篇|番外|外传/.test(s)) return (num > 0 ? 100000 + num : 109999);
                    if (/序章/.test(s)) return -200000 + num;
                    if (/预告/.test(s)) return 200000 + num;
                    return num;
                };
                chItems.sort((a, b) => chOrder(a.title) - chOrder(b.title));
                for (const it of chItems) {
                    chapters.set(it.path, it.title);
                }
                if (!chapters.size) {
                    throw new Error("未获取到有效章节列表");
                }

                const recommend = [];
                const seenRec = new Set();
                for (const sec of doc.querySelectorAll(".mint-section")) {
                    const h2Text = this.text(sec.querySelector("h2"));
                    if (h2Text.indexOf("喜欢这部的也在看") === -1 && h2Text.indexOf("推荐") === -1) continue;
                    for (const card of sec.querySelectorAll(".mint-cover-card")) {
                        const rHref = card.attributes?.href || card.querySelector("a")?.attributes?.href || "";
                        const rid = this.normalizePath(rHref);
                        if (!rid || rid === mangaPath || seenRec.has(rid)) continue;
                        const rTitle = this.text(card.querySelector("h3"));
                        const rImg = card.querySelector("img");
                        const rCover = this.absUrl(rImg?.attributes?.src || rImg?.attributes?.["data-src"]);
                        if (rTitle && rCover) {
                            seenRec.add(rid);
                            recommend.push(new Comic({ id: rid, title: rTitle, cover: rCover, tags: [] }));
                        }
                    }
                }

                return new ComicDetails({
                    title: title,
                    subtitle: author,
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    recommend: recommend,
                    url: this.HOST + mangaPath
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const chPath = this.normalizePath(epId);
            if (!chPath) throw new Error("无效的章节路径");
            const mangaUrl = comicId ? (this.HOST + this.normalizePath(comicId)) : (this.HOST + "/");
            let currentUrl = this.HOST + chPath;
            let html = await this.getHtml(currentUrl, mangaUrl);

            // 处理阅读页 location.replace("https://...") 独立阅读器域名跳转
            const repMatch = html.match(/replace\(\s*["'](https?:\/\/[^"']+)["']\s*\)/);
            if (repMatch && repMatch[1]) {
                const redirectedUrl = repMatch[1];
                html = await this.getHtml(redirectedUrl, currentUrl);
                currentUrl = redirectedUrl;
            }

            const originMatch = currentUrl.match(/^(https?:\/\/[^/]+)/i);
            const currentOrigin = originMatch ? originMatch[1] : this.HOST;

            const doc = new HtmlDocument(html);
            try {
                const images = [];
                for (const img of doc.querySelectorAll("img.reader-image, .reader-container img")) {
                    const u = this.absUrl(img.attributes?.["data-src"] || img.attributes?.src, currentOrigin);
                    if (u) {
                        images.push(u + "#ref=" + encodeURIComponent(currentUrl));
                    }
                }
                if (!images.length) {
                    throw new Error("未在阅读页解析到正文图片");
                }
                return { images: images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            const raw = String(url || "");
            const idx = raw.indexOf("#ref=");
            let cleanUrl = raw;
            let referer = this.HOST + "/";
            if (idx !== -1) {
                cleanUrl = raw.slice(0, idx);
                referer = decodeURIComponent(raw.slice(idx + 5));
            } else if (epId) {
                referer = this.HOST + this.normalizePath(epId);
            }
            return {
                url: cleanUrl,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
                }
            };
        },

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
            }
        }),

        link: {
            domains: ["m.wmh1234.com", "www.wmh1234.com", "wmh1234.com"],
            linkToId: (url) => {
                const p = this.normalizePath(url);
                return p.indexOf("/comic/") === 0 ? p : null;
            }
        }
    };
}
