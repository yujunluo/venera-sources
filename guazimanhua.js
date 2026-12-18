/**
 * 瓜子漫画 (www.guazimanhua.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（人气热门 / 最近更新 / 今日热榜）、多维题材地区受众进度筛选、关键词搜索、详情与超清 WebP 原图直连。
 * 注意：必须使用桌面端 Windows Chrome UA，否则最新章节会被原站替换为引导下载 APP 页。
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

class Guazimanhua extends ComicSource {
    name = "瓜子漫画";

    key = "guazimanhua";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "国漫", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/guazimanhua.js";

    HOST = "https://www.guazimanhua.com";

    // 必须使用桌面端 UA，避免移动端 UA 在最新章节触发下载 APP 拦截页
    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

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
        return this.HOST + "/" + s;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        const m = s.match(/[?&]id=(\d+)/i) || s.match(/^(\d+)$/);
        if (m) return m[1];
        const m2 = s.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的瓜子漫画 ID: " + s);
    }

    async getHtml(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("瓜子漫画返回空页面，请稍后重试");
        }
        return res.body;
    }

    parseListDoc(doc, page) {
        const p = page || 1;
        const comics = [];
        const seen = new Set();
        const cards = doc.querySelectorAll("article.card");
        for (const card of cards) {
            const titleEl = card.querySelector("h3 a");
            const wrapEl = card.querySelector("a.cover-wrap") || titleEl;
            const href = String(wrapEl?.attributes?.href || titleEl?.attributes?.href || "").trim();
            if (!href) continue;
            let id;
            try {
                id = this.cleanId(href);
            } catch (_) {
                continue;
            }
            if (seen.has(id)) continue;
            const title = this.text(titleEl);
            if (!title) continue;
            const imgEl = card.querySelector("img.cover") || card.querySelector("img");
            const cover = this.fixUrl(
                imgEl?.attributes?.["data-src"] ||
                imgEl?.attributes?.["data-original"] ||
                imgEl?.attributes?.src ||
                ""
            );
            if (!cover) continue;

            const metaText = this.text(card.querySelector("div.meta"));
            const metaParts = metaText ? metaText.split(/\s*·\s*/).map(s => s.trim()).filter(Boolean) : [];
            const author = metaParts[0] || "";
            const tags = metaParts.slice(1);
            const statusSpan = this.text(card.querySelector("span.genre"));
            if (statusSpan && !tags.includes(statusSpan)) tags.push(statusSpan);
            const scoreText = this.text(card.querySelector("span.score"));

            seen.add(id);
            comics.push(new Comic({
                id,
                title,
                subTitle: author,
                cover,
                tags,
                description: scoreText ? `评分 ${scoreText}${metaText ? " · " + metaText : ""}` : metaText,
            }));
        }
        let hasNext = false;
        for (const a of doc.querySelectorAll("nav.pager a")) {
            if (this.text(a) === ">") {
                hasNext = true;
                break;
            }
        }
        return {
            comics,
            maxPage: hasNext ? p + 1 : p,
        };
    }

    async fetchCategoryList(params, page) {
        const p = page || 1;
        const q = [];
        if (params.keyword) q.push("keyword=" + encodeURIComponent(params.keyword));
        if (params.cid && params.cid !== "0") q.push("cid=" + encodeURIComponent(params.cid));
        if (params.city && params.city !== "0") q.push("city=" + encodeURIComponent(params.city));
        if (params.audience && params.audience !== "0") q.push("audience=" + encodeURIComponent(params.audience));
        if (params.is_end && params.is_end !== "0") q.push("is_end=" + encodeURIComponent(params.is_end));
        q.push("sort=" + encodeURIComponent(params.sort || "hits"));
        q.push("page=" + p);

        const html = await this.getHtml(`/category.php?${q.join("&")}`);
        const doc = new HtmlDocument(html);
        try {
            return this.parseListDoc(doc, p);
        } finally {
            doc.dispose();
        }
    }

    explore = [
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => this.fetchCategoryList({ sort: "hits" }, page),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => this.fetchCategoryList({ sort: "update" }, page),
        },
        {
            title: "今日热榜",
            type: "multiPageComicList",
            load: async (page) => this.fetchCategoryList({ sort: "daily" }, page),
        },
    ];

    category = {
        title: "瓜子漫画",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "耽美", "恋爱", "校园", "霸总", "都市", "穿越", "古风", "玄幻", "奇幻",
                    "科幻", "灵异", "动作", "悬疑", "冒险", "搞笑", "热血", "恐怖", "系统", "逆袭",
                    "脑洞", "复仇", "真人", "其它",
                ],
                categoryParams: [
                    "0", "41", "9", "29", "5", "42", "8", "23", "25", "31",
                    "22", "21", "54", "11", "30", "15", "13", "14", "148", "97",
                    "55", "61", "17", "27",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const cid = param != null && String(param) !== "" ? String(param) : "0";
            const sort = (options && options[0]) || "hits";
            const city = (options && options[1]) || "0";
            const audience = (options && options[2]) || "0";
            const is_end = (options && options[3]) || "0";
            return this.fetchCategoryList({ cid, sort, city, audience, is_end }, page);
        },
        optionList: [
            {
                options: [
                    "hits-人气排序",
                    "update-更新排序",
                    "daily-今日热门",
                    "score-高分排行",
                ],
            },
            {
                options: [
                    "0-全部地区",
                    "42-大陆",
                    "338-国漫",
                    "78-日韩",
                    "77-港台",
                    "43-欧美",
                ],
            },
            {
                options: [
                    "0-全部受众",
                    "1-男频",
                    "2-女频",
                ],
            },
            {
                options: [
                    "0-全部进度",
                    "2-连载中",
                    "1-已完结",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const sort = (options && options[0]) || "hits";
            return this.fetchCategoryList({ keyword: kw, sort }, page);
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "hits-人气排序",
                    "update-更新排序",
                    "daily-今日热门",
                    "score-高分排行",
                ],
            },
        ],
    };

    comic = {
        loadInfo: async (id) => {
            const cid = this.cleanId(id);
            const detailPath = `/comic.php?id=${cid}`;
            const html = await this.getHtml(detailPath, this.HOST + "/");
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("div.mobile-comic-title")) ||
                    this.text(doc.querySelector("h1"));
                if (!title) throw new Error("未找到漫画标题，该作品可能已被下架");

                const coverEl = doc.querySelector("img.mobile-comic-cover") || doc.querySelector("img.cover");
                const cover = this.fixUrl(
                    coverEl?.attributes?.["data-src"] ||
                    coverEl?.attributes?.src ||
                    ""
                );
                if (!cover) throw new Error("未找到漫画封面");

                const description = this.text(doc.querySelector("p.mobile-comic-desc"));
                const tagsRaw = this.text(doc.querySelector("p.mobile-comic-tags"));
                const genres = tagsRaw
                    ? tagsRaw.split("/").map(s => s.trim()).filter(Boolean)
                    : [];

                let author = "";
                for (const strip of doc.querySelectorAll("div.cinema-strip > div")) {
                    if (this.text(strip.querySelector("span")) === "作者") {
                        author = this.text(strip.querySelector("b"));
                        break;
                    }
                }

                const metaText = this.text(doc.querySelector("p.mobile-comic-meta"));
                const status = metaText.includes("完结") ? "已完结" : (metaText.includes("连载") ? "连载中" : "");

                const tags = {};
                if (author) tags["作者"] = [author];
                if (genres.length) tags["题材"] = genres;
                if (status) tags["状态"] = [status];

                const chLinks = doc.querySelectorAll("section.mobile-comic-all-chapters div.mobile-chapter-grid a");
                const rawChs = [];
                const seenEp = new Set();
                for (const a of chLinks) {
                    const href = String(a.attributes?.href || "").trim();
                    if (!href) continue;
                    let epId;
                    try {
                        epId = this.cleanId(href);
                    } catch (_) {
                        continue;
                    }
                    const chTitle = this.text(a);
                    if (!chTitle || seenEp.has(epId)) continue;
                    seenEp.add(epId);
                    rawChs.push({ id: epId, title: chTitle });
                }

                if (rawChs.length === 0) {
                    throw new Error("该作品暂无可用章节");
                }

                // 站点默认最新话在前，反转为最早 → 最新正序阅读顺序
                const chapters = new Map();
                for (let i = rawChs.length - 1; i >= 0; i--) {
                    chapters.set(rawChs[i].id, rawChs[i].title);
                }

                return new ComicDetails({
                    title,
                    subTitle: author,
                    cover,
                    description,
                    tags,
                    chapters,
                    url: `${this.HOST}${detailPath}`,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const cid = this.cleanId(comicId);
            const eid = this.cleanId(epId);
            const referer = `${this.HOST}/comic.php?id=${cid}`;
            const html = await this.getHtml(`/chapter.php?id=${eid}`, referer);
            const doc = new HtmlDocument(html);
            try {
                const imgs = doc.querySelectorAll("section[data-reader-images] img");
                const images = [];
                for (const img of imgs) {
                    const src = img.attributes?.["data-src"] ||
                        img.attributes?.["data-original"] ||
                        img.attributes?.src ||
                        "";
                    const full = this.fixUrl(src);
                    if (/^https?:\/\//i.test(full)) {
                        images.push(full);
                    }
                }
                if (images.length === 0) {
                    throw new Error("未提取到章节图片（该章节可能尚未发布或已被屏蔽）");
                }
                return { images };
            } finally {
                doc.dispose();
            }
        },

        onImageLoad: (url, comicId, epId) => {
            let referer = this.HOST + "/";
            try {
                if (epId) referer = `${this.HOST}/chapter.php?id=${this.cleanId(epId)}`;
            } catch (_) {}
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
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
