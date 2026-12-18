/**
 * 花咔漫畫 (app.huakacomic.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: BFF JSON 接口 (/api/bff/*)，阅读页采用 mediaSize=read_hd 超清 WebP 原图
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

class HuakaComic extends ComicSource {
    name = "花咔漫畫";

    key = "huakacomic";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "中文"];

    url = "https://yujunluo.github.io/venera-sources/huakacomic.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    LANGUAGES = {
        "zh_cn": "简体中文",
        "zh_tw": "繁体中文",
        "ja": "日语",
        "ko": "韩语",
        "en": "英语",
        "other": "其他"
    };

    _cursors = {};

    settings = {
        domains: {
            title: "选择域名",
            type: "select",
            options: [
                { value: "https://app.huakacomic.com", text: "app.huakacomic.com (主站)" }
            ],
            default: "https://app.huakacomic.com"
        }
    };

    get baseUrl() {
        const d = this.loadSetting("domains");
        return String(d || "https://app.huakacomic.com").replace(/\/+$/, "");
    }

    get apiUrl() {
        return this.baseUrl + "/api/bff";
    }

    apiHeaders() {
        const base = this.baseUrl;
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Origin": base,
            "Referer": base + "/zh-CN"
        };
    }

    absoluteUrl(u) {
        const s = String(u || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return this.baseUrl + "/" + s;
    }

    async getJson(url) {
        const res = await Network.get(url, this.apiHeaders());
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let parsed;
        try {
            parsed = JSON.parse(res.body);
        } catch (e) {
            throw new Error("花咔漫畫接口返回非 JSON 数据，请检查代理节点");
        }
        if (!parsed || typeof parsed !== "object" || !parsed.data) {
            throw new Error("花咔漫畫接口数据结构异常");
        }
        return parsed.data;
    }

    toComic(c) {
        if (!c || !c.id || !c.title) return null;
        const rawThumb = String(c.thumbnailUrl || "").replace("_thumb.", "_read.");
        const cover = this.absoluteUrl(rawThumb);
        if (!cover) return null;
        const authors = Array.isArray(c.authors) ? c.authors.filter(Boolean).join(", ") : "";
        const cats = Array.isArray(c.categories) ? c.categories : [];
        const cTags = Array.isArray(c.tags) ? c.tags : [];
        const mergedTags = [];
        const seen = {};
        for (const t of cats.concat(cTags)) {
            const s = String(t || "").trim();
            if (s && !seen[s]) {
                seen[s] = true;
                mergedTags.push(s);
                if (mergedTags.length >= 6) break;
            }
        }
        return new Comic({
            id: String(c.id),
            title: String(c.title).trim(),
            subTitle: authors || String(c.huaCode || ""),
            cover: cover,
            tags: mergedTags,
            description: c.huaCode ? ("花号: " + c.huaCode) : ""
        });
    }

    async fetchPagedComics(baseListUrl, page) {
        const p = Math.max(1, Number(page) || 1);
        let reqUrl = baseListUrl;
        if (p > 1) {
            let token = this._cursors[baseListUrl + ":" + p];
            if (!token) {
                // 自动从第 1 页补齐游标
                let curToken = null;
                for (let step = 1; step < p && step <= 10; step++) {
                    const stepUrl = curToken
                        ? (baseListUrl + "&pageToken=" + encodeURIComponent(curToken))
                        : baseListUrl;
                    const stepData = await this.getJson(stepUrl);
                    curToken = stepData.nextPageToken || null;
                    if (!curToken) {
                        return { comics: [], maxPage: step };
                    }
                    this._cursors[baseListUrl + ":" + (step + 1)] = curToken;
                }
                token = curToken;
            }
            if (!token) return { comics: [], maxPage: p - 1 };
            reqUrl = baseListUrl + "&pageToken=" + encodeURIComponent(token);
        }
        const data = await this.getJson(reqUrl);
        if (data.nextPageToken) {
            this._cursors[baseListUrl + ":" + (p + 1)] = data.nextPageToken;
        }
        const rawList = Array.isArray(data.comics) ? data.comics : [];
        const comics = [];
        for (const item of rawList) {
            const comic = this.toComic(item);
            if (comic) comics.push(comic);
        }
        return {
            comics: comics,
            maxPage: data.nextPageToken ? (p + 1) : p
        };
    }

    async resolveComicId(idOrCode) {
        const raw = String(idOrCode || "").trim();
        if (/^[0-9a-f]{24}$/i.test(raw)) return raw;
        const mCode = raw.match(/HC\d+/i);
        if (mCode) {
            const code = mCode[0].toUpperCase();
            const data = await this.getJson(this.apiUrl + "/comic-search?pageSize=10&query=" + encodeURIComponent(code));
            const list = Array.isArray(data.comics) ? data.comics : [];
            for (const c of list) {
                if (String(c.huaCode || "").toUpperCase() === code && c.id) {
                    return String(c.id);
                }
            }
            if (list.length > 0 && list[0].id) return String(list[0].id);
        }
        const mHex = raw.match(/[0-9a-f]{24}/i);
        if (mHex) return mHex[0];
        return raw;
    }

    explore = [
        {
            title: "最多阅读",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchPagedComics(this.apiUrl + "/comics?pageSize=25&sort=most_read", page);
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchPagedComics(this.apiUrl + "/comics?pageSize=25&sort=updated", page);
            }
        },
        {
            title: "最多收藏",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchPagedComics(this.apiUrl + "/comics?pageSize=25&sort=most_bookmarked", page);
            }
        }
    ];

    category = {
        title: "花咔漫畫",
        parts: [
            {
                name: "榜单",
                type: "fixed",
                categories: ["最近更新", "热门漫画", "最多收藏", "最多点赞"],
                itemType: "category",
                categoryParams: ["sort:updated", "sort:most_read", "sort:most_bookmarked", "sort:most_liked"]
            },
            {
                name: "语言分区",
                type: "fixed",
                categories: ["简体中文", "繁体中文", "日语", "韩语", "英语"],
                itemType: "category",
                categoryParams: ["lang:zh_cn", "lang:zh_tw", "lang:ja", "lang:ko", "lang:en"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        optionList: [
            {
                label: "排序",
                options: [
                    "most_read-最多阅读",
                    "latest-最近更新",
                    "most_bookmarked-最多收藏",
                    "most_liked-最多点赞"
                ],
                notShowWhen: ["最近更新", "热门漫画", "最多收藏", "最多点赞"]
            },
            {
                label: "状态",
                options: [
                    "all-全部",
                    "false-连载中",
                    "true-已完结"
                ],
                notShowWhen: ["最近更新", "热门漫画", "最多收藏", "最多点赞"]
            }
        ],
        load: async (category, param, options, page) => {
            const pStr = String(param || "");
            if (pStr.indexOf("sort:") === 0) {
                const sortVal = pStr.slice(5) || "most_read";
                return await this.fetchPagedComics(this.apiUrl + "/comics?pageSize=25&sort=" + encodeURIComponent(sortVal), page);
            }
            const sortOpt = (options && options[0]) ? options[0] : "most_read";
            const statusOpt = (options && options[1]) ? options[1] : "all";
            let url = this.apiUrl + "/comic-search?pageSize=25&sort=" + encodeURIComponent(sortOpt);
            if (pStr.indexOf("lang:") === 0) {
                url += "&languages=" + encodeURIComponent(pStr.slice(5));
            } else if (category) {
                url += "&categories=" + encodeURIComponent(category);
            }
            if (statusOpt === "true" || statusOpt === "false") {
                url += "&finished=" + statusOpt;
            }
            return await this.fetchPagedComics(url, page);
        }
    };

    search = {
        optionList: [
            {
                label: "排序",
                options: [
                    "relevance-相关度",
                    "latest-最近更新",
                    "most_read-最多阅读",
                    "most_bookmarked-最多收藏",
                    "most_liked-最多点赞"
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
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const sortOpt = (options && options[0]) ? options[0] : (kw ? "relevance" : "most_read");
            const statusOpt = (options && options[1]) ? options[1] : "all";
            if (!kw && statusOpt === "all") {
                const fallbackSort = sortOpt === "relevance" ? "most_read" : (sortOpt === "latest" ? "updated" : sortOpt);
                return await this.fetchPagedComics(this.apiUrl + "/comics?pageSize=25&sort=" + encodeURIComponent(fallbackSort), page);
            }
            let url = this.apiUrl + "/comic-search?pageSize=25&sort=" + encodeURIComponent(sortOpt);
            if (kw) url += "&query=" + encodeURIComponent(kw);
            if (statusOpt === "true" || statusOpt === "false") {
                url += "&finished=" + statusOpt;
            }
            return await this.fetchPagedComics(url, page);
        }
    };

    comic = {
        loadInfo: async (id) => {
            const cid = await this.resolveComicId(id);
            const detailData = await this.getJson(this.apiUrl + "/comics/" + encodeURIComponent(cid));
            const c = detailData.comic;
            if (!c) throw new Error("未找到该漫画详情");

            const rawThumb = String(c.thumbnailUrl || "").replace("_thumb.", "_read.");
            const cover = this.absoluteUrl(rawThumb);

            const tags = {};
            if (Array.isArray(c.authors) && c.authors.length > 0) {
                tags["作者"] = c.authors.map(x => String(x || "").trim()).filter(Boolean);
            }
            if (Array.isArray(c.categories) && c.categories.length > 0) {
                tags["分类"] = c.categories.map(x => String(x || "").trim()).filter(Boolean);
            }
            if (Array.isArray(c.tags) && c.tags.length > 0) {
                tags["标签"] = c.tags.map(x => String(x || "").trim()).filter(Boolean);
            }
            if (Array.isArray(c.translationTeams) && c.translationTeams.length > 0) {
                tags["汉化组"] = c.translationTeams.map(x => String(x || "").trim()).filter(Boolean);
            }
            if (Array.isArray(c.languages) && c.languages.length > 0) {
                tags["语言"] = c.languages.map(k => this.LANGUAGES[k] || String(k)).filter(Boolean);
            }
            tags["状态"] = [c.finished ? "已完结" : "连载中"];

            // 拉取全部章节（源站默认降序，反转为正序阅读）
            const allEps = [];
            let epToken = null;
            for (let guard = 0; guard < 20; guard++) {
                let epUrl = this.apiUrl + "/episodes?comicId=" + encodeURIComponent(cid) + "&sortOrder=desc&pageSize=50";
                if (epToken) epUrl += "&pageToken=" + encodeURIComponent(epToken);
                const epData = await this.getJson(epUrl);
                const list = Array.isArray(epData.episodes) ? epData.episodes : [];
                for (const ep of list) allEps.push(ep);
                epToken = epData.nextPageToken || null;
                if (!epToken) break;
            }
            if (allEps.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const chapters = new Map();
            for (let i = allEps.length - 1; i >= 0; i--) {
                const ep = allEps[i];
                if (!ep || !ep.id) continue;
                const epTitle = String(ep.title || ("第 " + (allEps.length - i) + " 话")).trim();
                chapters.set(String(ep.id), epTitle);
            }

            // 推荐作品（失败不影响主流程）
            let recommend = [];
            try {
                const recData = await this.getJson(this.apiUrl + "/recommendations/comics/" + encodeURIComponent(cid));
                if (Array.isArray(recData.comics)) {
                    recommend = recData.comics.map(item => this.toComic(item)).filter(Boolean);
                }
            } catch (e) {}

            const stats = [];
            if (c.huaCode) stats.push("花号: " + c.huaCode);
            if (typeof c.totalReads === "number") stats.push(c.totalReads + " 阅读");
            if (typeof c.totalLikes === "number") stats.push(c.totalLikes + " 点赞");
            if (typeof c.totalBookmarks === "number") stats.push(c.totalBookmarks + " 收藏");
            const descBody = String(c.description || "").trim();
            const fullDesc = [stats.join(" · "), descBody].filter(Boolean).join("\n\n");

            const latestCreated = allEps[0] && allEps[0].createdAt ? String(allEps[0].createdAt).slice(0, 10) : "";

            return new ComicDetails({
                title: String(c.title || "").trim(),
                subTitle: (tags["作者"] && tags["作者"].join(", ")) || String(c.huaCode || ""),
                cover: cover,
                description: fullDesc,
                tags: tags,
                chapters: chapters,
                recommend: recommend,
                uploader: detailData.creator && detailData.creator.displayName ? String(detailData.creator.displayName) : undefined,
                likesCount: Number.isInteger(c.totalLikes) ? c.totalLikes : undefined,
                updateTime: latestCreated || undefined,
                url: this.baseUrl + "/zh-CN/comics/" + (c.huaCode || cid)
            });
        },

        loadEp: async (comicId, epId) => {
            const targetEp = String(epId || "").trim();
            if (!targetEp) throw new Error("章节 ID 为空");
            const images = [];
            let token = null;
            for (let guard = 0; guard < 30; guard++) {
                let url = this.apiUrl + "/comic-pages?episodeId=" + encodeURIComponent(targetEp) + "&pageSize=50&mediaSize=read_hd";
                if (token) url += "&pageToken=" + encodeURIComponent(token);
                const data = await this.getJson(url);
                const pages = Array.isArray(data.pages) ? data.pages : [];
                for (const p of pages) {
                    const u = this.absoluteUrl(p && p.mediaUrl);
                    if (u) images.push(u);
                }
                token = data.nextPageToken || null;
                if (!token) break;
            }
            if (images.length === 0) {
                throw new Error("未获取到章节图片");
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Origin": this.baseUrl,
                    "Referer": this.baseUrl + "/zh-CN"
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Origin": this.baseUrl,
                    "Referer": this.baseUrl + "/zh-CN"
                }
            };
        },

        onClickTag: (namespace, tag) => {
            if (namespace === "分类") {
                return {
                    page: "category",
                    attributes: { category: tag }
                };
            }
            return {
                page: "search",
                attributes: { keyword: tag }
            };
        },

        link: {
            domains: ["app.huakacomic.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/comics\/([^\/?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
