/**
 * 漫畫狗 (dogemanga.com) Venera 漫画源
 * 版本: 1.0.0
 * 站点在国内直连网络下免盾直出 1061×1592 超清高锐度 JPEG 原图。
 * 注意：详情页使用默认路径 /m/<id>（不附加 ?l=en 以避免触发源站 503），列表自动过滤已下架空卡片。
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
        return "触发 Cloudflare 拦截（该站在国内直连下免盾，海外代理 IP 可能被拦）：请切回直连分流或更换节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：该站对国内直连友好，若开启了全局代理请将该站设为直连" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "浏览请求过快触发 Cloudflare 限流（HTTP 429），请稍候几秒再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时繁忙或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到漫畫狗服务器，请检查网络连接" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class DogeManga extends ComicSource {
    name = "漫畫狗";

    key = "dogemanga";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "日漫", "中文", "仅国内"];

    url = "https://yujunluo.github.io/venera-sources/dogemanga.js";

    HOST = "https://dogemanga.com";

    SEARCH_PAGE_SIZE = 24;

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    _cursorCache = {};

    headers(referer, isXhr) {
        const h = {
            "User-Agent": this.UA,
            "Accept": isXhr ? "application/json, text/javascript, */*; q=0.01" : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-TW,zh-CN;q=0.9,zh;q=0.8,en;q=0.7",
            "Referer": referer || (this.HOST + "/")
        };
        if (isXhr) {
            h["X-Requested-With"] = "XMLHttpRequest";
        }
        return h;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absUrl(raw) {
        const u = String(raw || "").trim();
        if (!u) return "";
        if (/^https?:\/\//i.test(u)) return u;
        if (u.indexOf("//") === 0) return "https:" + u;
        if (u.indexOf("/") === 0) return this.HOST + u;
        return this.HOST + "/" + u;
    }

    extractMangaId(raw) {
        const s = String(raw || "").trim();
        const m = s.match(/(?:^|\/)m\/([A-Za-z0-9_-]+)(?:[/?#].*)?$/);
        if (m) return m[1];
        if (/^[A-Za-z0-9_-]+$/.test(s)) return s;
        throw new Error("无效的漫画 ID: " + raw);
    }

    extractChapterId(raw) {
        const s = String(raw || "").trim();
        const m = s.match(/(?:^|\/)p\/([A-Za-z0-9_-]+)(?:[/?#].*)?$/);
        if (m) return m[1];
        if (/^[A-Za-z0-9_-]+$/.test(s)) return s;
        throw new Error("无效的章节 ID: " + raw);
    }

    async fetchCards(urlStr) {
        const target = this.absUrl(urlStr);
        const res = await Network.get(target, this.headers(this.HOST + "/", true));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let dto;
        try {
            dto = JSON.parse(res.body);
        } catch (_) {
            throw new Error("源站列表接口返回了非 JSON 数据，可能触发了人机验证");
        }
        const cardsHtml = Array.isArray(dto.manga_cards) ? dto.manga_cards.join("") : "";
        const doc = new HtmlDocument(cardsHtml);
        try {
            const comics = [];
            const seen = new Set();
            for (const card of doc.querySelectorAll(".site-card[data-manga-id]")) {
                const id = String(card.attributes?.["data-manga-id"] || "").trim();
                const title = this.text(card.querySelector(".site-card__manga-title"));
                // 源站对已隐藏/下架作品会保留空卡片，必须跳过
                if (!id || !title || seen.has(id)) continue;
                const img = card.querySelector("img.card-img-top") || card.querySelector("img");
                const cover = this.absUrl(img?.attributes?.src || img?.attributes?.["data-src"]) ||
                    (this.HOST + "/images/manga-thumbnails/" + id + ".jpg");
                const latest = this.text(card.querySelector(".site-card__latest-chapter, small"));
                seen.add(id);
                comics.push(new Comic({
                    id: id,
                    title: title,
                    cover: cover,
                    subtitle: latest,
                    tags: []
                }));
            }
            const nextUrl = dto.next ? this.absUrl(dto.next) : null;
            return { comics, nextUrl };
        } finally {
            doc.dispose();
        }
    }

    async fetchPagedStream(streamKey, firstUrl, page) {
        const p = page || 1;
        let reqUrl;
        if (p === 1) {
            reqUrl = firstUrl;
        } else {
            reqUrl = this._cursorCache[streamKey + ":" + p] || (firstUrl + (firstUrl.indexOf("?") === -1 ? "?" : "&") + "o=" + ((p - 1) * this.SEARCH_PAGE_SIZE));
        }
        const { comics, nextUrl } = await this.fetchCards(reqUrl);
        if (nextUrl) {
            this._cursorCache[streamKey + ":" + (p + 1)] = nextUrl;
        }
        return {
            comics: comics,
            maxPage: nextUrl ? (p + 1) : p
        };
    }

    explore = [
        {
            title: "熱門連載",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchPagedStream("popular", this.HOST + "/_search", page);
            }
        },
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchPagedStream("latest", this.HOST + "/_search?s=1", page);
            }
        }
    ];

    category = {
        title: "漫畫狗",
        parts: [
            {
                name: "榜單與更新",
                type: "fixed",
                itemType: "category",
                categories: ["熱門漫畫", "最新更新"],
                categoryParams: ["popular", "latest"]
            },
            {
                name: "熱門題材檢索",
                type: "fixed",
                itemType: "category",
                categories: ["戀愛", "校園", "冒險", "奇幻", "搞笑", "懸疑", "異世界", "少女", "熱血", "百合"],
                categoryParams: ["q:戀愛", "q:校園", "q:冒險", "q:奇幻", "q:搞笑", "q:懸疑", "q:異世界", "q:少女", "q:熱血", "q:百合"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const key = String(param || "popular");
            if (key === "popular") {
                return await this.fetchPagedStream("cat_popular", this.HOST + "/_search", p);
            }
            if (key === "latest") {
                return await this.fetchPagedStream("cat_latest", this.HOST + "/_search?s=1", p);
            }
            if (key.indexOf("q:") === 0) {
                const kw = key.slice(2);
                const offsetParam = p > 1 ? ("&o=" + ((p - 1) * this.SEARCH_PAGE_SIZE)) : "";
                const { comics, nextUrl } = await this.fetchCards(this.HOST + "/_search?q=" + encodeURIComponent(kw) + offsetParam);
                return {
                    comics: comics,
                    maxPage: nextUrl ? (p + 1) : p
                };
            }
            return await this.fetchPagedStream("cat_default", this.HOST + "/_search", p);
        },
        optionList: []
    };

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) throw new Error("请输入搜索关键词");
            const p = page || 1;
            const offsetParam = p > 1 ? ("&o=" + ((p - 1) * this.SEARCH_PAGE_SIZE)) : "";
            const target = this.HOST + "/_search?q=" + encodeURIComponent(q) + offsetParam;
            const { comics, nextUrl } = await this.fetchCards(target);
            return {
                comics: comics,
                maxPage: nextUrl ? (p + 1) : p
            };
        },
        optionList: []
    };

    comic = {
        loadInfo: async (id) => {
            const mid = this.extractMangaId(id);
            const pageUrl = this.HOST + "/m/" + mid;
            const res = await Network.get(pageUrl, this.headers(this.HOST + "/", false));
            if (res.status !== 200) {
                throw new Error(__wbHttpErr(res));
            }
            const doc = new HtmlDocument(res.body);
            try {
                const card = doc.querySelector(".site-main-content > .site-card") || doc.querySelector(".site-card");
                if (!card) throw new Error("漫画详情结构缺失，该作品可能已下架");

                const title = this.text(card.querySelector(".site-card__manga-title"));
                if (!title) throw new Error("漫画标题缺失，该作品可能已下架");

                const authors = card.querySelectorAll("h4 a").map(a => this.text(a)).filter(Boolean);
                const description = this.text(card.querySelector(".site-card__brief"));
                const cover = this.absUrl(card.querySelector("img.site-manga__cover-image")?.attributes?.src) ||
                    (this.HOST + "/images/manga-thumbnails/" + mid + ".jpg");

                const smallInfo = this.text(card.querySelector("small"));
                let statusStr = "";
                if (/Ongoing|連載中|连载中/i.test(smallInfo)) {
                    statusStr = "連載中";
                } else if (/Finished|完結|完结/i.test(smallInfo)) {
                    statusStr = "已完結";
                }

                const tags = {};
                if (authors.length) tags["作者"] = authors;
                if (statusStr) tags["狀態"] = [statusStr];

                const rawChapters = [];
                const seenCh = new Set();
                for (const link of doc.querySelectorAll("#site-manga__tab-pane-all .site-manga-thumbnail__link")) {
                    const href = link.attributes?.href || "";
                    if (href.indexOf("/p/") === -1) continue;
                    const cid = this.extractChapterId(href);
                    const chTitle = this.text(link.querySelector("span.text-center")) || this.text(link);
                    if (!cid || !chTitle || seenCh.has(cid)) continue;
                    seenCh.add(cid);
                    rawChapters.push({ cid, title: chTitle });
                }
                if (!rawChapters.length) {
                    throw new Error("该漫画暂无可阅读章节");
                }
                // 页面默认最新话在前，反转为从第 1 话到最新话
                const chapters = new Map();
                for (let i = rawChapters.length - 1; i >= 0; i--) {
                    chapters.set(rawChapters[i].cid, rawChapters[i].title);
                }

                return new ComicDetails({
                    title: title,
                    subtitle: authors.join(", "),
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    url: pageUrl
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const cid = this.extractChapterId(epId);
            const referer = comicId ? (this.HOST + "/m/" + this.extractMangaId(comicId)) : (this.HOST + "/");
            const pageUrl = this.HOST + "/p/" + cid;
            const res = await Network.get(pageUrl, this.headers(referer, false));
            if (res.status !== 200) {
                throw new Error(__wbHttpErr(res));
            }
            const doc = new HtmlDocument(res.body);
            try {
                const images = [];
                for (const img of doc.querySelectorAll("img.site-reader__image[data-page-image-url], img[data-page-image-url]")) {
                    const u = this.absUrl(img.attributes?.["data-page-image-url"]);
                    if (u) images.push(u);
                }
                if (!images.length) {
                    throw new Error("未在章节页解析到图片地址");
                }
                return { images: images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            let referer = this.HOST + "/";
            try {
                if (epId) referer = this.HOST + "/p/" + this.extractChapterId(epId);
            } catch (_) {}
            return {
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
            domains: ["dogemanga.com", "www.dogemanga.com"],
            linkToId: (url) => {
                try {
                    return this.extractMangaId(url);
                } catch (_) {
                    return null;
                }
            }
        }
    };
}
