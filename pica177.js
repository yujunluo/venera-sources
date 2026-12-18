/**
 * 177漫畫 (www.177pica.com) Venera 漫画源
 * 版本: 1.0.1
 * 协议: WordPress REST (?rest_route=/wp/v2/posts) 接口直取整本多页合并高清原图 + 侧栏热门榜单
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

class Pica177 extends ComicSource {
    name = "177漫畫";

    key = "pica177";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "中文"];

    url = "https://yujunluo.github.io/venera-sources/pica177.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    CATEGORIES = [
        { name: "中文成人H漫畫", id: 30, path: "html/category/tt" },
        { name: "日文成人H漫畫", id: 24, path: "html/category/jj" },
        { name: "全彩CG", id: 32, path: "html/category/cg" },
        { name: "全彩CG(中文全彩)", id: 36, path: "html/category/cg/cg-cn" },
        { name: "全彩CG(日文全彩)", id: 37, path: "html/category/cg/cg-jp" },
        { name: "全彩CG(純圖無字)", id: 35, path: "html/category/cg/cg-no" }
    ];

    _postCache = {};
    _postKeys = [];

    settings = {
        domains: {
            title: "选择域名",
            type: "select",
            options: [
                { value: "https://www.177pica.com", text: "www.177pica.com (主站)" },
                { value: "https://177pica.com", text: "177pica.com (镜像)" }
            ],
            default: "https://www.177pica.com"
        }
    };

    get baseUrl() {
        const d = this.loadSetting("domains");
        return String(d || "https://www.177pica.com").replace(/\/+$/, "");
    }

    headers(acceptJson) {
        return {
            "User-Agent": this.UA,
            "Accept": acceptJson
                ? "application/json, text/plain, */*"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-TW,zh-CN;q=0.9,zh;q=0.8,en;q=0.7",
            "Referer": this.baseUrl + "/"
        };
    }

    toSecureUrl(u) {
        let s = String(u || "").trim();
        if (!s) return "";
        // 如果是 timthumb.php?src=... 裁剪缩略图，还原底层高清原图 URL
        const mThumb = s.match(/[?&]src=([^&]+)/i);
        if (mThumb && s.indexOf("timthumb.php") !== -1) {
            try {
                s = decodeURIComponent(mThumb[1]);
            } catch (e) {
                s = mThumb[1];
            }
        }
        if (s.indexOf("//") === 0) s = "https:" + s;
        else if (s.indexOf("http://") === 0) s = "https://" + s.slice(7);
        else if (s.indexOf("/") === 0) s = this.baseUrl + s;
        return /^https?:\/\//i.test(s) ? s : "";
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&#039;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&")
            .replace(/\s+/g, " ")
            .trim();
    }

    extractImagesFromHtml(html) {
        const doc = new HtmlDocument(String(html || ""));
        try {
            const imgs = [];
            const seen = {};
            for (const el of doc.querySelectorAll("img")) {
                const attrs = el.attributes || {};
                const raw = attrs["data-lazy-src"] || attrs["data-src"] || attrs.src || "";
                const u = this.toSecureUrl(raw);
                if (u && !seen[u]) {
                    seen[u] = true;
                    imgs.push(u);
                }
            }
            return imgs;
        } finally {
            doc.dispose();
        }
    }

    cachePost(id, postData) {
        const key = String(id);
        if (!this._postCache[key]) {
            this._postKeys.push(key);
            if (this._postKeys.length > 16) {
                const oldest = this._postKeys.shift();
                delete this._postCache[oldest];
            }
        }
        this._postCache[key] = postData;
    }

    normalizeId(raw) {
        const s = String(raw || "").trim();
        if (/^\d+$/.test(s)) return s;
        const mQuery = s.match(/[?&]p=(\d+)/);
        if (mQuery) return mQuery[1];
        const mHtml = s.match(/\/(\d+)\.html/i);
        if (mHtml) return mHtml[1];
        return s;
    }

    categoryNamesByIds(ids) {
        if (!Array.isArray(ids)) return [];
        const names = [];
        for (const cid of ids) {
            const found = this.CATEGORIES.find(c => c.id === Number(cid));
            if (found && names.indexOf(found.name) === -1) {
                names.push(found.name);
            }
        }
        return names;
    }

    postToComic(p) {
        if (!p || !p.id) return null;
        const title = this.unescapeHtml(p.title && p.title.rendered);
        if (!title) return null;
        const images = this.extractImagesFromHtml(p.content && p.content.rendered);
        if (images.length === 0) return null;
        const catNames = this.categoryNamesByIds(p.categories);
        const parsed = {
            id: String(p.id),
            title: title,
            dateGmt: String(p.date_gmt || "").slice(0, 10),
            categories: catNames,
            images: images,
            link: p.link || (this.baseUrl + "/?p=" + p.id)
        };
        this.cachePost(parsed.id, parsed);
        return new Comic({
            id: parsed.id,
            title: parsed.title,
            subTitle: images.length + "P",
            cover: images[0],
            tags: catNames,
            description: parsed.dateGmt
        });
    }

    async fetchRestPosts(extraQuery, page) {
        const p = Math.max(1, Number(page) || 1);
        const url = this.baseUrl + "/?rest_route=" + encodeURIComponent("/wp/v2/posts") +
            "&per_page=15&page=" + p +
            "&_fields=id,title,date_gmt,categories,content,link" +
            (extraQuery || "");
        const res = await Network.get(url, this.headers(true));
        if (res.status === 400 && String(res.body || "").indexOf("rest_post_invalid_page_number") !== -1) {
            return { comics: [], maxPage: Math.max(1, p - 1) };
        }
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let arr;
        try {
            arr = JSON.parse(res.body);
        } catch (e) {
            throw new Error("177漫畫 REST 接口返回非 JSON 响应");
        }
        if (!Array.isArray(arr)) return { comics: [], maxPage: 1 };
        const hdrs = res.headers || {};
        const totalPagesRaw = hdrs["x-wp-totalpages"] || hdrs["X-WP-TotalPages"];
        const totalPages = parseInt(String(totalPagesRaw || ""), 10);
        const comics = [];
        for (const item of arr) {
            const c = this.postToComic(item);
            if (c) comics.push(c);
        }
        return {
            comics: comics,
            maxPage: (!isNaN(totalPages) && totalPages >= 1) ? totalPages : (comics.length >= 15 ? p + 1 : p)
        };
    }

    async fetchPostDetail(id) {
        const pid = this.normalizeId(id);
        if (this._postCache[pid] && this._postCache[pid].images && this._postCache[pid].images.length > 0) {
            return this._postCache[pid];
        }
        const url = this.baseUrl + "/?rest_route=" + encodeURIComponent("/wp/v2/posts/" + pid) +
            "&_fields=id,title,date_gmt,categories,content,link";
        const res = await Network.get(url, this.headers(true));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let p;
        try {
            p = JSON.parse(res.body);
        } catch (e) {
            throw new Error("177漫畫详情接口返回非 JSON 响应");
        }
        const images = this.extractImagesFromHtml(p.content && p.content.rendered);
        if (images.length === 0) {
            throw new Error("该漫画正文未解析到图片");
        }
        const parsed = {
            id: String(p.id || pid),
            title: this.unescapeHtml(p.title && p.title.rendered) || ("177漫畫 #" + pid),
            dateGmt: String(p.date_gmt || "").slice(0, 10),
            categories: this.categoryNamesByIds(p.categories),
            images: images,
            link: p.link || (this.baseUrl + "/?p=" + pid)
        };
        this.cachePost(pid, parsed);
        return parsed;
    }

    async fetchPopularFromSidebar() {
        try {
            const latestRes = await Network.get(
                this.baseUrl + "/?rest_route=" + encodeURIComponent("/wp/v2/posts") + "&per_page=1&_fields=link",
                this.headers(true)
            );
            if (latestRes.status === 200) {
                const list = JSON.parse(latestRes.body);
                if (Array.isArray(list) && list[0] && list[0].link) {
                    const htmlRes = await Network.get(list[0].link, this.headers(false));
                    if (htmlRes.status === 200) {
                        const doc = new HtmlDocument(htmlRes.body);
                        try {
                            const comics = [];
                            for (const item of doc.querySelectorAll("#hot_post_widget li")) {
                                const a = item.querySelector(".new-title a") || item.querySelector("a");
                                const img = item.querySelector("img");
                                if (!a || !a.attributes) continue;
                                const pid = this.normalizeId(a.attributes.href);
                                const title = String(a.text || "").trim();
                                const cover = this.toSecureUrl(img && img.attributes && (img.attributes["data-lazy-src"] || img.attributes["data-src"] || img.attributes.src));
                                if (/^\d+$/.test(pid) && title && cover) {
                                    comics.push(new Comic({
                                        id: pid,
                                        title: title,
                                        cover: cover
                                    }));
                                }
                            }
                            if (comics.length > 0) {
                                return { comics: comics, maxPage: 1 };
                            }
                        } finally {
                            doc.dispose();
                        }
                    }
                }
            }
        } catch (e) {}
        return await this.fetchRestPosts("", 1);
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchRestPosts("", page);
            }
        },
        {
            title: "觀看排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                // 側欄熱門榜單是站方固定單頁，沒有翻頁接口（帶 page 也只回同一批），
                // 第 2 頁起直接回空並鎖定 maxPage，避免 App 一直往下翻都是同一批漫畫
                if (p > 1) return { comics: [], maxPage: 1 };
                const res = await this.fetchPopularFromSidebar();
                return { comics: res.comics, maxPage: 1 };
            }
        },
        {
            title: "中文H漫畫",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchRestPosts("&categories=30", page);
            }
        }
    ];

    category = {
        title: "177漫畫",
        parts: [
            {
                name: "漫畫分類",
                type: "fixed",
                categories: [
                    "全部",
                    "中文成人H漫畫",
                    "日文成人H漫畫",
                    "全彩CG",
                    "全彩CG(中文全彩)",
                    "全彩CG(日文全彩)",
                    "全彩CG(純圖無字)"
                ],
                itemType: "category",
                categoryParams: ["0", "30", "24", "32", "36", "37", "35"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        optionList: [],
        load: async (category, param, options, page) => {
            let catId = String(param || "");
            if (!catId) {
                const found = this.CATEGORIES.find(c => c.name === category);
                catId = found ? String(found.id) : "0";
            }
            const extra = (catId && catId !== "0") ? ("&categories=" + encodeURIComponent(catId)) : "";
            return await this.fetchRestPosts(extra, page);
        }
    };

    search = {
        optionList: [
            {
                label: "分類篩選",
                options: [
                    "0-全部",
                    "30-中文成人H漫畫",
                    "24-日文成人H漫畫",
                    "32-全彩CG",
                    "36-全彩CG(中文全彩)",
                    "37-全彩CG(日文全彩)",
                    "35-全彩CG(純圖無字)"
                ]
            }
        ],
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const catOpt = (options && options[0]) ? String(options[0]) : "0";
            let extra = "";
            if (kw) extra += "&search=" + encodeURIComponent(kw);
            if (catOpt && catOpt !== "0") extra += "&categories=" + encodeURIComponent(catOpt);
            return await this.fetchRestPosts(extra, page);
        }
    };

    comic = {
        loadInfo: async (id) => {
            const post = await this.fetchPostDetail(id);
            const tags = {};
            if (post.categories.length > 0) {
                tags["分類"] = post.categories;
            }
            tags["頁數"] = [post.images.length + " 頁"];
            tags["狀態"] = ["已完結"];

            const chapters = new Map();
            chapters.set(String(post.id), "全一話 (" + post.images.length + "P)");

            return new ComicDetails({
                title: post.title,
                subTitle: post.images.length + "P",
                cover: post.images[0],
                description: "發布日期: " + (post.dateGmt || "未知") + "\n共 " + post.images.length + " 頁超清原圖（已自動合併全部分頁）",
                tags: tags,
                chapters: chapters,
                updateTime: post.dateGmt || undefined,
                url: post.link
            });
        },

        loadEp: async (comicId, epId) => {
            const targetId = (epId && /^\d+$/.test(String(epId))) ? String(epId) : String(comicId);
            const post = await this.fetchPostDetail(targetId);
            return { images: post.images };
        },

        onImageLoad: (url, comicId, epId) => {
            const cached = this._postCache[this.normalizeId(comicId)];
            const referer = (cached && cached.link) ? cached.link : (this.baseUrl + "/");
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
                }
            };
        },

        onClickTag: (namespace, tag) => {
            const found = this.CATEGORIES.find(c => c.name === tag);
            if (found) {
                return {
                    page: "category",
                    attributes: { category: found.name, param: String(found.id) }
                };
            }
            return {
                page: "search",
                attributes: { keyword: tag }
            };
        },

        link: {
            domains: ["www.177pica.com", "177pica.com"],
            linkToId: (url) => {
                const s = String(url || "");
                const mQ = s.match(/[?&]p=(\d+)/);
                if (mQ) return mQ[1];
                const mH = s.match(/\/(\d+)\.html/i);
                return mH ? mH[1] : null;
            }
        }
    };
}
