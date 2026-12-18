/**
 * 鸟鸟韩漫 (nnhanman.xyz) Venera 漫画源
 * 版本: 1.0.1
 * 协议: qTcms 模板 HTML 解析，支持榜单/更新/多维题材筛选/搜索与全彩高清阅读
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

class NNHanman extends ComicSource {
    name = "鸟鸟韩漫";

    key = "nnhanman";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "韩漫", "中文"];

    url = "https://yujunluo.github.io/venera-sources/nnhanman.js";

    UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    settings = {
        domains: {
            title: "选择域名",
            type: "select",
            options: [
                { value: "https://nnhanman.xyz", text: "nnhanman.xyz (主站)" }
            ],
            default: "https://nnhanman.xyz"
        }
    };

    get baseUrl() {
        const d = this.loadSetting("domains");
        return String(d || "https://nnhanman.xyz").replace(/\/+$/, "");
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
        const s = String(u || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return this.baseUrl + "/" + s;
    }

    normalizeComicPath(hrefOrId) {
        const s = String(hrefOrId || "").trim();
        if (!s) return "";
        const m = s.match(/\/comic\/([^\/?#]+?)(?:\.html)?(?:[?#].*)?$/i);
        if (m) return "/comic/" + m[1] + ".html";
        if (s.indexOf("/comic/") === 0) return s;
        return "/comic/" + s.replace(/\.html$/i, "") + ".html";
    }

    extractImgUrl(root) {
        if (!root) return "";
        const sourceEl = root.querySelector("source[srcset]");
        if (sourceEl && sourceEl.attributes && sourceEl.attributes.srcset) {
            const first = String(sourceEl.attributes.srcset).trim().split(/\s+/)[0];
            if (first && first.indexOf("data:") !== 0) return this.absoluteUrl(first);
        }
        const imgEl = root.querySelector("img");
        if (imgEl && imgEl.attributes) {
            const raw = imgEl.attributes["data-src"] || imgEl.attributes["data-original"] || imgEl.attributes.src || "";
            if (raw && String(raw).indexOf("data:") !== 0) return this.absoluteUrl(raw);
        }
        return "";
    }

    async fetchDoc(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        return new HtmlDocument(res.body);
    }

    parseItemBoxes(doc) {
        const comics = [];
        const seen = {};
        const boxes = doc.querySelectorAll("div.itemBox");
        for (const box of boxes) {
            const link = box.querySelector("a.title") || box.querySelector("a[href*='/comic/']");
            if (!link || !link.attributes) continue;
            const id = this.normalizeComicPath(link.attributes.href);
            if (!id || seen[id]) continue;
            const title = String(link.attributes.title || link.text || "").replace(/\s+/g, " ").trim();
            const cover = this.extractImgUrl(box);
            if (!title || !cover) continue;
            seen[id] = true;
            comics.push(new Comic({
                id: id,
                title: title,
                cover: cover
            }));
        }
        return comics;
    }

    parseCol3Cards(doc) {
        const comics = [];
        const seen = {};
        const items = doc.querySelectorAll("ul.col_3_1 > li");
        for (const li of items) {
            const link = li.querySelector("a.ImgA") || li.querySelector("a[href*='/comic/']");
            if (!link || !link.attributes) continue;
            const id = this.normalizeComicPath(link.attributes.href);
            if (!id || seen[id]) continue;
            const txtA = li.querySelector("a.txtA");
            const title = String(link.attributes.title || (txtA && txtA.text) || link.text || "").replace(/\s+/g, " ").trim();
            const cover = this.extractImgUrl(li);
            if (!title || !cover) continue;
            seen[id] = true;
            comics.push(new Comic({
                id: id,
                title: title,
                cover: cover
            }));
        }
        return comics;
    }

    parseMaxPage(doc, currentPage) {
        const p = Math.max(1, Number(currentPage) || 1);
        let maxPage = p;
        const links = doc.querySelectorAll("div.pagination-wrap a");
        for (const a of links) {
            const txt = String(a.text || "").replace(/\./g, "").trim();
            const num = parseInt(txt, 10);
            if (!isNaN(num) && num > maxPage) maxPage = num;
            const href = (a.attributes && a.attributes.href) ? String(a.attributes.href) : "";
            const m = href.match(/\/page\/(\d+)/);
            if (m) {
                const hp = parseInt(m[1], 10);
                if (!isNaN(hp) && hp > maxPage) maxPage = hp;
            }
        }
        return maxPage;
    }

    explore = [
        {
            title: "热门排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                // /ranking 是站方固定單頁榜單（/ranking/page/2 為 404、?page=2 被忽略），
                // 第 2 頁起回空並鎖定 maxPage，避免 App 翻到底是同一批
                if (p > 1) return { comics: [], maxPage: 1 };
                const doc = await this.fetchDoc(this.baseUrl + "/ranking");
                try {
                    const comics = this.parseItemBoxes(doc);
                    return { comics: comics, maxPage: 1 };
                } finally {
                    doc.dispose();
                }
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                // /update 同样只有固定单页 50 条（无翻页入口），第 2 頁起回空
                if (p > 1) return { comics: [], maxPage: 1 };
                const doc = await this.fetchDoc(this.baseUrl + "/update");
                try {
                    const comics = this.parseItemBoxes(doc);
                    return { comics: comics, maxPage: 1 };
                } finally {
                    doc.dispose();
                }
            }
        },
        {
            title: "全部漫画",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + "/comics/all/ob/time/st/all" + (p > 1 ? ("/page/" + p) : "");
                const doc = await this.fetchDoc(url);
                try {
                    const comics = this.parseCol3Cards(doc);
                    const maxPage = this.parseMaxPage(doc, p);
                    return { comics: comics, maxPage: maxPage };
                } finally {
                    doc.dispose();
                }
            }
        }
    ];

    category = {
        title: "鸟鸟韩漫",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                categories: [
                    "全部", "正妹", "恋爱", "出版漫画", "肉慾", "浪漫", "大尺度",
                    "巨乳", "有夫之婦", "女大生", "狗血劇", "同居", "好友", "調教",
                    "动作", "後宮", "不倫", "3D", "校園", "耽美", "日漫"
                ],
                itemType: "category",
                categoryParams: [
                    "all", "正妹", "恋爱", "出版漫画", "肉慾", "浪漫", "大尺度",
                    "巨乳", "有夫之婦", "女大生", "狗血劇", "同居", "好友", "調教",
                    "动作", "後宮", "不倫", "3D", "校園", "耽美", "日漫"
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
                    "time-按时间",
                    "hits-按热度"
                ]
            },
            {
                label: "状态",
                options: [
                    "all-全部",
                    "completed-已完结",
                    "serialized-连载中"
                ]
            }
        ],
        load: async (category, param, options, page) => {
            const p = Math.max(1, Number(page) || 1);
            const genre = param || (category === "全部" ? "all" : category) || "all";
            const order = (options && options[0]) ? options[0] : "time";
            const status = (options && options[1]) ? options[1] : "all";
            const genreSeg = genre === "all" ? "all" : encodeURIComponent(genre);
            const url = this.baseUrl + "/comics/" + genreSeg + "/ob/" + encodeURIComponent(order) + "/st/" + encodeURIComponent(status) + (p > 1 ? ("/page/" + p) : "");
            const doc = await this.fetchDoc(url);
            try {
                const comics = this.parseCol3Cards(doc);
                const maxPage = this.parseMaxPage(doc, p);
                return { comics: comics, maxPage: maxPage };
            } finally {
                doc.dispose();
            }
        }
    };

    search = {
        optionList: [],
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) {
                return await this.categoryComics.load("全部", "all", ["hits", "all"], page);
            }
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/search/" + encodeURIComponent(kw) + (p > 1 ? ("/page/" + p) : "");
            const doc = await this.fetchDoc(url);
            try {
                let comics = this.parseCol3Cards(doc);
                if (comics.length === 0) comics = this.parseItemBoxes(doc);
                const maxPage = comics.length > 0 ? this.parseMaxPage(doc, p) : 1;
                return { comics: comics, maxPage: maxPage };
            } finally {
                doc.dispose();
            }
        }
    };

    comic = {
        loadInfo: async (id) => {
            const path = this.normalizeComicPath(id);
            const url = this.baseUrl + path;
            const doc = await this.fetchDoc(url);
            try {
                const h1 = doc.querySelector("h1");
                let title = String((h1 && h1.text) || "").trim();
                title = title.replace(/^《/, "").replace(/》$/, "").trim();
                if (!title) throw new Error("未解析到漫画标题");

                const cover = this.extractImgUrl(doc.querySelector("div.pic")) || this.extractImgUrl(doc);
                if (!cover) throw new Error("未解析到漫画封面");

                let author = "";
                const txtItems = doc.querySelectorAll("div.sub_r > p.txtItme");
                for (const item of txtItems) {
                    if (!item.querySelector("a[href^='/comics/']") && !item.querySelector("span.date")) {
                        const t = String(item.text || "").replace(/^作者[:：]?/, "").trim();
                        if (t) {
                            author = t;
                            break;
                        }
                    }
                }

                const genres = [];
                for (const a of doc.querySelectorAll("p.txtItme a[href^='/comics/']")) {
                    const g = String(a.text || "").trim();
                    if (g && genres.indexOf(g) === -1) genres.push(g);
                }

                const statusNode = doc.querySelector("span.date");
                const statusRaw = String((statusNode && statusNode.text) || "").trim();
                let status = "";
                if (statusRaw.indexOf("连载中") !== -1) status = "连载中";
                else if (statusRaw.indexOf("已完结") !== -1) status = "已完结";

                const descNode = doc.querySelector("p.txtDesc");
                const description = String((descNode && descNode.text) || "").replace(/^介绍[:：]?/, "").trim();

                const chLinks = doc.querySelectorAll("#mh-chapter-list-ol-0 li a");
                const chapters = new Map();
                for (let i = chLinks.length - 1; i >= 0; i--) {
                    const a = chLinks[i];
                    const href = a.attributes && a.attributes.href ? String(a.attributes.href).trim() : "";
                    if (!href) continue;
                    const span = a.querySelector("span");
                    const chTitle = String((span && span.text) || a.text || ("第 " + (chLinks.length - i) + " 话")).replace(/\s+/g, " ").trim();
                    if (!chapters.has(href)) {
                        chapters.set(href, chTitle || ("第 " + (chLinks.length - i) + " 话"));
                    }
                }
                if (chapters.size === 0) {
                    throw new Error("该作品暂无可用章节");
                }

                const tags = {};
                if (author) tags["作者"] = [author];
                if (genres.length > 0) tags["题材"] = genres;
                if (status) tags["状态"] = [status];

                return new ComicDetails({
                    title: title,
                    subTitle: author || undefined,
                    cover: cover,
                    description: description,
                    tags: tags,
                    chapters: chapters,
                    url: url
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const epPath = String(epId || "").trim();
            if (!epPath) throw new Error("章节路径为空");
            const url = this.absoluteUrl(epPath);
            const referer = this.baseUrl + this.normalizeComicPath(comicId);
            const doc = await this.fetchDoc(url, referer);
            try {
                let imgNodes = doc.querySelectorAll("#m_r_imgbox_0 img[data-src]");
                if (imgNodes.length === 0) {
                    imgNodes = doc.querySelectorAll("#m_r_imgbox_0 img, img[data-src]");
                }
                const pairs = [];
                for (let i = 0; i < imgNodes.length; i++) {
                    const img = imgNodes[i];
                    const attrs = img.attributes || {};
                    const rawUrl = attrs["data-src"] || attrs["data-original"] || attrs.src || "";
                    const fullUrl = this.absoluteUrl(rawUrl);
                    if (!fullUrl || fullUrl.indexOf("data:") === 0) continue;
                    const idxAttr = parseInt(attrs["data-index"] || "", 10);
                    pairs.push({
                        order: isNaN(idxAttr) ? i : idxAttr,
                        pos: i,
                        url: fullUrl
                    });
                }
                pairs.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.pos - b.pos));
                const images = pairs.map(x => x.url);
                if (images.length === 0) {
                    throw new Error("章节正文未解析到图片");
                }
                return { images: images };
            } finally {
                doc.dispose();
            }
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
            if (namespace === "题材") {
                return {
                    page: "category",
                    attributes: { category: tag, param: tag }
                };
            }
            return {
                page: "search",
                attributes: { keyword: tag }
            };
        },

        link: {
            domains: ["nnhanman.xyz"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/comic\/([^\/?#]+?)(?:\.html)?(?:[?#].*)?$/i);
                return m ? ("/comic/" + m[1] + ".html") : null;
            }
        }
    };
}
