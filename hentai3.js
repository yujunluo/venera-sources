/**
 * 3Hentai (3hentai.to) Venera 漫画源
 * 版本: 1.0.0
 * 默认聚焦中文分区 (/language/chinese/)，支持热度/最新发现、多语种与类型分类、
 * 关键词与画廊编号直达搜索、标签点击跳转，以及 N.reader 全页高清 WebP/JPG 原图直连解析。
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
        return "访问被源站拒绝（HTTP 403）：可能是当前节点受限或触发防爬拦截，建议切换直连或代理节点" + suffix;
    }
    if (status === 404) {
        return "目标画廊在源站不存在或已被删除（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前 IP 被源站临时限流，请稍后再试或切换节点（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 3Hentai 服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Hentai3 extends ComicSource {
    name = "3Hentai";

    key = "hentai3";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/hentai3.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    settings = {
        domains: {
            title: "选择域名",
            type: "select",
            options: [
                { value: "https://3hentai.to", text: "3hentai.to (主站·直连/代理双通)" },
            ],
            default: "https://3hentai.to",
        },
        language: {
            title: "默认语言过滤",
            type: "select",
            options: [
                { value: "chinese", text: "仅中文 (Chinese)" },
                { value: "all", text: "全部语种 (All)" },
                { value: "japanese", text: "日语 (Japanese)" },
                { value: "english", text: "英语 (English)" },
                { value: "korean", text: "韩语 (Korean)" },
                { value: "translated", text: "翻译版 (Translated)" },
            ],
            default: "chinese",
        },
    };

    get baseUrl() {
        const d = this.loadSetting("domains");
        return String(d || "https://3hentai.to").replace(/\/+$/, "");
    }

    get mangaLang() {
        const val = String(this.loadSetting("language") || "chinese");
        return val === "all" ? "" : val;
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/"),
        };
    }

    absoluteUrl(u) {
        const s = String(u || "").trim();
        if (!s || s.startsWith("data:") || s.startsWith("javascript:")) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.baseUrl + s;
        return this.baseUrl + "/" + s;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    imgAttr(el) {
        if (!el || !el.attributes) return "";
        const a = el.attributes;
        const cands = [a["data-src"], a["data-cfsrc"], a["data-lazy-src"], a.src];
        for (const raw of cands) {
            const fixed = this.absoluteUrl(raw);
            if (fixed) return fixed;
        }
        if (a["data-fallbacks"]) {
            try {
                const arr = JSON.parse(String(a["data-fallbacks"]));
                if (Array.isArray(arr) && arr.length > 0) {
                    const fixed = this.absoluteUrl(arr[0]);
                    if (fixed) return fixed;
                }
            } catch (_) {}
        }
        return "";
    }

    normalizeGalleryId(raw) {
        const s = String(raw || "").trim().replace(/^#?d/i, "");
        if (/^\d+$/.test(s)) return s;
        const m = s.match(/\/d\/(\d+)/i);
        if (m) return m[1];
        const m2 = s.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的 3Hentai 画廊 ID: " + raw);
    }

    buildPagedUrl(baseUri, sortOpt, page) {
        const p = Math.max(1, Number(page) || 1);
        let u = String(baseUri || "");
        const params = [];
        if (sortOpt && sortOpt !== "latest") {
            params.push("sort=" + encodeURIComponent(sortOpt));
        }
        if (p > 1 || u.indexOf("/search") !== -1) {
            params.push("page=" + p);
        }
        if (params.length === 0) return u;
        return u + (u.indexOf("?") !== -1 ? "&" : "?") + params.join("&");
    }

    async fetchHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        const body = String(res.body || "");
        if (!body.trim()) {
            throw new Error("3Hentai 返回空响应，请稍后重试");
        }
        return body;
    }

    flagToLangLabel(clsStr) {
        const c = String(clsStr || "");
        if (c.indexOf("flag-zho") !== -1 || c.indexOf("flag-chn") !== -1) return "中文";
        if (c.indexOf("flag-jpn") !== -1) return "日语";
        if (c.indexOf("flag-eng") !== -1) return "英语";
        if (c.indexOf("flag-kor") !== -1) return "韩语";
        return "";
    }

    parseDoujins(doc, selector) {
        const sel = selector || "div.doujin";
        const comics = [];
        const seen = new Set();
        for (const el of doc.querySelectorAll(sel)) {
            const link = el.querySelector("a.cover") || el.querySelector("a[href*='/d/']");
            if (!link || !link.attributes) continue;
            let gid;
            try {
                gid = this.normalizeGalleryId(link.attributes.href);
            } catch (_) {
                continue;
            }
            if (!gid || seen.has(gid)) continue;

            const titleEl = el.querySelector(".title") || el.querySelector(".caption");
            const img = el.querySelector("img");
            const title = this.text(titleEl) || String(img?.attributes?.alt || "").replace(/\s+/g, " ").trim();
            const cover = this.imgAttr(img);
            if (!title || !cover) continue;

            const langTag = this.flagToLangLabel(titleEl?.attributes?.class);
            seen.add(gid);
            comics.push(new Comic({
                id: gid,
                title,
                subTitle: langTag ? `${langTag} · #${gid}` : `#${gid}`,
                cover,
                tags: langTag ? [langTag] : [],
            }));
        }
        return comics;
    }

    parseMaxPage(doc, currentPage) {
        const p = Math.max(1, Number(currentPage) || 1);
        let maxPage = p;
        for (const a of doc.querySelectorAll("ul.pagination a, nav.tag-page-nav a, a[rel='next']")) {
            const rel = String(a.attributes?.rel || "");
            if (rel === "next" && maxPage <= p) maxPage = p + 1;
            const txt = this.text(a);
            if (/^\d+$/.test(txt)) {
                const num = parseInt(txt, 10);
                if (Number.isInteger(num) && num > maxPage) maxPage = num;
            }
            const href = String(a.attributes?.href || "");
            const m = href.match(/[?&]page=(\d+)/i);
            if (m) {
                const hp = parseInt(m[1], 10);
                if (Number.isInteger(hp) && hp > maxPage) maxPage = hp;
            }
        }
        return maxPage;
    }

    async fetchGalleryList(baseUri, sortOpt, page) {
        const fullUrl = this.buildPagedUrl(baseUri, sortOpt, page);
        const body = await this.fetchHtml(fullUrl);
        const doc = new HtmlDocument(body);
        try {
            const comics = this.parseDoujins(doc, ".listing-container div.doujin");
            const list = comics.length > 0 ? comics : this.parseDoujins(doc, "div.doujin");
            const maxPage = list.length > 0 ? this.parseMaxPage(doc, page) : 1;
            return { comics: list, maxPage };
        } finally {
            doc.dispose();
        }
    }

    langListBaseUrl(lang) {
        if (!lang) return this.baseUrl + "/search?q=pages%3A%3E0";
        return this.baseUrl + "/language/" + lang + "/";
    }

    buildChainConfig(candidates, referer, index) {
        const idx = index || 0;
        const target = candidates[idx];
        const cfg = {
            url: target,
            headers: {
                "User-Agent": this.UA,
                "Referer": referer || (this.baseUrl + "/"),
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        };
        if (idx + 1 < candidates.length) {
            cfg.onLoadFailed = () => this.buildChainConfig(candidates, referer, idx + 1);
        }
        return cfg;
    }

    explore = [
        {
            title: "中文热门",
            type: "multiPageComicList",
            load: async (page) => {
                const lang = this.mangaLang;
                return await this.fetchGalleryList(this.langListBaseUrl(lang), "popular-7d", page);
            },
        },
        {
            title: "最新上传",
            type: "multiPageComicList",
            load: async (page) => {
                const lang = this.mangaLang;
                return await this.fetchGalleryList(this.langListBaseUrl(lang), "latest", page);
            },
        },
    ];

    category = {
        title: "3Hentai",
        parts: [
            {
                name: "语种分区",
                type: "fixed",
                itemType: "category",
                categories: ["中文专区", "全部语种", "日语原版", "英语专区", "韩语专区", "翻译合集"],
                categoryParams: ["lang:chinese", "lang:all", "lang:japanese", "lang:english", "lang:korean", "lang:translated"],
            },
            {
                name: "内容分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "同人志 (Doujinshi)",
                    "漫画 (Manga)",
                    "画师CG (Artist CG)",
                    "游戏CG (Game CG)",
                    "欧美 (Western)",
                    "全彩 (Full Color)",
                    "无修正 (Uncensored)",
                ],
                categoryParams: [
                    "cat:doujinshi",
                    "cat:manga",
                    "cat:artistcg",
                    "cat:gamecg",
                    "cat:western",
                    "tag:full-color",
                    "tag:uncensored",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        optionList: [
            {
                options: [
                    "latest-最新上传",
                    "popular-7d-本周热门",
                    "popular-24h-今日热门",
                    "popular-历史总榜",
                ],
            },
        ],
        load: async (category, param, options, page) => {
            const pStr = String(param || "lang:chinese");
            const sortOpt = (options && options[0]) ? options[0] : "latest";
            if (pStr.startsWith("lang:")) {
                const lv = pStr.slice(5);
                const base = lv === "all" ? (this.baseUrl + "/search?q=pages%3A%3E0") : (this.baseUrl + "/language/" + lv + "/");
                return await this.fetchGalleryList(base, sortOpt, page);
            }
            if (pStr.startsWith("cat:")) {
                const cv = pStr.slice(4);
                const lang = this.mangaLang;
                if (lang) {
                    const q = encodeURIComponent(`category:"${cv.replace(/-/g, " ")}" language:${lang}`);
                    return await this.fetchGalleryList(`${this.baseUrl}/search?q=${q}`, sortOpt, page);
                }
                return await this.fetchGalleryList(`${this.baseUrl}/category/${cv}/`, sortOpt, page);
            }
            if (pStr.startsWith("tag:")) {
                const tv = pStr.slice(4);
                const lang = this.mangaLang;
                if (lang) {
                    const q = encodeURIComponent(`tag:"${tv.replace(/-/g, " ")}" language:${lang}`);
                    return await this.fetchGalleryList(`${this.baseUrl}/search?q=${q}`, sortOpt, page);
                }
                return await this.fetchGalleryList(`${this.baseUrl}/tag/${tv}/`, sortOpt, page);
            }
            return await this.fetchGalleryList(this.langListBaseUrl(this.mangaLang), sortOpt, page);
        },
    };

    search = {
        optionList: [
            {
                label: "排序",
                options: [
                    "latest-最新上传",
                    "popular-总热度",
                    "popular-7d-周热度",
                    "popular-24h-日热度",
                ],
            },
            {
                label: "语言范围",
                options: [
                    "setting-跟随源设置",
                    "chinese-仅中文",
                    "all-全部语种",
                ],
            },
        ],
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (/^#?d?\d+$/i.test(kw) && /\d{3,}/.test(kw)) {
                const gid = this.normalizeGalleryId(kw);
                const d = await this.comic.loadInfo(gid);
                return {
                    comics: [
                        new Comic({
                            id: gid,
                            title: d.title,
                            subTitle: d.subTitle || ("#" + gid),
                            cover: d.cover,
                        }),
                    ],
                    maxPage: 1,
                };
            }

            const sortOpt = (options && options[0]) ? options[0] : "latest";
            const langScope = (options && options[1]) ? options[1] : "setting";
            const activeLang = langScope === "all" ? "" : (langScope === "chinese" ? "chinese" : this.mangaLang);

            if (!kw) {
                return await this.fetchGalleryList(this.langListBaseUrl(activeLang), sortOpt, page);
            }

            let queryStr = kw;
            if (activeLang && kw.toLowerCase().indexOf(activeLang.toLowerCase()) === -1 && kw.toLowerCase().indexOf("language:") === -1) {
                queryStr += " " + activeLang;
            }
            const searchBase = `${this.baseUrl}/search?q=${encodeURIComponent(queryStr)}`;
            return await this.fetchGalleryList(searchBase, sortOpt, page);
        },
    };

    parseReaderPages(readerHtml) {
        const extMap = { w: "webp", j: "jpg", p: "png", g: "gif", b: "bmp", a: "avif" };
        const mediaUrlMatch = readerHtml.match(/media_url\s*:\s*['"]([^'"]+)['"]/i);
        let mediaUrl = mediaUrlMatch ? mediaUrlMatch[1].trim() : "https://3-hentai.xyz/";
        if (!mediaUrl.endsWith("/")) mediaUrl += "/";

        const mediaIdMatch = readerHtml.match(/"media_id"\s*:\s*"?(\d+)"?/i);
        const pagesMatch = readerHtml.match(/"pages"\s*:\s*(\[\s*\{[\s\S]*?\}\s*\])/);
        if (!mediaIdMatch || !pagesMatch) return [];

        const mediaId = mediaIdMatch[1];
        let pages;
        try {
            pages = JSON.parse(pagesMatch[1]);
        } catch (_) {
            return [];
        }
        if (!Array.isArray(pages) || pages.length === 0) return [];

        const images = [];
        for (let i = 0; i < pages.length; i++) {
            const t = String(pages[i]?.t || "w").toLowerCase();
            const ext = extMap[t] || "webp";
            images.push(`${mediaUrl}${mediaId}/${i + 1}.${ext}`);
        }
        return images;
    }

    comic = {
        idMatch: "^\\d+$",

        loadInfo: async (id) => {
            const gid = this.normalizeGalleryId(id);
            const url = `${this.baseUrl}/d/${gid}/`;
            const body = await this.fetchHtml(url);
            const doc = new HtmlDocument(body);
            try {
                const title = this.text(doc.querySelector("#main-info h1")) ||
                    this.text(doc.querySelector("h1"));
                if (!title) throw new Error("未解析到 3Hentai 画廊标题");

                const altTitle = this.text(doc.querySelector("#main-info .middle-title"));
                const cover = this.imgAttr(doc.querySelector("#main-cover img")) ||
                    this.imgAttr(doc.querySelector("#thumbnail-gallery img"));
                if (!cover) throw new Error("未解析到 3Hentai 画廊封面");

                const labelMap = {
                    "Parodies": "原作",
                    "Characters": "角色",
                    "Tags": "标签",
                    "Artists": "画师",
                    "Groups": "社团",
                    "Languages": "语言",
                    "Categories": "分类",
                };
                const tags = {};
                let pageCountStr = "";
                let uploadTime = "";

                for (const tc of doc.querySelectorAll("#tags .tag-container")) {
                    const fullTxt = this.text(tc);
                    const colonIdx = fullTxt.indexOf(":");
                    if (colonIdx <= 0) continue;
                    const rawKey = fullTxt.slice(0, colonIdx).trim();

                    if (rawKey === "Pages") {
                        pageCountStr = this.text(tc.querySelector(".field-light-text")) ||
                            fullTxt.slice(colonIdx + 1).trim();
                        continue;
                    }
                    if (rawKey === "Uploaded") {
                        const timeEl = tc.querySelector("time");
                        const dt = String(timeEl?.attributes?.datetime || "").trim();
                        uploadTime = dt ? dt.slice(0, 10) : (this.text(timeEl) || fullTxt.slice(colonIdx + 1).trim());
                        continue;
                    }

                    const cnLabel = labelMap[rawKey] || rawKey;
                    const items = [];
                    for (const a of tc.querySelectorAll("a.name, span.filter-elem a")) {
                        const name = this.text(a);
                        if (name && !items.includes(name)) items.push(name);
                    }
                    if (items.length > 0) tags[cnLabel] = items;
                }

                const thumbnails = [];
                for (const img of doc.querySelectorAll("#thumbnail-gallery .single-thumb img")) {
                    const tu = this.imgAttr(img);
                    if (tu && !thumbnails.includes(tu)) thumbnails.push(tu);
                }

                const recommend = this.parseDoujins(doc, "#similar-content div.doujin")
                    .filter(c => c.id !== gid);

                const chapters = new Map();
                chapters.set(gid, pageCountStr ? `全一话 (${pageCountStr}P)` : "全一话");

                const descParts = [];
                if (altTitle && altTitle !== title) descParts.push(altTitle);
                const metaLine = [];
                if (pageCountStr) metaLine.push(`页数: ${pageCountStr}P`);
                if (uploadTime) metaLine.push(`上传: ${uploadTime}`);
                metaLine.push(`编号: #d${gid}`);
                descParts.push(metaLine.join(" · "));

                const subTitle = (tags["画师"] && tags["画师"].join(", ")) ||
                    (tags["社团"] && tags["社团"].join(", ")) ||
                    `#d${gid}`;

                return new ComicDetails({
                    title,
                    subTitle,
                    cover,
                    description: descParts.join("\n"),
                    tags,
                    chapters,
                    thumbnails: thumbnails.length > 0 ? thumbnails : undefined,
                    recommend,
                    uploadTime: uploadTime || undefined,
                    url,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const gid = this.normalizeGalleryId(comicId || epId);
            const readerUrl = `${this.baseUrl}/d/${gid}/1/`;
            const readerHtml = await this.fetchHtml(readerUrl, `${this.baseUrl}/d/${gid}/`);
            let images = this.parseReaderPages(readerHtml);

            if (images.length === 0) {
                const detailHtml = await this.fetchHtml(`${this.baseUrl}/d/${gid}/`);
                const doc = new HtmlDocument(detailHtml);
                try {
                    for (const img of doc.querySelectorAll("#thumbnail-gallery .single-thumb img")) {
                        const tu = this.imgAttr(img);
                        if (tu) {
                            images.push(tu.replace(/(\/\d+)t\.([a-zA-Z0-9]+)$/i, "$1.$2"));
                        }
                    }
                } finally {
                    doc.dispose();
                }
            }

            if (images.length === 0) {
                throw new Error("未解析到 3Hentai 画廊正文图片");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => {
            const fixed = this.absoluteUrl(url);
            let referer = this.baseUrl + "/";
            try {
                if (comicId) referer = `${this.baseUrl}/d/${this.normalizeGalleryId(comicId)}/1/`;
            } catch (_) {}

            const cands = [fixed];
            const m = fixed.match(/^(https?:\/\/[^/]+\/\d+\/\d+)\.([a-z0-9]+)$/i);
            if (m) {
                for (const ext of ["webp", "jpg", "png"]) {
                    const alt = `${m[1]}.${ext}`;
                    if (!cands.includes(alt)) cands.push(alt);
                }
            }
            return this.buildChainConfig(cands, referer, 0);
        },

        onThumbnailLoad: (url) => {
            const fixed = this.absoluteUrl(url);
            const cands = [fixed];
            const m = fixed.match(/^(https?:\/\/[^/]+\/\d+)\/(?:thumb|cover|1t?)\.[a-z0-9]+$/i);
            if (m) {
                for (const suffix of ["thumb.webp", "thumb.jpg", "1t.webp", "1t.jpg", "cover.webp", "cover.jpg"]) {
                    const alt = `${m[1]}/${suffix}`;
                    if (!cands.includes(alt)) cands.push(alt);
                }
            }
            return this.buildChainConfig(cands, this.baseUrl + "/", 0);
        },

        onClickTag: (namespace, tag) => {
            const nsMap = {
                "原作": "parody",
                "角色": "character",
                "标签": "tag",
                "画师": "artist",
                "社团": "group",
                "语言": "language",
                "分类": "category",
            };
            const prefix = nsMap[namespace];
            const kw = prefix ? `${prefix}:"${tag}"` : `"${tag}"`;
            return {
                page: "search",
                attributes: { keyword: kw },
            };
        },

        link: {
            domains: ["3hentai.to", "3hentai.net"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/d\/(\d+)/i);
                return m ? m[1] : null;
            },
        },
    };
}
