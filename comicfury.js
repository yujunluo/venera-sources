/**
 * ComicFury (comicfury.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（中文精选 / 全站热门 / 最近更新）、语种与分级浏览、搜索、成人内容警告页自动确认及 PNG 原图直连。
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
        return "源站访问受限（HTTP 401，该站无需注册登录）：请稍后刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切换网络或代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：请检查网络或切换分流后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁（HTTP 429）：请稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 ComicFury 服务器，请检查网络设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class ComicFury extends ComicSource {
    name = "ComicFury";

    key = "comicfury";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/comicfury.js";

    HOST = "https://comicfury.com";

    FALLBACK_COVER = "https://comicfury.com/apple-touch-icon.png";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    headers(referer, extra) {
        return Object.assign({
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        }, extra || {});
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    fixUrl(u, baseOrigin) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        const origin = baseOrigin || this.HOST;
        if (s.startsWith("/")) return origin + s;
        return origin + "/" + s;
    }

    fixCover(u) {
        const fixed = this.fixUrl(u, this.HOST);
        // ComicFury 默认无头像作品返回 .svg 矢量占位图，Venera 图片校验器要求光栅位图，统一替换为官方 PNG 图标
        if (!fixed || /\.svg(?:[?#].*)?$/i.test(fixed)) {
            return this.FALLBACK_COVER;
        }
        return fixed;
    }

    cleanSlug(val) {
        const s = String(val == null ? "" : val).trim();
        if (!s) throw new Error("无效的 ComicFury 漫画标识");
        const mUrlParam = s.match(/[?&]url=([a-zA-Z0-9_-]+)/);
        if (mUrlParam) return mUrlParam[1];
        const mRead = s.match(/\/read\/([a-zA-Z0-9_-]+)/i);
        if (mRead) return mRead[1];
        const mHost = s.match(/^https?:\/\/([a-zA-Z0-9_-]+)\.(?:comicfury\.com|webcomic\.ws)/i);
        if (mHost && mHost[1].toLowerCase() !== "www" && mHost[1].toLowerCase() !== "img") {
            return mHost[1];
        }
        return s.split(/[/?#]/).filter(Boolean)[0];
    }

    getOrigin(fullUrl) {
        const m = String(fullUrl || "").match(/^(https?:\/\/[^/?#]+)/i);
        return m ? m[1] : this.HOST;
    }

    async fetchHtml(urlOrPath, referer) {
        const fullUrl = /^https?:\/\//i.test(urlOrPath) ? urlOrPath : this.fixUrl(urlOrPath, this.HOST);
        let res = await Network.get(fullUrl, this.headers(referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let html = String(res.body || "");
        // 对齐 ContentWarningInterceptor.kt：遇到作品年龄/内容警告表单自动携带页面 token 确认浏览
        if (html.includes("Content Warning") && html.includes("View Webcomic")) {
            const doc = new HtmlDocument(html);
            let token = "";
            let hasProceed = false;
            try {
                const proceedEl = doc.querySelector('input[name="proceed"]');
                const tokenEl = doc.querySelector('input[name="token"]');
                hasProceed = String(proceedEl?.attributes?.value || "") === "View Webcomic";
                token = String(tokenEl?.attributes?.value || "").trim();
            } finally {
                doc.dispose();
            }
            if (hasProceed && token) {
                const origin = this.getOrigin(fullUrl);
                const formBody = `token=${encodeURIComponent(token)}&proceed=${encodeURIComponent("View Webcomic")}`;
                const postRes = await Network.post(
                    fullUrl,
                    this.headers(fullUrl, {
                        "Content-Type": "application/x-www-form-urlencoded",
                        "Origin": origin,
                    }),
                    formBody
                );
                if (postRes.status === 200 && typeof postRes.body === "string" && postRes.body.trim()) {
                    html = postRes.body;
                }
            }
        }
        return html;
    }

    parseSearchDoc(html) {
        const doc = new HtmlDocument(html);
        try {
            const comics = [];
            const seen = new Set();
            for (const card of doc.querySelectorAll("div.webcomic-result")) {
                const linkEl = card.querySelector("div.webcomic-result-avatar a") || card.querySelector("div.webcomic-result-title a");
                const href = String(linkEl?.attributes?.href || "").trim();
                if (!href) continue;
                let slug = "";
                try {
                    slug = this.cleanSlug(href);
                } catch (_) {
                    continue;
                }
                if (!slug || seen.has(slug)) continue;

                const titleEl = card.querySelector("div.webcomic-result-title");
                const title = String(titleEl?.attributes?.title || "").trim() || this.text(titleEl);
                if (!title) continue;

                const imgEl = card.querySelector("div.webcomic-result-avatar img");
                const cover = this.fixCover(imgEl?.attributes?.src);
                const desc = this.text(card.querySelector("div.webcomic-result-description"));
                const tagNodes = card.querySelectorAll("div.webcomic-result-Genre span, div.description-tags span");
                const tags = tagNodes.map(n => this.text(n)).filter(Boolean).slice(0, 5);

                seen.add(slug);
                comics.push(new Comic({
                    id: slug,
                    title,
                    subTitle: slug,
                    cover,
                    tags,
                    description: desc,
                }));
            }
            const hasNext = doc.querySelector("div.search-next-page") != null;
            return { comics, hasNext };
        } finally {
            doc.dispose();
        }
    }

    async querySearch({ page = 1, query = "", language = "", sort = "1", completed = "1" }) {
        const p = page || 1;
        const allowNsfw = this.loadSetting("allowNsfw") !== false;
        const flagVal = allowNsfw ? "2" : "0";
        const qs = [
            `query=${encodeURIComponent(query)}`,
            `page=${encodeURIComponent(p)}`,
            `language=${encodeURIComponent(language)}`,
            `sort=${encodeURIComponent(sort)}`,
            `completed=${encodeURIComponent(completed)}`,
            `fv=${flagVal}`,
            `fn=${flagVal}`,
            `fl=2`,
            `fs=${flagVal}`,
        ];
        const html = await this.fetchHtml(`/search.php?${qs.join("&")}`);
        const { comics, hasNext } = this.parseSearchDoc(html);
        return {
            comics,
            maxPage: hasNext ? p + 1 : p,
        };
    }

    explore = [
        {
            title: "中文与热门",
            type: "singlePageWithMultiPart",
            load: async () => {
                const [zhPop, allPop, allLatest] = await Promise.all([
                    this.querySearch({ page: 1, language: "zh", sort: "1" }),
                    this.querySearch({ page: 1, language: "", sort: "1" }),
                    this.querySearch({ page: 1, language: "", sort: "2" }),
                ]);
                const sections = {};
                if (zhPop.comics.length > 0) {
                    sections["中文原创漫画"] = zhPop.comics;
                }
                if (allPop.comics.length > 0) {
                    sections["全站人气榜"] = allPop.comics;
                }
                if (allLatest.comics.length > 0) {
                    sections["最新更新连载"] = allLatest.comics;
                }
                return sections;
            },
        },
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => {
                const pref = this.loadSetting("language") || "zh_priority";
                const lang = pref === "zh_priority" ? "zh" : (pref === "all" ? "" : pref);
                const res = await this.querySearch({ page, language: lang, sort: "1" });
                if (res.comics.length === 0 && (page || 1) === 1 && lang) {
                    return this.querySearch({ page: 1, language: "", sort: "1" });
                }
                return res;
            },
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const pref = this.loadSetting("language") || "zh_priority";
                const lang = pref === "zh_priority" ? "zh" : (pref === "all" ? "" : pref);
                const res = await this.querySearch({ page, language: lang, sort: "2" });
                if (res.comics.length === 0 && (page || 1) === 1 && lang) {
                    return this.querySearch({ page: 1, language: "", sort: "2" });
                }
                return res;
            },
        },
    ];

    category = {
        title: "ComicFury",
        parts: [
            {
                name: "语种分区",
                type: "fixed",
                itemType: "category",
                categories: ["全部", "中文漫画", "英文漫画", "日文漫画", "西语漫画", "法语漫画", "无字漫画"],
                categoryParams: ["all", "zh", "en", "ja", "es", "fr", "notext"],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const sort = (options && options[0]) || "1";
            const completed = (options && options[1]) || "1";
            const lang = (!param || param === "all") ? "" : String(param);
            return this.querySearch({ page: page || 1, language: lang, sort, completed });
        },
        optionList: [
            {
                options: [
                    "1-人气热门",
                    "2-最近更新",
                    "0-默认相关",
                ],
            },
            {
                options: [
                    "1-全部状态",
                    "0-仅已完结",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const sort = (options && options[0]) || "0";
            const pref = this.loadSetting("language") || "zh_priority";
            const p = page || 1;

            if (pref === "zh_priority") {
                const zhRes = await this.querySearch({ page: p, query: kw, language: "zh", sort });
                if (zhRes.comics.length > 0) return zhRes;
                return this.querySearch({ page: p, query: kw, language: "", sort });
            }
            const lang = pref === "all" ? "" : pref;
            const res = await this.querySearch({ page: p, query: kw, language: lang, sort });
            if (res.comics.length === 0 && p === 1 && lang) {
                return this.querySearch({ page: 1, query: kw, language: "", sort });
            }
            return res;
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "0-相关度",
                    "1-人气热门",
                    "2-最近更新",
                ],
            },
        ],
    };

    extractArchiveComicsFromHtml(html, baseOrigin, chapterHeader) {
        const doc = new HtmlDocument(html);
        try {
            const items = [];
            for (const a of doc.querySelectorAll("a")) {
                if (!a.querySelector("div.archive-comic")) continue;
                const href = this.fixUrl(a.attributes?.href, baseOrigin);
                if (!href) continue;
                const rawName = this.text(a.querySelector(".archive-comic-title")) || this.text(a);
                const dateText = this.text(a.querySelector(".archive-comic-date"));
                const title = chapterHeader
                    ? `${chapterHeader} - ${rawName || "Page"}`
                    : (rawName || "Page");
                items.push({ url: href, title, dateText });
            }
            let nextUrl = "";
            const curPage = doc.querySelector("span.vfpagecurrent");
            const nextSib = curPage ? curPage.nextElementSibling : null;
            if (nextSib && nextSib.localName === "a" && (nextSib.classNames || []).includes("vfpage")) {
                nextUrl = this.fixUrl(nextSib.attributes?.href, baseOrigin);
            }
            return { items, nextUrl };
        } finally {
            doc.dispose();
        }
    }

    async collectArchivePages(firstHtml, baseOrigin, chapterHeader) {
        const all = [];
        let curHtml = firstHtml;
        let safety = 0;
        while (safety < 8) {
            const { items, nextUrl } = this.extractArchiveComicsFromHtml(curHtml, baseOrigin, chapterHeader);
            all.push(...items);
            if (!nextUrl) break;
            curHtml = await this.fetchHtml(nextUrl, this.HOST + "/");
            safety++;
        }
        return all;
    }

    comic = {
        loadInfo: async (id) => {
            const slug = this.cleanSlug(id);
            const profileUrl = `${this.HOST}/comicprofile.php?url=${encodeURIComponent(slug)}`;
            const archiveUrl = `${this.HOST}/read/${encodeURIComponent(slug)}/archive`;

            const [profileHtml, archiveHtml] = await Promise.all([
                this.fetchHtml(profileUrl, this.HOST + "/"),
                this.fetchHtml(archiveUrl, profileUrl),
            ]);

            let title = slug;
            let cover = this.FALLBACK_COVER;
            let description = "";
            const authors = [];
            const genreTags = [];

            const pDoc = new HtmlDocument(profileHtml);
            try {
                const rawDocTitle = this.text(pDoc.querySelector("title"));
                const cleanedTitle = rawDocTitle.replace(/\s*-\s*Webcomic profile.*$/i, "").trim();
                title = this.text(pDoc.querySelector("h1")) || cleanedTitle || slug;

                const avatarImg = pDoc.querySelector("div.comic-avatar img, img[src*='/comicavatars/'], div.authoravatar img");
                const ogImg = pDoc.querySelector('meta[property="og:image"]');
                cover = this.fixCover(avatarImg?.attributes?.src || ogImg?.attributes?.content);

                for (const a of pDoc.querySelectorAll("a.authorname")) {
                    const n = this.text(a);
                    if (n && !authors.includes(n)) authors.push(n);
                }

                const desTagsDiv = pDoc.querySelector("div.description-tags");
                if (desTagsDiv) {
                    for (const ch of desTagsDiv.children || []) {
                        const t = this.text(ch);
                        if (t && !genreTags.includes(t)) genreTags.push(t);
                    }
                    const parentText = this.text(desTagsDiv.parent);
                    const tagsJoined = this.text(desTagsDiv);
                    description = parentText.replace(tagsJoined, "").trim();
                }
                if (!description) {
                    description = this.text(pDoc.querySelector("div.username-and-title em")) ||
                        String(pDoc.querySelector('meta[name="description"]')?.attributes?.content || "").trim();
                }
            } finally {
                pDoc.dispose();
            }

            // 解析章节目录：注意严禁使用 Dart package:html 不支持的 :has() 伪类
            const subChapters = [];
            const aDoc = new HtmlDocument(archiveHtml);
            try {
                for (const a of aDoc.querySelectorAll("a")) {
                    if (!a.querySelector("div.archive-chapter")) continue;
                    const href = this.fixUrl(a.attributes?.href, this.HOST);
                    if (!href) continue;
                    const header = this.text(a.querySelector(".archive-chapter-title")) || this.text(a);
                    subChapters.push({ url: href, header });
                }
            } finally {
                aDoc.dispose();
            }

            const collected = [];
            if (subChapters.length > 0) {
                const capped = subChapters.slice(0, 24);
                for (let i = 0; i < capped.length; i += 4) {
                    const batch = capped.slice(i, i + 4);
                    const batchResults = await Promise.all(
                        batch.map(async (sc) => {
                            const subHtml = await this.fetchHtml(sc.url, archiveUrl);
                            return this.collectArchivePages(subHtml, this.HOST, sc.header);
                        })
                    );
                    for (const list of batchResults) {
                        collected.push(...list);
                    }
                }
            } else {
                const directList = await this.collectArchivePages(archiveHtml, this.HOST, "");
                collected.push(...directList);
            }

            // 若作者禁用了无限滚动阅读器，回退至自定义二级域名 <slug>.webcomic.ws/archive/comics
            if (collected.length === 0) {
                try {
                    const customOrigin = `https://${slug}.webcomic.ws`;
                    const customHtml = await this.fetchHtml(`${customOrigin}/archive/comics`, profileUrl);
                    const cDoc = new HtmlDocument(customHtml);
                    try {
                        for (const el of cDoc.querySelectorAll("div.archivecomic, div.nl-archivecomic")) {
                            const a = el.querySelector("a");
                            if (!a) continue;
                            const href = this.fixUrl(a.attributes?.href, customOrigin);
                            if (!href) continue;
                            const name = this.text(a) || "Page";
                            collected.push({ url: href, title: name, dateText: "" });
                        }
                    } finally {
                        cDoc.dispose();
                    }
                } catch (_) {}
            }

            if (collected.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const chapters = new Map();
            for (const item of collected) {
                const epKey = String(item.url).trim();
                if (!epKey || chapters.has(epKey)) continue;
                chapters.set(epKey, item.title);
            }

            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const tags = {};
            if (authors.length) tags["作者"] = authors;
            if (genreTags.length) tags["题材"] = genreTags;

            return new ComicDetails({
                title,
                subTitle: authors.join(", "),
                cover,
                description,
                tags,
                chapters,
                url: archiveUrl,
            });
        },

        loadEp: async (comicId, epId) => {
            const raw = String(epId == null ? "" : epId).trim();
            if (!raw) throw new Error("无效的 ComicFury 章节地址");
            const epUrl = /^https?:\/\//i.test(raw) ? raw : this.fixUrl(raw, this.HOST);
            const origin = this.getOrigin(epUrl);
            const html = await this.fetchHtml(epUrl, this.HOST + "/");
            const doc = new HtmlDocument(html);
            try {
                const images = [];
                const comicPage = doc.querySelector("div.is--comic-page");
                if (comicPage) {
                    for (const img of comicPage.querySelectorAll("div.is--image-segment img")) {
                        const src = this.fixUrl(img.attributes?.src, origin);
                        if (/^https?:\/\//i.test(src) && !images.includes(src)) {
                            images.push(src);
                        }
                    }
                }
                if (images.length === 0) {
                    for (const img of doc.querySelectorAll("#comicimage")) {
                        const src = this.fixUrl(img.attributes?.src, origin);
                        if (/^https?:\/\//i.test(src) && !images.includes(src)) {
                            images.push(src);
                        }
                    }
                }
                if (images.length === 0) {
                    throw new Error("未获取到 ComicFury 正文图片");
                }
                return { images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url) => ({
            url: this.fixUrl(url, this.HOST),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/png,image/webp,image/jpeg,image/gif,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => ({
            url: this.fixCover(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/png,image/webp,image/jpeg,image/gif,image/*,*/*;q=0.8",
            },
        }),

        link: {
            domains: ["comicfury.com"],
            linkToId: (url) => {
                try {
                    return this.cleanSlug(url);
                } catch (_) {
                    return null;
                }
            },
        },
    };

    settings = {
        language: {
            title: "浏览与搜索语言偏好",
            type: "select",
            options: [
                { value: "zh_priority", text: "中文优先（无结果自动回退全语种）" },
                { value: "zh", text: "中文 (Chinese)" },
                { value: "en", text: "English" },
                { value: "ja", text: "日本語" },
                { value: "all", text: "全语种" },
            ],
            default: "zh_priority",
        },
        allowNsfw: {
            title: "包含成人/限制级分级漫画",
            type: "switch",
            default: true,
        },
    };
}
