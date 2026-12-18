/**
 * 卡拉漫画 (www.kalamhw.com) Venera 漫画源
 * 版本: 1.0.0
 * 来源：从皮皮喵书源迁移并按现役站点结构重写（2026-12 实测四环全通）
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

class KalaManhua extends ComicSource {
    name = "卡拉漫画"

    key = "kalamanhua"

    version = "1.0.7"

    tags = ["A级", "综合", "中文", "直连"]

    minAppVersion = "1.6.3"

    url = "https://yujunluo.github.io/venera-sources/kalamanhua.js"

    UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

    settings = {
        domains: {
            title: "域名（不要带 https:// 和斜杠）",
            type: "input",
            default: "www.kalamhw.com",
        },
        imgHost: {
            title: "阅读器图床域名（默认 image.kalaimg.top）",
            type: "input",
            default: "image.kalaimg.top",
        },
    }

    get baseUrl() {
        let domain = this.loadSetting("domains") || "www.kalamhw.com";
        domain = String(domain).trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        return "https://" + domain;
    }

    get imgBaseUrl() {
        let host = this.loadSetting("imgHost") || "image.kalaimg.top";
        host = String(host).trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        return "https://" + host;
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || this.baseUrl + "/",
        };
    }

    unwrapSandbox(html) {
        if (typeof html !== "string") return "";
        const m = html.match(/var\s+rawHtml\s*=\s*("(?:\\.|[^"\\])*")\s*;/);
        if (m) {
            try {
                const decoded = JSON.parse(m[1]);
                if (typeof decoded === "string" && decoded.trim()) {
                    return decoded;
                }
            } catch (_) {}
        }
        return html;
    }

    async get(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : this.baseUrl + path;
        const response = await Network.get(full, this.headers(referer));
        if (response.status !== 200) throw new Error(__wbHttpErr(response));
        if (typeof response.body !== "string" || !response.body.trim()) throw new Error("原站返回空响应，请重试");
        return this.unwrapSandbox(response.body);
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absolute(value, base) {
        const url = String(value === null || value === undefined ? "" : value).trim();
        if (!url) return "";
        if (/^https?:\/\//i.test(url)) return url;
        if (url.indexOf("//") === 0) return "https:" + url;
        if (url.indexOf("/") === 0) return (base || this.baseUrl) + url;
        return "";
    }

    comicId(value) {
        const s = String(value === null || value === undefined ? "" : value).trim();
        const m = s.match(/\/comic\/(\d+)/);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        throw new Error("无效漫画ID");
    }

    parseCards(doc) {
        const list = [];
        const seen = new Set();
        const boxes = doc.querySelectorAll(".stui-vodlist__box");
        for (const box of boxes) {
            const thumb = box.querySelector("a.stui-vodlist__thumb");
            const titleLink = box.querySelector("h4.title a") || thumb;
            const href = (thumb?.attributes?.href || titleLink?.attributes?.href || "").trim();
            const m = href.match(/\/comic\/(\d+)/);
            if (!m) continue;
            const id = m[1];
            if (seen.has(id)) continue;
            seen.add(id);

            const title = (titleLink?.attributes?.title || this.text(titleLink) || thumb?.attributes?.title || "").trim();
            if (!title) continue;
            const rawCover = (thumb?.attributes?.["data-original"] || thumb?.attributes?.src || "").trim();
            const cover = this.absolute(rawCover);
            const author = this.text(box.querySelector(".stui-vodlist__detail p"));
            const badge = this.text(box.querySelector(".pic-text"));
            const region = this.text(box.querySelector(".pic-text1"));
            const tags = [];
            if (region) tags.push(region);
            if (badge) tags.push(badge);

            list.push(new Comic({
                id,
                title,
                subTitle: author || badge,
                cover,
                tags,
                description: badge,
            }));
        }
        return list;
    }

    async loadListPage(code, page) {
        const path = page > 1
            ? `/list/${code}/page/${page}.html`
            : `/list/${code}.html`;
        const html = await this.get(path);
        const doc = new HtmlDocument(html);
        try {
            const comics = this.parseCards(doc);
            return { comics, maxPage: comics.length >= 12 ? page + 1 : page };
        } finally {
            doc.dispose();
        }
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => this.loadListPage("All", page),
        },
        {
            title: "韩漫",
            type: "multiPageComicList",
            load: async (page) => this.loadListPage("Kc", page),
        },
        {
            title: "日漫",
            type: "multiPageComicList",
            load: async (page) => this.loadListPage("Jc", page),
        },
        {
            title: "国漫",
            type: "multiPageComicList",
            load: async (page) => this.loadListPage("Cc", page),
        },
    ]

    category = {
        title: "卡拉漫画",
        parts: [
            {
                name: "地区",
                type: "fixed",
                categories: ["全部", "日漫", "韩漫", "国漫", "欧美"],
                itemType: "category",
                categoryParams: ["list:All", "list:Jc", "list:Kc", "list:Cc", "list:Ec"],
            },
            {
                name: "题材",
                type: "fixed",
                categories: ["热血", "冒险", "恋爱", "魔法", "搞笑", "校园", "都市", "悬疑", "科幻"],
                itemType: "category",
                categoryParams: ["tag:热血", "tag:冒险", "tag:恋爱", "tag:魔法", "tag:搞笑", "tag:校园", "tag:都市", "tag:悬疑", "tag:科幻"],
            },
        ],
        enableRankingPage: false,
    }

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = String(param || "");
            if (p.startsWith("list:")) {
                return this.loadListPage(p.slice(5), page);
            }
            const tag = p.startsWith("tag:") ? p.slice(4) : (p || category);
            const enc = encodeURIComponent(tag);
            const path = page > 1
                ? `/type/All--${enc}---${page}.html`
                : `/type/All--${enc}---.html`;
            const html = await this.get(path);
            const doc = new HtmlDocument(html);
            try {
                const comics = this.parseCards(doc);
                return { comics, maxPage: comics.length >= 12 ? page + 1 : page };
            } finally {
                doc.dispose();
            }
        },
        optionList: [],
    }

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const enc = encodeURIComponent(kw);
            const path = page > 1
                ? `/search/page/${page}/wd/${enc}.html`
                : `/search/wd/${enc}.html`;
            const html = await this.get(path);
            const doc = new HtmlDocument(html);
            try {
                const comics = this.parseCards(doc);
                return { comics, maxPage: comics.length >= 12 ? page + 1 : page };
            } finally {
                doc.dispose();
            }
        },
        optionList: [],
    }

    comic = {
        loadInfo: async (id) => {
            const cid = this.comicId(id);
            const detailUrl = `/comic/${cid}.html`;
            const html = await this.get(detailUrl);
            const doc = new HtmlDocument(html);
            try {
                const title = this.text(doc.querySelector("h1.title")) ||
                    this.text(doc.querySelector(".stui-content__detail h1")) ||
                    this.text(doc.querySelector("title")).split("-")[0].trim();
                const thumb = doc.querySelector(".stui-content__thumb a.stui-vodlist__thumb") ||
                    doc.querySelector(".stui-content__thumb img");
                const rawCover = (thumb?.attributes?.["data-original"] || thumb?.attributes?.src || "").trim();
                const cover = this.absolute(rawCover);

                const description = this.text(doc.querySelector(".detail-content")) ||
                    this.text(doc.querySelector(".detail-sketch")) ||
                    this.text(doc.querySelector("p.desc"));

                const tags = {};
                let updateTime = "";
                const dataNodes = doc.querySelectorAll(".stui-content__detail p.data");
                for (const p of dataNodes) {
                    const line = this.text(p);
                    if (line.startsWith("作者") || line.startsWith("导演")) {
                        const val = line.replace(/^[^：:]+[：:]/, "").trim();
                        if (val) tags["作者"] = val.split(/[,，、/\s]+/).filter(Boolean);
                    } else if (line.startsWith("类型") || line.startsWith("分类")) {
                        const items = p.querySelectorAll("a").map(a => this.text(a)).filter(Boolean);
                        if (items.length) tags["题材"] = items;
                    } else if (line.startsWith("地区")) {
                        const val = line.replace(/^[^：:]+[：:]/, "").trim();
                        if (val) tags["地区"] = [val];
                    } else if (line.startsWith("状态")) {
                        const val = line.replace(/^[^：:]+[：:]/, "").trim();
                        if (val) tags["状态"] = [val];
                    } else if (line.startsWith("更新")) {
                        updateTime = line.replace(/^[^：:]+[：:]/, "").trim();
                    }
                }

                // 章节列表：优先取第一个非空 playlist（避免多线路重复）
                const chapters = new Map();
                const playlists = doc.querySelectorAll(".stui-content__playlist");
                let targetLinks = [];
                for (const pl of playlists) {
                    const links = pl.querySelectorAll("a");
                    if (links.length > targetLinks.length) {
                        targetLinks = links;
                    }
                }
                if (targetLinks.length === 0) {
                    targetLinks = doc.querySelectorAll("a[href*='/chapter/']");
                }
                for (const a of targetLinks) {
                    const href = (a.attributes?.href || "").trim();
                    const m = href.match(/\/chapter\/([^"'.]+)\.html/);
                    if (!m) continue;
                    const epId = m[1];
                    const name = this.text(a);
                    if (!name || name === "立即播放") continue;
                    if (!chapters.has(epId)) {
                        chapters.set(epId, name);
                    }
                }

                return new ComicDetails({
                    title,
                    cover,
                    description,
                    tags,
                    chapters,
                    updateTime,
                    url: this.baseUrl + detailUrl,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const chapterUrl = `${this.baseUrl}/chapter/${epId}.html`;
            const html = await this.get(chapterUrl, `${this.baseUrl}/comic/${this.comicId(comicId)}.html`);
            const m = html.match(/var\s+player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;/);
            if (!m) {
                throw new Error("未找到章节数据（player_aaaa）");
            }
            let playerData;
            try {
                playerData = JSON.parse(m[1]);
            } catch (e) {
                throw new Error("解析章节数据失败");
            }
            const playUrl = String(playerData.url || "").trim();
            if (!playUrl) {
                throw new Error("章节图片地址为空");
            }

            const readerUrl = `${this.imgBaseUrl}/play/min/${playUrl}`;
            const r1 = await Network.get(readerUrl, {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/",
            });
            if (r1.status !== 200 || !r1.body) {
                throw new Error(__wbHttpErr(r1, "读取图床页面失败"));
            }
            let readerHtml = r1.body;

            // 图床首次请求会返回一个 900B 的 omo_token / cf_verify 跳转脚本，自动完成二次请求
            const tokenMatch = readerHtml.match(/var\s+token\s*=\s*['"]([^'"]+)['"]/);
            if (tokenMatch) {
                const token = tokenMatch[1];
                const paramName = (readerHtml.match(/searchParams\.set\(['"]([^'"]+)['"]/) || [])[1] || "cf_verify";
                const sep = readerUrl.includes("?") ? "&" : "?";
                const r2 = await Network.get(`${readerUrl}${sep}${paramName}=${encodeURIComponent(token)}`, {
                    "User-Agent": this.UA,
                    "Referer": readerUrl,
                    "Cookie": `omo_token=${token}`,
                });
                if (r2.status !== 200 || !r2.body) {
                    throw new Error(__wbHttpErr(r2, "图床验证后读取失败"));
                }
                readerHtml = r2.body;
            }

            const images = [];
            const seen = new Set();
            const re = /data-src=["']([^"']+)["']/gi;
            let match;
            while ((match = re.exec(readerHtml)) !== null) {
                const abs = this.absolute(match[1], this.imgBaseUrl);
                if (abs && !seen.has(abs)) {
                    seen.add(abs);
                    images.push(abs);
                }
            }
            if (images.length === 0) {
                throw new Error("未解析到章节图片");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.imgBaseUrl + "/",
                },
            };
        },

        onThumbnailLoad: (url) => {
            return {
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/",
                },
            };
        },
    }
}
