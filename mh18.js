/**
 * 18漫画 (18mh.app) Venera 漫画源
 * 版本: 2.0.0
 *
 * 背景：旧版源针对 18mh.org（模板 .slicarda/.cardlist）编写，但该域名现在整站挂在
 *       Cloudflare 5 秒盾后面（任何请求都返回 403 "Just a moment..."），源无法通过。
 *       实测 18mh.app 是同一家的新前端（标题「18漫画」，data-site-kind=comic），
 *       无需挑战即可访问，章节图直出 cdn.nodedoor.com，故按本站结构重写。
 *
 * 站点结构（2026-12 实测）：
 *   列表  /comics/list?sort=update|recommend|hot&category_id=NN  → a.card.work-card
 *   搜索  /search?q=关键词                                       → a.card.work-card（同时含小说，按 /comic/ 过滤）
 *   详情  /comic/<id>                                            → h1.detail-title / .detail-cover / .meta-item / .detail-tags / .detail-blurb / a.chapter-item
 *   阅读  /comic/<id>/chapter/<n>                                → img[src] 直出 cdn.nodedoor.com（无防盗链）
 * 注意：站小（十几部作品）、列表不分页，p/page 参数均被忽略，故 maxPage 恒为 1。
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

class MH18 extends ComicSource {
    name = "18漫画"

    key = "mh18"

    version = "2.0.5"

    tags = ["A级", "18+", "韩漫", "中文"]

    minAppVersion = "1.6.3"

    url = "https://yujunluo.github.io/venera-sources/mh18.js"

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    settings = {
        domains: {
            title: "域名（不要带 https:// 和斜杠）",
            type: "input",
            default: "18mh.app",
        },
        show_vip_chapters: {
            title: "显示站点 VIP 锁章（匿名模式无法阅读）",
            type: "switch",
            default: false,
        },
    }

    get baseUrl() {
        let domain = this.loadSetting("domains") || "18mh.app";
        domain = String(domain).trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        return "https://" + domain;
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || this.baseUrl + "/",
        };
    }

    async get(path, referer) {
        const response = await Network.get(this.baseUrl + path, this.headers(referer));
        if (response.status !== 200) throw new Error(__wbHttpErr(response));
        if (typeof response.body !== "string" || !response.body.trim()) throw new Error("原站返回空响应，请重试");
        return response.body;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absolute(value) {
        const url = String(value === null || value === undefined ? "" : value).trim();
        if (/^https?:\/\//i.test(url)) return url;
        if (url.indexOf("//") === 0) return "https:" + url;
        if (url.indexOf("/") === 0) return this.baseUrl + url;
        return "";
    }

    /* 从 data-bg / data-src 或 style="background-image:url('...')" 里取图 */
    bgImage(node) {
        if (!node) return "";
        const dataBg = node.attributes?.["data-bg"] || node.attributes?.["data-src"];
        if (dataBg && !String(dataBg).startsWith("data:")) {
            return this.absolute(dataBg);
        }
        const style = String(node.attributes?.style || "");
        const m = style.match(/url\(['"]?([^'")]+)['"]?\)/i);
        return this.absolute(m ? m[1] : "");
    }

    comicId(value) {
        const s = String(value === null || value === undefined ? "" : value).trim();
        const m = s.match(/\/comic\/(\d+)/);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        throw new Error("无效漫画ID");
    }

    episodeId(value) {
        const s = String(value === null || value === undefined ? "" : value).trim();
        const m = s.match(/\/chapter\/(\d+)/);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        throw new Error("无效章节ID");
    }

    /* 列表卡片：a.card.work-card */
    card(node) {
        const href = String(node.attributes?.href || "");
        if (href.indexOf("/comic/") !== 0) return null;
        const id = this.comicId(href);
        const title = this.text(node.querySelector("h3"));
        const cover = this.bgImage(node.querySelector(".cover"));
        if (!id || !title || !cover) return null;
        const author = this.text(node.querySelector(".card-author"));
        const cat = this.text(node.querySelector(".card-cat"));
        const desc = this.text(node.querySelector(".card-blurb"));
        return new Comic({
            id: id,
            title: title,
            subtitle: author,
            cover: cover,
            tags: cat ? [cat] : [],
            description: desc,
        })
    }

    list(doc, selector) {
        const result = [], seen = new Set();
        for (const node of doc.querySelectorAll(selector)) {
            const comic = this.card(node);
            if (comic && !seen.has(comic.id)) {
                result.push(comic);
                seen.add(comic.id);
            }
        }
        return result;
    }

    explore = [{
        title: "18漫画",
        type: "multiPartPage",
        load: async () => {
            const parts = [
                { title: "最近更新", path: "/comics/list?sort=update" },
                { title: "推荐", path: "/comics/list?sort=recommend" },
                { title: "热门", path: "/comics/list?sort=hot" },
            ];
            const result = [];
            for (const part of parts) {
                try {
                    const body = await this.get(part.path);
                    const doc = new HtmlDocument(body);
                    let comics = [];
                    try {
                        comics = this.list(doc, "a.card.work-card");
                    } finally {
                        doc.dispose();
                    }
                    if (comics.length) result.push({ title: part.title, comics: comics });
                } catch (e) {
                    // 单个分区失败不影响其它分区
                }
            }
            if (!result.length) throw new Error("首页加载失败，站点可能已改版或需要人机验证");
            return result;
        },
    }]

    category = {
        title: "18漫画",
        enableRankingPage: false,
        parts: [{
            name: "分类",
            type: "fixed",
            itemType: "category",
            categories: ["全部", "剧情", "奇幻", "乱伦", "短篇", "调教"],
            categoryParams: ["", "24", "55", "56", "57", "58"],
        }],
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            const query = param ? "?category_id=" + param + "&sort=update" : "?sort=update";
            const body = await this.get("/comics/list" + query);
            const doc = new HtmlDocument(body);
            let comics = [];
            try {
                comics = this.list(doc, "a.card.work-card");
            } finally {
                doc.dispose();
            }
            if (!comics.length) throw new Error("没有取得漫画列表，网站可能已改版");
            return { comics: comics, maxPage: 1 };
        },
    }

    search = {
        load: async (keyword, options, page) => {
            const key = String(keyword || "").trim();
            if (!key) throw new Error("请输入搜索关键词");
            const body = await this.get("/search?q=" + encodeURIComponent(key));
            const doc = new HtmlDocument(body);
            let comics = [];
            try {
                comics = this.list(doc, "a.card.work-card");
            } finally {
                doc.dispose();
            }
            return { comics: comics, maxPage: 1 };
        },
        optionList: [],
    }

    metaVal(doc, label, iconClass) {
        for (const item of doc.querySelectorAll(".meta-item")) {
            const name = this.text(item.querySelector(".label"));
            if (name && name.indexOf(label) === 0) {
                return this.text(item.querySelector(".val"));
            }
            if (iconClass && item.querySelector("i." + iconClass)) {
                return this.text(item.querySelector(".val"));
            }
        }
        return "";
    }

    async loadInfo(value) {
        const id = this.comicId(value);
        const path = "/comic/" + id;
        const body = await this.get(path);
        const doc = new HtmlDocument(body);
        let title = "", cover = "", author = "", status = "", update = "", description = "";
        const tags = {};
        const chapters = new Map();
        try {
            title = this.text(doc.querySelector("h1.detail-title"));
            cover = this.bgImage(doc.querySelector(".detail-cover"));
            author = this.metaVal(doc, "作者", "fa-user");
            status = this.metaVal(doc, "状态", "fa-circle-play");
            update = this.metaVal(doc, "更新", "fa-clock");
            const cat = this.metaVal(doc, "分类", "fa-bookmark");
            const blurb = doc.querySelector(".detail-blurb p") || doc.querySelector(".detail-blurb");
            description = this.text(blurb);
            const tagList = [];
            for (const t of doc.querySelectorAll(".detail-tags a")) {
                const name = this.text(t);
                if (name && name !== "作品标签：") tagList.push(name);
            }
            if (author) tags["作者"] = [author];
            if (status) tags["状态"] = [status];
            if (cat) tags["分类"] = [cat];
            if (tagList.length) tags["标签"] = tagList;
            const showVip = !!this.loadSetting("show_vip_chapters");
            const allChapters = new Map();
            const freeChapters = new Map();
            for (const node of doc.querySelectorAll("a.chapter-item")) {
                const href = String(node.attributes?.href || "");
                let epId;
                try { epId = this.episodeId(href); } catch (e) { continue; }
                const isVip = (node.classNames || []).includes("is-vip") || /\bis-vip\b/.test(String(node.attributes?.class || ""));
                const seq = this.text(node.querySelector(".chapter-seq"));
                const name = this.text(node.querySelector(".chapter-name"));
                const baseLabel = (seq + (name && name !== seq ? " " + name : "")).trim() || ("第" + epId + "话");
                const label = isVip ? ("🔒 " + baseLabel) : baseLabel;
                if (!allChapters.has(epId)) allChapters.set(epId, label);
                if (!isVip && !freeChapters.has(epId)) freeChapters.set(epId, baseLabel);
            }
            const picked = (showVip || freeChapters.size === 0) ? allChapters : freeChapters;
            for (const [k, v] of picked.entries()) chapters.set(k, v);
        } finally {
            doc.dispose();
        }
        if (!title) throw new Error("漫画详情缺失，站点可能已改版或需要人机验证");
        if (!chapters.size) throw new Error("该作品暂无可用章节");
        return new ComicDetails({
            title: title,
            subtitle: author,
            cover: cover,
            description: description,
            tags: tags,
            chapters: chapters,
            isFavorite: false,
            subId: id,
            thumbnails: cover ? [cover] : [],
            recommend: [],
            updateTime: update,
            url: this.baseUrl + path,
        })
    }

    async loadEp(comicValue, episodeValue) {
        const id = this.comicId(comicValue);
        const epId = this.episodeId(episodeValue);
        const path = "/comic/" + id + "/chapter/" + epId;
        const body = await this.get(path, this.baseUrl + "/comic/" + id);
        const doc = new HtmlDocument(body);
        const images = [];
        try {
            for (const node of doc.querySelectorAll("img")) {
                const rawSrc =
                    node.attributes?.["data-src"] ||
                    node.attributes?.["data-original"] ||
                    node.attributes?.src ||
                    "";
                if (!rawSrc || String(rawSrc).startsWith("data:")) continue;
                const src = this.absolute(rawSrc);
                if (!src) continue;
                if (/\/static\//i.test(src) || /loading\.(svg|gif)$/i.test(src)) continue;
                if (images.indexOf(src) === -1) images.push(src);
            }
        } finally {
            doc.dispose();
        }
        if (!images.length) throw new Error("该章节没有可用图片");
        return { images: images };
    }

    comic = {
        loadInfo: async id => this.loadInfo(id),
        loadEp: async (comicId, episodeId) => this.loadEp(comicId, episodeId),
        onImageLoad: (url, comicId, episodeId) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/",
            },
        }),
        onThumbnailLoad: url => ({
            headers: { "User-Agent": this.UA, "Referer": this.baseUrl + "/" },
        }),
    };
}
