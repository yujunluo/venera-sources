/**
 * 云虫漫画 (cloudinsect.com) Venera 漫画源
 * 版本: 1.0.0
 * WLOP 个人原创 2K 超清厚涂原画漫画《云虫》(CloudInsect) 官方站。
 * 支持发现、分类、本地全字段搜索、章节目录正序解析与 2048px 原画直连（国内宽带直连免盾）。
 * 免登录直连，严禁配置假登录项。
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
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：该站支持国内网络直连免盾，建议关闭海外代理/对该域名分流直连，或点击「完成人机验证」后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换为国内直连分流" + suffix;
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

class CloudInsect extends ComicSource {
    name = "云虫漫画";

    key = "cloudinsect";

    version = "1.0.3";

    minAppVersion = "1.4.0";

    tags = ["S级", "国漫", "中文", "仅国内"];

    url = "https://yujunluo.github.io/venera-sources/cloudinsect.js";

    HOST = "https://cloudinsect.com";

    COMIC_ID = "cloudinsect";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return this.HOST + "/" + s.replace(/^\.\/+/, "");
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    zhText(node) {
        if (!node) return "";
        const attr = node.attributes?.["data-zh"] || node.attributes?.["data-zh-hans"] || "";
        if (attr && String(attr).trim()) {
            return String(attr).replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
        }
        return this.text(node);
    }

    async getHtml(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + (path.startsWith("/") ? path : "/" + path));
        const res = await Network.get(full, this.headers(referer));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("云虫漫画站返回空页面，请稍后重试");
        }
        return res.body;
    }

    allLangTexts(node) {
        if (!node) return "";
        const attrs = node.attributes || {};
        const parts = [this.text(node)];
        for (const k of ["data-zh", "data-zh-hans", "data-zh-hant", "data-en", "data-ja"]) {
            if (attrs[k]) {
                parts.push(String(attrs[k]).replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim());
            }
        }
        return parts.filter(Boolean).join(" ");
    }

    async parseCatalog() {
        const html = await this.getHtml("/", this.HOST + "/");
        const doc = new HtmlDocument(html);
        try {
            const titleNode = doc.querySelector("#site-title");
            const subNode = doc.querySelector("p.subtitle");
            const title = this.zhText(titleNode) || "云虫";
            const description = this.zhText(subNode) || "WLOP 原创全彩厚涂漫画《云虫》";

            const rows = doc.querySelectorAll("nav.catalog a.chapter-row, a.chapter-row");
            let cover = "";
            const chapters = new Map();
            const chapterTitles = [];
            const extraTexts = [this.allLangTexts(titleNode), this.allLangTexts(subNode)];

            // 首页目录本身即为正序（01 第零章 楔子 → 最新章）
            for (const row of rows) {
                const style = String(row.attributes?.style || "");
                if (!cover && style) {
                    const m = style.match(/url\(\s*['"]?([^'")]+)['"]?\s*\)/i);
                    if (m && m[1]) cover = this.fixUrl(m[1]);
                }
                const href = String(row.attributes?.href || "").trim();
                if (!href) continue;
                const epPath = href
                    .replace(/^https?:\/\/[^/]+\//i, "")
                    .replace(/^\/+/, "")
                    .split(/[?#]/)[0]
                    .trim();
                if (!epPath) continue;
                const nameNode = row.querySelector(".chapter-name");
                const chName = this.zhText(nameNode) || this.text(row);
                if (!chName) continue;
                if (!chapters.has(epPath)) {
                    chapters.set(epPath, chName);
                    chapterTitles.push(chName);
                    extraTexts.push(this.allLangTexts(nameNode || row));
                }
            }

            if (!cover) {
                cover = `${this.HOST}/assets/chapter-banners/chapter-0-prologue.jpg`;
            }

            const latestTitle = chapterTitles.length > 0 ? chapterTitles[chapterTitles.length - 1] : "";
            const comic = new Comic({
                id: this.COMIC_ID,
                title,
                subTitle: latestTitle ? `WLOP · 更新至 ${latestTitle}` : "WLOP",
                cover,
                tags: ["WLOP", "2K全彩", "国漫"],
                description,
            });

            return {
                title,
                cover,
                description,
                chapters,
                chapterTitles,
                extraTexts,
                comic,
            };
        } finally {
            doc.dispose();
        }
    }

    explore = [
        {
            title: "云虫漫画",
            type: "singlePageWithMultiPart",
            load: async () => {
                const { comic } = await this.parseCatalog();
                return {
                    "WLOP 原创全彩连载": [comic],
                };
            },
        },
    ];

    category = {
        title: "云虫漫画",
        parts: [
            {
                name: "作品分类",
                type: "fixed",
                itemType: "category",
                categories: ["全部", "2K原画连载"],
                categoryParams: ["all", "art"],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const { comic } = await this.parseCatalog();
            return {
                comics: [comic],
                maxPage: 1,
            };
        },
        optionList: [],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim().toLowerCase();
            if (!kw) return { comics: [], maxPage: 1 };
            const { comic, chapterTitles, extraTexts } = await this.parseCatalog();
            const haystack = [
                comic.id,
                comic.title,
                comic.subTitle,
                comic.description,
                ...(comic.tags || []),
                ...chapterTitles,
                ...(extraTexts || []),
                "云虫",
                "云虫漫画",
                "鬼刀",
                "wlop",
                "cloudinsect",
                "cloud insect",
                "manhua",
                "original",
                "乌骓",
                "项羽",
            ].join(" ").toLowerCase();
            return {
                comics: haystack.includes(kw) ? [comic] : [],
                maxPage: 1,
            };
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const { title, cover, description, chapters } = await this.parseCatalog();
            if (chapters.size === 0) {
                throw new Error("未获取到云虫漫画章节列表");
            }
            return new ComicDetails({
                title,
                subTitle: "WLOP",
                cover,
                description,
                tags: {
                    "作者": ["WLOP"],
                    "题材": ["奇幻", "历史", "2K厚涂原画"],
                    "状态": ["连载中"],
                },
                chapters,
                url: `${this.HOST}/`,
            });
        },

        loadEp: async (comicId, epId) => {
            const cleanEp = String(epId == null ? "" : epId)
                .trim()
                .replace(/^https?:\/\/[^/]+\//i, "")
                .replace(/^\/+/, "");
            if (!cleanEp) throw new Error("无效的云虫漫画章节 ID");
            const html = await this.getHtml(`/${cleanEp}`, `${this.HOST}/`);
            const doc = new HtmlDocument(html);
            try {
                // 优先取简体中文容器，避免旧章节多语种副本造成图片重复
                const container = doc.querySelector("main.comic[data-lang-page='zh']") ||
                    doc.querySelector("main.comic[data-lang-page='zhhans']") ||
                    doc.querySelector("main.comic") ||
                    doc;
                let nodes = container.querySelectorAll("figure.panel img");
                if (!nodes || nodes.length === 0) {
                    nodes = container.querySelectorAll("img");
                }
                const images = [];
                const seen = new Set();
                for (const img of nodes) {
                    const src = img.attributes?.["data-src"] ||
                        img.attributes?.src ||
                        "";
                    if (!src) continue;
                    const full = this.fixUrl(src);
                    if (/^https?:\/\//i.test(full) && !seen.has(full)) {
                        seen.add(full);
                        images.push(full);
                    }
                }
                if (images.length === 0) {
                    throw new Error("未提取到章节原画图片");
                }
                return { images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            let referer = `${this.HOST}/`;
            if (epId) {
                const cleanEp = String(epId).trim().replace(/^https?:\/\/[^/]+\//i, "").replace(/^\/+/, "");
                if (cleanEp) referer = `${this.HOST}/${cleanEp}`;
            }
            return {
                url: this.fixUrl(url),
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                },
            };
        },

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": `${this.HOST}/`,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
