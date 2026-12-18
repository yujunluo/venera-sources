/**
 * HentaiFox (hentaifox.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: GalleryAdults 架构，默认中文分区 (/language/chinese/) + $.parseJSON 全页原图直连解析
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

class HentaiFox extends ComicSource {
    name = "HentaiFox";

    key = "hentaifox";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "英文"];

    url = "https://yujunluo.github.io/venera-sources/hentaifox.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    settings = {
        domains: {
            title: "选择域名",
            type: "select",
            options: [
                { value: "https://hentaifox.com", text: "hentaifox.com (主站)" }
            ],
            default: "https://hentaifox.com"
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
                { value: "translated", text: "翻译版 (Translated)" }
            ],
            default: "chinese"
        }
    };

    get baseUrl() {
        const d = this.loadSetting("domains");
        return String(d || "https://hentaifox.com").replace(/\/+$/, "");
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

    imgAttr(el) {
        if (!el || !el.attributes) return "";
        const a = el.attributes;
        const raw = a["data-cfsrc"] || a["data-src"] || a["data-lazy-src"] ||
            (a.srcset ? String(a.srcset).trim().split(/\s+/)[0] : "") ||
            a.src || "";
        return this.absoluteUrl(raw);
    }

    ownText(el) {
        if (!el) return "";
        const nodes = el.nodes || [];
        const parts = [];
        for (const n of nodes) {
            if (n.type === "text") {
                const t = String(n.text || "").trim();
                if (t) parts.push(t);
            }
        }
        if (parts.length > 0) return parts.join(" ").trim();
        return String(el.text || "").replace(/\s*\d+\s*$/, "").trim();
    }

    normalizeGalleryId(raw) {
        const s = String(raw || "").trim();
        if (/^\d+$/.test(s)) return s;
        const m = s.match(/\/gallery\/(\d+)/i);
        return m ? m[1] : s.replace(/\D+/g, "");
    }

    addPageUri(baseUri, page) {
        const p = Math.max(1, Number(page) || 1);
        const clean = String(baseUri || "");
        if (p <= 1) {
            return clean.indexOf("?") !== -1 ? clean : (clean.replace(/\/+$/, "") + "/");
        }
        if (clean.indexOf("?") !== -1) {
            return clean + "&page=" + p;
        }
        const trimmed = clean.replace(/\/+$/, "");
        if (trimmed === this.baseUrl && p === 2) {
            return trimmed + "/page/2/";
        }
        return trimmed + "/pag/" + p + "/";
    }

    async fetchHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        return String(res.body || "");
    }

    parseThumbs(doc, filterLangCode) {
        const comics = [];
        const seen = {};
        for (const el of doc.querySelectorAll("div.thumb")) {
            if (filterLangCode) {
                const dataLang = (el.attributes && el.attributes["data-languages"]) ? String(el.attributes["data-languages"]).trim() : "";
                if (dataLang) {
                    const codes = dataLang.split(/\s+/);
                    if (codes.indexOf(filterLangCode) === -1) continue;
                }
            }
            const link = el.querySelector(".inner_thumb a") || el.querySelector("a[href*='/gallery/']");
            const caption = el.querySelector(".caption");
            const img = el.querySelector(".inner_thumb img") || el.querySelector("img");
            if (!link || !link.attributes) continue;
            const gid = this.normalizeGalleryId(link.attributes.href);
            if (!gid || seen[gid]) continue;
            const title = String((caption && caption.text) || (img && img.attributes && img.attributes.alt) || "").replace(/\s+/g, " ").trim();
            const cover = this.imgAttr(img);
            if (!title || !cover) continue;
            seen[gid] = true;
            comics.push(new Comic({
                id: gid,
                title: title,
                cover: cover
            }));
        }
        return comics;
    }

    parseMaxPage(doc, currentPage) {
        const p = Math.max(1, Number(currentPage) || 1);
        let maxPage = p;
        for (const a of doc.querySelectorAll(".pagination a, a[rel='next']")) {
            const rel = (a.attributes && a.attributes.rel) ? String(a.attributes.rel) : "";
            if (rel === "next" && maxPage <= p) maxPage = p + 1;
            const txt = String(a.text || "").trim();
            const num = parseInt(txt, 10);
            if (!isNaN(num) && num > maxPage) maxPage = num;
            const href = (a.attributes && a.attributes.href) ? String(a.attributes.href) : "";
            const m = href.match(/(?:\/pag\/|\/page\/|[?&]page=)(\d+)/i);
            if (m) {
                const hp = parseInt(m[1], 10);
                if (!isNaN(hp) && hp > maxPage) maxPage = hp;
            }
        }
        return maxPage;
    }

    async fetchGalleryPage(url, page, filterLangCode) {
        const fullUrl = this.addPageUri(url, page);
        const body = await this.fetchHtml(fullUrl);
        const doc = new HtmlDocument(body);
        try {
            let comics = this.parseThumbs(doc, filterLangCode);
            if (comics.length === 0 && filterLangCode) {
                comics = this.parseThumbs(doc, null);
            }
            const maxPage = comics.length > 0 ? this.parseMaxPage(doc, page) : 1;
            return { comics: comics, maxPage: maxPage };
        } finally {
            doc.dispose();
        }
    }

    langCodeOf(langName) {
        const map = {
            english: "1",
            translated: "2",
            japanese: "5",
            chinese: "6",
            korean: "11"
        };
        return map[langName] || null;
    }

    popularUrlForLang(lang) {
        if (!lang) return this.baseUrl + "/";
        return this.baseUrl + "/language/" + lang + "/popular";
    }

    latestUrlForLang(lang) {
        if (!lang) return this.baseUrl + "/";
        return this.baseUrl + "/language/" + lang;
    }

    explore = [
        {
            title: "热门画廊",
            type: "multiPageComicList",
            load: async (page) => {
                const lang = this.mangaLang;
                return await this.fetchGalleryPage(this.popularUrlForLang(lang), page, null);
            }
        },
        {
            title: "最新上传",
            type: "multiPageComicList",
            load: async (page) => {
                const lang = this.mangaLang;
                return await this.fetchGalleryPage(this.latestUrlForLang(lang), page, null);
            }
        }
    ];

    category = {
        title: "HentaiFox",
        parts: [
            {
                name: "语种分区",
                type: "fixed",
                categories: ["中文专区", "全部语种", "日语原版", "英语专区", "韩语专区", "无字纯图"],
                itemType: "category",
                categoryParams: ["lang:chinese", "lang:all", "lang:japanese", "lang:english", "lang:korean", "lang:speechless"]
            },
            {
                name: "内容类型",
                type: "fixed",
                categories: [
                    "同人志 (Doujinshi)",
                    "漫画 (Manga)",
                    "画师CG (Artist CG)",
                    "游戏CG (Game CG)",
                    "欧美 (Western)",
                    "图集 (Image Set)"
                ],
                itemType: "category",
                categoryParams: [
                    "cat:doujinshi",
                    "cat:manga",
                    "cat:artist-cg",
                    "cat:game-cg",
                    "cat:western",
                    "cat:image-set"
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
                    "popular-按热度",
                    "latest-按最新"
                ]
            }
        ],
        load: async (category, param, options, page) => {
            const pStr = String(param || "lang:chinese");
            const sortOpt = (options && options[0]) ? options[0] : "popular";
            if (pStr.indexOf("lang:") === 0) {
                const lv = pStr.slice(5);
                if (lv === "all") {
                    return await this.fetchGalleryPage(this.baseUrl + "/", page, null);
                }
                const url = this.baseUrl + "/language/" + lv + (sortOpt === "popular" ? "/popular" : "");
                return await this.fetchGalleryPage(url, page, null);
            }
            if (pStr.indexOf("cat:") === 0) {
                const cv = pStr.slice(4);
                const url = this.baseUrl + "/category/" + cv + (sortOpt === "popular" ? "/popular" : "");
                return await this.fetchGalleryPage(url, page, this.langCodeOf(this.mangaLang));
            }
            return await this.fetchGalleryPage(this.popularUrlForLang(this.mangaLang), page, null);
        }
    };

    search = {
        optionList: [
            {
                label: "排序",
                options: [
                    "popular-按热度",
                    "latest-按最新"
                ]
            },
            {
                label: "语言范围",
                options: [
                    "setting-跟随源设置",
                    "chinese-仅中文",
                    "all-全部语种"
                ]
            }
        ],
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (/^\d+$/.test(kw)) {
                const d = await this.comic.loadInfo(kw);
                return {
                    comics: [
                        new Comic({
                            id: kw,
                            title: d.title,
                            cover: d.cover
                        })
                    ],
                    maxPage: 1
                };
            }
            const sortOpt = (options && options[0]) ? options[0] : "popular";
            const langScope = (options && options[1]) ? options[1] : "setting";
            const activeLang = langScope === "all" ? "" : (langScope === "chinese" ? "chinese" : this.mangaLang);

            if (!kw) {
                const base = sortOpt === "popular" ? this.popularUrlForLang(activeLang) : this.latestUrlForLang(activeLang);
                return await this.fetchGalleryPage(base, page, null);
            }

            const terms = [];
            const cleanedKw = kw.replace(/\s+/g, "+");
            if (cleanedKw) terms.push(cleanedKw);
            if (activeLang && kw.toLowerCase().indexOf(activeLang.toLowerCase()) === -1) {
                terms.push(activeLang);
            }
            const qParam = terms.map(t => encodeURIComponent(t).replace(/%2B/gi, "+")).join("+");
            let searchUrl = this.baseUrl + "/search/?q=" + qParam;
            if (sortOpt === "popular") searchUrl += "&sort=popular";
            return await this.fetchGalleryPage(searchUrl, page, this.langCodeOf(activeLang));
        }
    };

    parsePagesFromGalleryHtml(body, doc) {
        const extMap = { p: "png", b: "bmp", g: "gif", w: "webp", j: "jpg" };
        const loadDirEl = doc.querySelector("input#load_dir");
        const loadIdEl = doc.querySelector("input#load_id");
        const loadSrvEl = doc.querySelector("input#load_server");
        const loadPagesEl = doc.querySelector("input#load_pages");

        const loadDir = (loadDirEl && loadDirEl.attributes && loadDirEl.attributes.value) ||
            ((body.match(/id=["']load_dir["'][^>]*value=["']([^"']+)["']/i) || [])[1] || "");
        const loadId = (loadIdEl && loadIdEl.attributes && loadIdEl.attributes.value) ||
            ((body.match(/id=["']load_id["'][^>]*value=["']([^"']+)["']/i) || [])[1] || "");
        const srvNum = (loadSrvEl && loadSrvEl.attributes && loadSrvEl.attributes.value) || "";

        const coverUrl = this.imgAttr(doc.querySelector(".gallery_top .cover img")) ||
            this.imgAttr(doc.querySelector(".gallery_thumb img"));
        const hostMatch = coverUrl.match(/^https?:\/\/([^\/?#]+)/i);
        let serverHost = hostMatch ? hostMatch[1] : "i3.hentaifox.com";
        if (srvNum && /^\d+$/.test(String(srvNum).trim())) {
            const baseHostMatch = this.baseUrl.match(/^https?:\/\/([^\/?#]+)/i);
            const domain = baseHostMatch ? baseHostMatch[1] : "hentaifox.com";
            if (!hostMatch) serverHost = "i" + String(srvNum).trim() + "." + domain;
        }

        const mJson = body.match(/\$\.parseJSON\('([^']+)'\)/);
        if (mJson && loadDir && loadId) {
            const imgMap = JSON.parse(mJson[1]);
            const keys = Object.keys(imgMap).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
            const images = [];
            for (const k of keys) {
                const code = String(imgMap[k] || "j").split(",")[0].trim().toLowerCase();
                const ext = extMap[code] || "jpg";
                images.push("https://" + serverHost + "/" + loadDir + "/" + loadId + "/" + k + "." + ext);
            }
            if (images.length > 0) return images;
        }

        // 回退：从缩略图还原全尺寸图
        const thumbs = [];
        for (const img of doc.querySelectorAll(".gallery_thumb img")) {
            const u = this.imgAttr(img);
            if (u) thumbs.push(u);
        }
        const totalPages = parseInt((loadPagesEl && loadPagesEl.attributes && loadPagesEl.attributes.value) || "0", 10);
        if (thumbs.length > 0 && totalPages > thumbs.length && loadDir && loadId) {
            const firstExt = thumbs[0].split(".").pop() || "jpg";
            for (let idx = thumbs.length + 1; idx <= totalPages; idx++) {
                thumbs.push("https://" + serverHost + "/" + loadDir + "/" + loadId + "/" + idx + "t." + firstExt);
            }
        }
        return thumbs.map(u => u.replace(/t\.([a-zA-Z0-9]+)$/, ".$1"));
    }

    comic = {
        loadInfo: async (id) => {
            const gid = this.normalizeGalleryId(id);
            const url = this.baseUrl + "/gallery/" + gid + "/";
            const body = await this.fetchHtml(url);
            const doc = new HtmlDocument(body);
            try {
                const info = doc.querySelector(".gallery_top") || doc;
                const h1 = info.querySelector("h1");
                const title = String((h1 && h1.text) || "").replace(/\s+/g, " ").trim();
                if (!title) throw new Error("未解析到画廊标题");

                const cover = this.imgAttr(info.querySelector(".cover img")) || this.imgAttr(doc.querySelector(".gallery_thumb img"));
                if (!cover) throw new Error("未解析到画廊封面");

                const tagMap = [
                    ["artists", "画师"],
                    ["groups", "社团"],
                    ["parodies", "原作"],
                    ["characters", "角色"],
                    ["languages", "语言"],
                    ["categories", "分类"],
                    ["tags", "标签"]
                ];
                const tags = {};
                for (const [cls, label] of tagMap) {
                    const items = [];
                    for (const a of info.querySelectorAll("ul." + cls + " a")) {
                        const name = this.ownText(a);
                        if (name && items.indexOf(name) === -1) items.push(name);
                    }
                    if (items.length > 0) tags[label] = items;
                }

                let pageCountStr = "";
                let postedStr = "";
                for (const pEl of info.querySelectorAll(".pages")) {
                    const txt = String(pEl.text || "").trim();
                    if (/^Pages:/i.test(txt)) pageCountStr = txt.replace(/^Pages:\s*/i, "").trim();
                    if (/^Posted:/i.test(txt)) postedStr = txt.replace(/^Posted:\s*/i, "").trim();
                }

                const recommend = this.parseThumbs(doc, null).filter(c => c.id !== gid);

                const chapters = new Map();
                chapters.set(gid, pageCountStr ? ("全一话 (" + pageCountStr + "P)") : "全一话");

                const descParts = [];
                if (pageCountStr) descParts.push("页数: " + pageCountStr + "P");
                if (postedStr) descParts.push("上传: " + postedStr);
                descParts.push("画廊编号: #" + gid);

                return new ComicDetails({
                    title: title,
                    subTitle: (tags["画师"] && tags["画师"].join(", ")) || (tags["社团"] && tags["社团"].join(", ")) || ("#" + gid),
                    cover: cover,
                    description: descParts.join(" · "),
                    tags: tags,
                    chapters: chapters,
                    recommend: recommend,
                    uploadTime: postedStr || undefined,
                    url: url
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const gid = this.normalizeGalleryId(epId || comicId);
            const url = this.baseUrl + "/gallery/" + gid + "/";
            const body = await this.fetchHtml(url);
            const doc = new HtmlDocument(body);
            try {
                const images = this.parsePagesFromGalleryHtml(body, doc);
                if (images.length === 0) {
                    throw new Error("未从画廊页解析到正文图片");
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
            return {
                page: "search",
                attributes: { keyword: '"' + tag + '"' }
            };
        },

        link: {
            domains: ["hentaifox.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/(?:gallery|g)\/(\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
