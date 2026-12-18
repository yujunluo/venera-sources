/**
 * Ahri Gallery (ahri-gallery.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: Cookie (lang_filter) 语种过滤 + comic_data 详情脚本 + 动态 Token 阅读器多图床轮询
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

class AhriGallery extends ComicSource {
    name = "Ahri Gallery";

    key = "ahrigallery";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "英文"];

    url = "https://yujunluo.github.io/venera-sources/ahrigallery.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    settings = {
        domains: {
            title: "选择域名",
            type: "select",
            options: [
                { value: "https://ahri-gallery.com", text: "ahri-gallery.com (主站)" }
            ],
            default: "https://ahri-gallery.com"
        },
        language: {
            title: "语言分区",
            type: "select",
            options: [
                { value: "Chinese", text: "仅中文 (Chinese)" },
                { value: "All", text: "全部语种 (All)" },
                { value: "Japanese", text: "日语 (Japanese)" },
                { value: "English", text: "英语 (English)" },
                { value: "Korean", text: "韩语 (Korean)" }
            ],
            default: "Chinese"
        }
    };

    get baseUrl() {
        const d = this.loadSetting("domains");
        return String(d || "https://ahri-gallery.com").replace(/\/+$/, "");
    }

    get siteLanguage() {
        return String(this.loadSetting("language") || "Chinese");
    }

    ensureLanguageCookie() {
        const base = this.baseUrl;
        const m = base.match(/^https?:\/\/([^\/?#]+)/i);
        const host = m ? m[1] : "ahri-gallery.com";
        Network.setCookies(base, [
            new Cookie({
                name: "lang_filter",
                value: this.siteLanguage,
                domain: host
            })
        ]);
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    absoluteUrl(u) {
        const s = String(u || "").replace(/&amp;/g, "&").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return this.baseUrl + "/" + s;
    }

    normalizeArticlePath(hrefOrId) {
        let s = String(hrefOrId || "").replace(/&amp;/g, "&").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) {
            const m = s.match(/^https?:\/\/[^\/]+(\/.*)$/i);
            s = m ? m[1] : s;
        }
        if (s.indexOf("index.php") === 0) s = "/" + s;
        if (s.indexOf("/") !== 0) s = "/" + s;
        return s;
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

    scriptLineValue(htmlOrScript, prefix) {
        const lines = String(htmlOrScript || "").split(/\r?\n/);
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (line.indexOf(prefix) === 0) {
                let val = line.slice(prefix.length).trim();
                if (val.slice(-1) === ";") val = val.slice(0, -1).trim();
                return val;
            }
        }
        return null;
    }

    async fetchHtml(url, referer) {
        this.ensureLanguageCookie();
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        return String(res.body || "");
    }

    buildListUrl(page, sortField, sortOrder, categoryId, keyword) {
        const p = Math.max(1, Number(page) || 1);
        let url = this.baseUrl + "/index.php?route=comic/list" +
            "&sort=" + encodeURIComponent(sortField || "default") +
            "&order=" + encodeURIComponent(sortOrder || "DESC") +
            "&page=" + p;
        if (categoryId && String(categoryId) !== "0") {
            url += "&category_id=" + encodeURIComponent(String(categoryId));
        }
        if (keyword && String(keyword).trim()) {
            url += "&search_key=" + encodeURIComponent(String(keyword).trim());
        }
        return url;
    }

    async fetchGalleryList(url, currentPage) {
        const p = Math.max(1, Number(currentPage) || 1);
        const body = await this.fetchHtml(url);
        const doc = new HtmlDocument(body);
        try {
            const comics = [];
            const seen = {};
            for (const item of doc.querySelectorAll(".gallery-group")) {
                const link = item.querySelector("h5.title a") || item.querySelector("a[href*='route=comic/article']");
                if (!link || !link.attributes) continue;
                const id = this.normalizeArticlePath(link.attributes.href);
                if (!id || seen[id]) continue;
                const title = this.unescapeHtml(link.attributes.title || link.text || "");
                const img = item.querySelector(".image-inner img") || item.querySelector("img");
                const attrs = (img && img.attributes) || {};
                const cover = this.absoluteUrl(attrs["data-src"] || attrs["data-original"] || attrs.src || "");
                if (!title || !cover) continue;
                seen[id] = true;
                comics.push(new Comic({
                    id: id,
                    title: title,
                    cover: cover
                }));
            }

            let maxPage = p;
            let hasNext = false;
            for (const a of doc.querySelectorAll(".pagination a")) {
                const txt = String(a.text || "").trim();
                if (txt === ">" || txt === "›" || txt === "»") hasNext = true;
                const href = (a.attributes && a.attributes.href) ? String(a.attributes.href) : "";
                const m = href.match(/[?&]page=(\d+)/);
                if (m) {
                    const num = parseInt(m[1], 10);
                    if (!isNaN(num) && num > maxPage) maxPage = num;
                }
            }
            if (hasNext && maxPage <= p) maxPage = p + 1;
            return { comics: comics, maxPage: maxPage };
        } finally {
            doc.dispose();
        }
    }

    parseSortOption(optStr) {
        const s = String(optStr || "default_DESC");
        const idx = s.lastIndexOf("_");
        if (idx > 0) {
            return { sort: s.slice(0, idx), order: s.slice(idx + 1) };
        }
        return { sort: "default", order: "DESC" };
    }

    explore = [
        {
            title: "热门收藏",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchGalleryList(this.buildListUrl(page, "fav", "DESC", "0", ""), page);
            }
        },
        {
            title: "最新上传",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchGalleryList(this.buildListUrl(page, "default", "DESC", "0", ""), page);
            }
        },
        {
            title: "高分排行",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchGalleryList(this.buildListUrl(page, "rating", "DESC", "0", ""), page);
            }
        }
    ];

    category = {
        title: "Ahri Gallery",
        parts: [
            {
                name: "画廊分类",
                type: "fixed",
                categories: [
                    "全部",
                    "同人志 (Doujinshi)",
                    "漫画 (Manga)",
                    "画师CG (Artist CG)",
                    "游戏CG (Game CG)",
                    "欧美 (Western)",
                    "全年龄 (Non-H)",
                    "图集 (Image Set)",
                    "其他 (Misc)"
                ],
                itemType: "category",
                categoryParams: ["0", "4", "6", "3", "8", "2", "5", "1", "7"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        optionList: [
            {
                label: "排序",
                options: [
                    "default_DESC-最新上传",
                    "fav_DESC-最多收藏",
                    "rating_DESC-最高评分",
                    "nrating_DESC-最多评价",
                    "default_ASC-最早上传"
                ]
            }
        ],
        load: async (category, param, options, page) => {
            const catId = param != null ? String(param) : "0";
            const sortPair = this.parseSortOption(options && options[0]);
            const url = this.buildListUrl(page, sortPair.sort, sortPair.order, catId, "");
            return await this.fetchGalleryList(url, page);
        }
    };

    search = {
        optionList: [
            {
                label: "分类",
                options: [
                    "0-全部",
                    "4-同人志 (Doujinshi)",
                    "6-漫画 (Manga)",
                    "3-画师CG (Artist CG)",
                    "8-游戏CG (Game CG)",
                    "2-欧美 (Western)",
                    "5-全年龄 (Non-H)",
                    "1-图集 (Image Set)",
                    "7-其他 (Misc)"
                ]
            },
            {
                label: "排序",
                options: [
                    "default_DESC-最新上传",
                    "fav_DESC-最多收藏",
                    "rating_DESC-最高评分",
                    "nrating_DESC-最多评价"
                ]
            }
        ],
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const catId = (options && options[0]) ? String(options[0]) : "0";
            const sortPair = this.parseSortOption(options && options[1]);
            const url = this.buildListUrl(page, sortPair.sort, sortPair.order, catId, kw);
            return await this.fetchGalleryList(url, page);
        }
    };

    comic = {
        loadInfo: async (id) => {
            const path = this.normalizeArticlePath(id);
            const url = this.baseUrl + path;
            const body = await this.fetchHtml(url);
            const doc = new HtmlDocument(body);
            try {
                let rawJson = this.scriptLineValue(body, "var comic_data = ");
                if (!rawJson) {
                    const m = body.match(/var\s+comic_data\s*=\s*(\{[\s\S]*?\});/);
                    rawJson = m ? m[1] : null;
                }
                if (!rawJson) {
                    throw new Error("未在详情页找到 comic_data 数据");
                }
                const data = JSON.parse(rawJson);

                const coverImg = doc.querySelector(".gallery_card img") || doc.querySelector(".image-inner img") || doc.querySelector("img");
                const coverAttrs = (coverImg && coverImg.attributes) || {};
                const cover = this.absoluteUrl(coverAttrs["data-src"] || coverAttrs.src || "");

                const title = this.unescapeHtml(data.title_jp || data.title || "");
                const subTitle = (data.title_jp && data.title && data.title !== data.title_jp)
                    ? this.unescapeHtml(data.title)
                    : "";

                const tagBuckets = {};
                if (Array.isArray(data.tags)) {
                    for (const t of data.tags) {
                        if (!t || !t.name) continue;
                        const tp = String(t.type || "other");
                        if (!tagBuckets[tp]) tagBuckets[tp] = [];
                        const name = String(t.name).trim();
                        if (name && tagBuckets[tp].indexOf(name) === -1) {
                            tagBuckets[tp].push(name);
                        }
                    }
                }

                const tags = {};
                if (Array.isArray(data.category) && data.category.length > 0) {
                    const cats = data.category.map(x => x && String(x.name || "").trim()).filter(Boolean);
                    if (cats.length > 0) tags["分类"] = cats;
                }
                if (Array.isArray(data.language) && data.language.length > 0) {
                    const langs = data.language.map(x => x && String(x.name || "").trim()).filter(Boolean);
                    if (langs.length > 0) tags["语言"] = langs;
                }
                const typeLabels = {
                    artist: "画师",
                    group: "社团",
                    parody: "原作",
                    character: "角色",
                    female: "女性标签",
                    male: "男性标签",
                    mixed: "混合标签",
                    other: "其他标签"
                };
                for (const key of Object.keys(typeLabels)) {
                    if (tagBuckets[key] && tagBuckets[key].length > 0) {
                        tags[typeLabels[key]] = tagBuckets[key];
                    }
                }

                const pageCount = Array.isArray(data.imgs) ? data.imgs.length : 0;
                const chapters = new Map();
                chapters.set(path, pageCount > 0 ? ("全一话 (" + pageCount + "P)") : "全一话");

                const infoParts = [];
                if (pageCount > 0) infoParts.push("页数: " + pageCount + "P");
                if (data.num_fav) infoParts.push("收藏: " + data.num_fav);
                if (data.score) infoParts.push("评分: " + data.score);
                if (subTitle) infoParts.push("英文标题: " + subTitle);

                const starsNum = parseFloat(String(data.score || ""));
                const votesNum = parseInt(String(data.turnout || "0"), 10);

                return new ComicDetails({
                    title: title || "Ahri Gallery",
                    subTitle: (tags["画师"] && tags["画师"].join(", ")) || (tags["社团"] && tags["社团"].join(", ")) || subTitle || undefined,
                    cover: cover,
                    description: infoParts.join(" · "),
                    tags: tags,
                    chapters: chapters,
                    stars: (!isNaN(starsNum) && votesNum > 0) ? Math.min(5, Math.max(0, starsNum)) : undefined,
                    updateTime: data.post_date ? String(data.post_date).slice(0, 10) : undefined,
                    url: url
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const path = this.normalizeArticlePath((epId && String(epId).indexOf("comic/") !== -1) ? epId : comicId);
            const articleUrl = this.baseUrl + path;
            // 每次访问详情页获取带有效动态 token 的 reader 链接
            const artBody = await this.fetchHtml(articleUrl);
            const artDoc = new HtmlDocument(artBody);
            let readerUrl = "";
            try {
                const rLink = artDoc.querySelector("a[href*='route=comic/reader']");
                if (rLink && rLink.attributes && rLink.attributes.href) {
                    readerUrl = this.absoluteUrl(rLink.attributes.href);
                }
            } finally {
                artDoc.dispose();
            }
            if (!readerUrl) {
                throw new Error("未在画廊页找到阅读器入口链接");
            }

            const readerHtml = await this.fetchHtml(readerUrl, articleUrl);
            const rawList = this.scriptLineValue(readerHtml, "Image_List = ") ||
                (readerHtml.match(/Image_List\s*=\s*(\[[\s\S]*?\]);/) || [])[1];
            const rawSrv = this.scriptLineValue(readerHtml, "var IMAGE_SERVER = ") ||
                (readerHtml.match(/var\s+IMAGE_SERVER\s*=\s*(\{[\s\S]*?\});/) || [])[1];
            const rawSid = this.scriptLineValue(readerHtml, "var image_server_id = ") ||
                (readerHtml.match(/var\s+image_server_id\s*=\s*([^\r\n;]+);/) || [])[1];
            const rawFolder = this.scriptLineValue(readerHtml, "var IMAGE_FOLDER = ") ||
                (readerHtml.match(/var\s+IMAGE_FOLDER\s*=\s*("[^"]+");/) || [])[1];

            if (!rawList || !rawSrv || !rawSid || !rawFolder) {
                throw new Error("Ahri Gallery 阅读器图片脚本参数解析失败");
            }

            const imgList = JSON.parse(rawList);
            const srvMap = JSON.parse(rawSrv);
            const sid = String(rawSid).trim().replace(/^["']|["']$/g, "");
            const servers = srvMap[sid] || srvMap[Object.keys(srvMap)[0]];
            const folder = String(rawFolder).trim().replace(/^["']|["']$/g, "");

            if (!Array.isArray(imgList) || !Array.isArray(servers) || servers.length === 0) {
                throw new Error("Ahri Gallery 图床节点列表为空");
            }

            const images = [];
            for (let i = 0; i < imgList.length; i++) {
                const item = imgList[i];
                if (!item || item.sort == null) continue;
                let ext = String(item.extension || "jpg").toLowerCase();
                if (ext !== "gif" && ext !== "webp" && ext !== "avif") {
                    ext = "jpg";
                }
                const srvPrefix = String(servers[i % servers.length] || "");
                const fullUrl = this.absoluteUrl(srvPrefix + folder + item.sort + "." + ext);
                if (fullUrl) images.push(fullUrl);
            }

            if (images.length === 0) {
                throw new Error("Ahri Gallery 未解析到有效图片列表");
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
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
            return {
                page: "search",
                attributes: { keyword: tag }
            };
        },

        link: {
            domains: ["ahri-gallery.com"],
            linkToId: (url) => {
                const s = String(url || "");
                if (s.indexOf("route=comic/article") !== -1) {
                    return this.normalizeArticlePath(s);
                }
                return null;
            }
        }
    };
}
