/**
 * ToonSpace (toon.space) Venera 漫画源
 * 版本: 1.0.0
 * 协议: Strapi v5 REST 接口 (master.toonspace.io/api)，国内可直连超清全彩条漫
 *       自动过滤纯视频条目与未解锁空章节，仅展示免登录可读完整话数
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

class ToonSpace extends ComicSource {
    name = "ToonSpace";

    key = "toonspace";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "直连"];

    url = "https://yujunluo.github.io/venera-sources/toonspace.js";

    SITE_URL = "https://toon.space";

    API_URL = "https://master.toonspace.io/api";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    GENRES = {
        "romance": "恋爱 (Romance)",
        "fantasy": "奇幻 (Fantasy)",
        "action": "动作 (Action)",
        "drama": "剧情 (Drama)",
        "thriller": "惊悚 (Thriller)",
        "sci-fi": "科幻 (Sci-Fi)",
        "mystery": "悬疑 (Mystery)",
        "horror": "恐怖 (Horror)",
        "supernatural": "超自然 (Supernatural)",
        "superhero": "超级英雄 (Superhero)",
        "comedy": "喜剧 (Comedy)",
        "boys-love": "耽美 (BL)",
        "girls-love": "百合 (GL)"
    };

    _epPagesCache = {};
    _epKeys = [];

    settings = {
        language: {
            title: "内容语言 (Locale)",
            type: "select",
            options: [
                { value: "zh", text: "中文优先 (zh)" },
                { value: "en", text: "英语全库 (en)" },
                { value: "ja", text: "日语 (ja)" },
                { value: "ko", text: "韩语 (ko)" }
            ],
            default: "zh"
        }
    };

    get currentLocale() {
        return String(this.loadSetting("language") || "zh");
    }

    apiHeaders() {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Origin": "https://toon.space",
            "Referer": "https://toon.space/"
        };
    }

    absoluteUrl(u) {
        const s = String(u || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.SITE_URL + s;
        return "https://" + s;
    }

    cacheEpPages(key, pages) {
        if (!this._epPagesCache[key]) {
            this._epKeys.push(key);
            if (this._epKeys.length > 60) {
                const oldest = this._epKeys.shift();
                delete this._epPagesCache[oldest];
            }
        }
        this._epPagesCache[key] = pages;
    }

    async getJson(url) {
        const res = await Network.get(url, this.apiHeaders());
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("ToonSpace 接口返回非 JSON 数据");
        }
    }

    buildQuery(params) {
        const parts = [];
        for (const [k, v] of params) {
            if (v !== undefined && v !== null && v !== "") {
                parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
            }
        }
        return parts.join("&");
    }

    toonToComic(t, loc) {
        if (!t || !t.urlSlug || !t.title) return null;
        if (t.episodesCount === 0) return null;
        const cover = this.absoluteUrl(t.image && t.image.url);
        if (!cover) return null;
        const genres = Array.isArray(t.genres)
            ? t.genres.map(g => (g && (this.GENRES[g.type] || g.type)) || "").filter(Boolean)
            : [];
        const idStr = loc ? (String(t.urlSlug) + "@" + loc) : String(t.urlSlug);
        return new Comic({
            id: idStr,
            title: String(t.title).trim(),
            subTitle: t.author ? String(t.author).trim() : undefined,
            cover: cover,
            tags: genres
        });
    }

    parseComicId(rawId) {
        const s = String(rawId || "").trim();
        const idx = s.lastIndexOf("@");
        if (idx > 0) {
            return { slug: s.slice(0, idx), locale: s.slice(idx + 1) };
        }
        return { slug: s, locale: this.currentLocale };
    }

    async fetchToonsList(page, sort, keyword, status, genre, localeOverride) {
        const p = Math.max(1, Number(page) || 1);
        const loc = localeOverride || this.currentLocale;
        const params = [
            ["locale", loc],
            ["fields[0]", "title"],
            ["fields[1]", "urlSlug"],
            ["fields[2]", "episodesCount"],
            ["populate[image][fields][0]", "url"],
            ["pagination[page]", p],
            ["pagination[pageSize]", 24],
            ["sort[0]", sort || "viewsCount:desc"]
        ];
        if (keyword && String(keyword).trim()) {
            params.push(["filters[title][$containsi]", String(keyword).trim()]);
        }
        if (status === "true" || status === "false") {
            params.push(["filters[isComplete][$eq]", status]);
        }
        if (genre && genre !== "all") {
            params.push(["filters[genres][type][$eq]", genre]);
        }
        let url = this.API_URL + "/toons?" + this.buildQuery(params);
        let data;
        try {
            data = await this.getJson(url);
        } catch (e) {
            // 若 fields[2]=episodesCount 不被该版本接受则回退去掉该字段
            const fallbackParams = params.filter(pair => pair[0] !== "fields[2]");
            data = await this.getJson(this.API_URL + "/toons?" + this.buildQuery(fallbackParams));
        }
        const list = Array.isArray(data && data.data) ? data.data : [];
        const comics = [];
        for (const item of list) {
            const c = this.toonToComic(item, loc);
            if (c) comics.push(c);
        }
        const pg = data && data.meta && data.meta.pagination;
        const maxPage = (pg && Number.isInteger(pg.pageCount)) ? pg.pageCount : (comics.length >= 24 ? p + 1 : p);
        return { comics: comics, maxPage: maxPage };
    }

    async fetchLatestEpisodesToons(localeOverride) {
        const loc = localeOverride || this.currentLocale;
        const params = [
            ["locale", loc],
            ["fields[0]", "index"],
            ["populate[toon][fields][0]", "title"],
            ["populate[toon][fields][1]", "urlSlug"],
            ["populate[toon][populate][image][fields][0]", "url"],
            ["sort[0]", "releasedAt:desc"],
            ["pagination[pageSize]", 80]
        ];
        const data = await this.getJson(this.API_URL + "/episodes?" + this.buildQuery(params));
        const list = Array.isArray(data && data.data) ? data.data : [];
        const comics = [];
        const seen = {};
        for (const ep of list) {
            const t = ep && ep.toon;
            if (!t || !t.urlSlug || seen[t.urlSlug]) continue;
            const c = this.toonToComic(t, loc);
            if (c) {
                seen[t.urlSlug] = true;
                comics.push(c);
            }
        }
        return { comics: comics, maxPage: 1 };
    }

    explore = [
        {
            title: "热门条漫",
            type: "multiPageComicList",
            load: async (page) => {
                const res = await this.fetchToonsList(page, "viewsCount:desc", "", "", "");
                if (res.comics.length === 0 && this.currentLocale !== "en") {
                    return await this.fetchToonsList(page, "viewsCount:desc", "", "", "", "en");
                }
                return res;
            }
        },
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                const res = await this.fetchLatestEpisodesToons();
                if (res.comics.length === 0 && this.currentLocale !== "en") {
                    return await this.fetchLatestEpisodesToons("en");
                }
                return res;
            }
        }
    ];

    category = {
        title: "ToonSpace",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                categories: [
                    "全部",
                    "恋爱 (Romance)",
                    "奇幻 (Fantasy)",
                    "动作 (Action)",
                    "剧情 (Drama)",
                    "惊悚 (Thriller)",
                    "科幻 (Sci-Fi)",
                    "悬疑 (Mystery)",
                    "超自然 (Supernatural)",
                    "喜剧 (Comedy)",
                    "耽美 (BL)",
                    "百合 (GL)"
                ],
                itemType: "category",
                categoryParams: [
                    "all",
                    "romance",
                    "fantasy",
                    "action",
                    "drama",
                    "thriller",
                    "sci-fi",
                    "mystery",
                    "supernatural",
                    "comedy",
                    "boys-love",
                    "girls-love"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        optionList: [
            {
                label: "排序",
                options: [
                    "viewsCount:desc-按热度",
                    "releasedAt:desc-按最新"
                ]
            },
            {
                label: "状态",
                options: [
                    "all-全部",
                    "false-连载中",
                    "true-已完结"
                ]
            }
        ],
        load: async (category, param, options, page) => {
            const sort = (options && options[0]) ? options[0] : "viewsCount:desc";
            const status = (options && options[1]) ? options[1] : "all";
            const genre = param || "all";
            const res = await this.fetchToonsList(page, sort, "", status === "all" ? "" : status, genre);
            if (res.comics.length === 0 && this.currentLocale !== "en") {
                return await this.fetchToonsList(page, sort, "", status === "all" ? "" : status, genre, "en");
            }
            return res;
        }
    };

    search = {
        optionList: [
            {
                label: "排序",
                options: [
                    "viewsCount:desc-按热度",
                    "releasedAt:desc-按最新"
                ]
            },
            {
                label: "语种范围",
                options: [
                    "auto-当前语言(无结果回退英语库)",
                    "zh-仅中文库",
                    "en-英语全库"
                ]
            }
        ],
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const sort = (options && options[0]) ? options[0] : "viewsCount:desc";
            const scope = (options && options[1]) ? options[1] : "auto";
            if (scope === "en") {
                return await this.fetchToonsList(page, sort, kw, "", "", "en");
            }
            if (scope === "zh") {
                return await this.fetchToonsList(page, sort, kw, "", "", "zh");
            }
            const primary = await this.fetchToonsList(page, sort, kw, "", "", this.currentLocale);
            if (primary.comics.length > 0 || this.currentLocale === "en") {
                return primary;
            }
            return await this.fetchToonsList(page, sort, kw, "", "", "en");
        }
    };

    async fetchToonBySlug(slug, preferredLocale) {
        const localesToTry = [preferredLocale];
        if (preferredLocale !== "en") localesToTry.push("en");
        if (preferredLocale !== "zh" && localesToTry.indexOf("zh") === -1) localesToTry.push("zh");

        for (const loc of localesToTry) {
            const params = [
                ["locale", loc],
                ["filters[urlSlug][$eq]", slug],
                ["populate[image][fields][0]", "url"],
                ["populate[genres][fields][0]", "type"]
            ];
            const data = await this.getJson(this.API_URL + "/toons?" + this.buildQuery(params));
            const item = Array.isArray(data && data.data) ? data.data[0] : null;
            if (item) return { toon: item, locale: loc };
        }
        return null;
    }

    async fetchUnlockedChapters(slug, loc, toonTitle) {
        const allEps = [];
        let page = 1;
        for (let guard = 0; guard < 15; guard++) {
            const params = [
                ["locale", loc],
                ["filters[toon][urlSlug][$eq]", slug],
                ["filters[index][$gte]", "0"],
                ["fields[0]", "index"],
                ["fields[1]", "title"],
                ["fields[2]", "releasedAt"],
                ["populate[pages][fields][0]", "url"],
                ["sort[0]", "index:asc"],
                ["pagination[page]", page],
                ["pagination[pageSize]", 100]
            ];
            const res = await this.getJson(this.API_URL + "/episodes?" + this.buildQuery(params));
            const items = Array.isArray(res && res.data) ? res.data : [];
            for (const ep of items) allEps.push(ep);
            const pg = res && res.meta && res.meta.pagination;
            if (!pg || pg.page >= pg.pageCount) break;
            page++;
        }

        const chapters = new Map();
        const prefix = toonTitle ? (String(toonTitle) + " - ") : "";
        let totalEpisodes = allEps.length;
        for (const ep of allEps) {
            if (!ep || !ep.documentId) continue;
            const rawPages = Array.isArray(ep.pages) ? ep.pages : [];
            const pageUrls = [];
            for (const p of rawPages) {
                const u = this.absoluteUrl(p && p.url);
                if (u) pageUrls.push(u);
            }
            // 仅保留免登录已放开页面数据的章节，避免点进付费锁章出现 0 图报错
            if (pageUrls.length === 0) continue;
            const epKey = String(ep.documentId) + "@" + loc;
            this.cacheEpPages(epKey, pageUrls);
            let chTitle = String(ep.title || ("Episode " + (Number(ep.index) + 1))).trim();
            if (prefix && chTitle.indexOf(prefix) === 0) {
                chTitle = chTitle.slice(prefix.length).trim();
            }
            chapters.set(epKey, chTitle || ("第 " + (chapters.size + 1) + " 话"));
        }
        return { chapters: chapters, totalEpisodes: totalEpisodes };
    }

    comic = {
        loadInfo: async (id) => {
            const parsed = this.parseComicId(id);
            const found = await this.fetchToonBySlug(parsed.slug, parsed.locale);
            if (!found || !found.toon) {
                throw new Error("未找到该作品详情");
            }
            const t = found.toon;
            let activeLoc = found.locale;

            let epInfo = await this.fetchUnlockedChapters(parsed.slug, activeLoc, t.title);
            if (epInfo.chapters.size === 0 && activeLoc !== "en") {
                const enEpInfo = await this.fetchUnlockedChapters(parsed.slug, "en", t.title);
                if (enEpInfo.chapters.size > 0) {
                    epInfo = enEpInfo;
                    activeLoc = "en";
                }
            }
            if (epInfo.chapters.size === 0) {
                throw new Error("该作品暂无可用章节（仅含付费锁定或纯视频内容）");
            }

            const cover = this.absoluteUrl(t.image && t.image.url);
            const tags = {};
            if (t.author) tags["作者"] = [String(t.author).trim()];
            if (Array.isArray(t.genres) && t.genres.length > 0) {
                const gs = t.genres.map(g => (g && (this.GENRES[g.type] || g.type)) || "").filter(Boolean);
                if (gs.length > 0) tags["题材"] = gs;
            }
            if (typeof t.isComplete === "boolean") {
                tags["状态"] = [t.isComplete ? "已完结" : "连载中"];
            }
            tags["语言"] = [activeLoc.toUpperCase()];

            let desc = String(t.description || "").trim();
            if (epInfo.totalEpisodes > epInfo.chapters.size) {
                const note = "（免登录可读 " + epInfo.chapters.size + " / 共 " + epInfo.totalEpisodes + " 话，已自动隐藏未解锁付费章节）";
                desc = desc ? (desc + "\n\n" + note) : note;
            }

            return new ComicDetails({
                title: String(t.title || parsed.slug).trim(),
                subTitle: t.author ? String(t.author).trim() : undefined,
                cover: cover,
                description: desc,
                tags: tags,
                chapters: epInfo.chapters,
                url: this.SITE_URL + "/t/" + parsed.slug
            });
        },

        loadEp: async (comicId, epId) => {
            const rawEp = String(epId || "").trim();
            if (!rawEp) throw new Error("章节 ID 为空");
            if (this._epPagesCache[rawEp] && this._epPagesCache[rawEp].length > 0) {
                return { images: this._epPagesCache[rawEp] };
            }
            const idx = rawEp.lastIndexOf("@");
            const docId = idx > 0 ? rawEp.slice(0, idx) : rawEp;
            const loc = idx > 0 ? rawEp.slice(idx + 1) : this.currentLocale;

            const params = [
                ["locale", loc],
                ["populate[pages][fields][0]", "url"]
            ];
            const res = await this.getJson(this.API_URL + "/episodes/" + encodeURIComponent(docId) + "?" + this.buildQuery(params));
            const rawPages = (res && res.data && Array.isArray(res.data.pages)) ? res.data.pages : [];
            const images = [];
            for (const p of rawPages) {
                const u = this.absoluteUrl(p && p.url);
                if (u) images.push(u);
            }
            if (images.length === 0) {
                throw new Error("该章节为付费锁定状态或暂无图片");
            }
            this.cacheEpPages(rawEp, images);
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Origin": "https://toon.space",
                    "Referer": "https://toon.space/"
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Origin": "https://toon.space",
                    "Referer": "https://toon.space/"
                }
            };
        },

        onClickTag: (namespace, tag) => {
            if (namespace === "题材") {
                for (const k of Object.keys(this.GENRES)) {
                    if (this.GENRES[k] === tag || k === tag) {
                        return {
                            page: "category",
                            attributes: { category: this.GENRES[k], param: k }
                        };
                    }
                }
            }
            return {
                page: "search",
                attributes: { keyword: tag }
            };
        },

        link: {
            domains: ["toon.space", "www.toon.space"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/t\/([^\/?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
