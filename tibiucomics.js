/**
 * 俊美图 (meijuntu.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: HTML 列表/搜索/分类解析 + 相册逐页直取原图（图床无防盗链）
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

class TibiuComics extends ComicSource {
    name = "Tibiu Comics";

    key = "tibiucomics";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/tibiucomics.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://comic.tibiu.net";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,zh-TW;q=0.8",
            "X-Requested-With": "XMLHttpRequest",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#039;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    }

    cleanText(s) {
        return this.unescapeHtml(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    }

    absUrl(u) {
        const s = String(u || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return this.baseUrl + "/" + s;
    }

    async getJson(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        try {
            return JSON.parse(res.body || "{}");
        } catch (e) {
            throw new Error("Tibiu：接口返回不是有效 JSON");
        }
    }

    toComic(item) {
        return new Comic({
            id: "/comic/" + String(item.id),
            title: this.unescapeHtml(String(item.name || "")).trim(),
            cover: this.absUrl(item.pic || item.picx || "")
        });
    }

    async loadList(params, referer) {
        const url = this.baseUrl + "/index.php/api/data/category_api?" + params;
        const j = await this.getJson(url, referer);
        const list = Array.isArray(j.data) ? j.data : [];
        const page = Number(j.page) || 1;
        const totalPages = Number(j.total_pages) || page;
        const comics = list.map((x) => this.toComic(x)).filter((c) => c.title && c.cover);
        return { comics: comics, maxPage: page < totalPages ? page + 1 : page };
    }

    explore = [
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadList("order=hits&page=" + p);
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadList("order=addtime&page=" + p);
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const url = this.baseUrl + "/index.php/api/data/search?key=" + encodeURIComponent(kw);
            const j = await this.getJson(url);
            const list = Array.isArray(j.data) ? j.data : [];
            const comics = list.map((x) => this.toComic(x)).filter((c) => c.title && c.cover);
            return { comics: comics, maxPage: 1 };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let cid = String(id || "").trim();
            const m = cid.match(/\/(?:comic|chapter)\/(\d+)/);
            if (m) cid = m[1];
            if (!/^\d+$/.test(cid)) throw new Error("Tibiu：无效的漫画 ID");
            const infoUrl = this.baseUrl + "/index.php/api/data/comicinfo?cid=" + cid;
            const j = await this.getJson(infoUrl);
            const d = j && j.data;
            if (!d) throw new Error("Tibiu：未能获取漫画详情");
            const title = this.unescapeHtml(String(d.name || "")).trim();
            const cover = this.absUrl(d.pic || d.picx || "");
            if (!cover) throw new Error("Tibiu：未能解析到封面图");

            const chUrl = this.baseUrl + "/api/comic/chapter?mid=" + cid;
            const cj = await this.getJson(chUrl, infoUrl);
            const raw = Array.isArray(cj.data) ? cj.data : [];
            if (raw.length === 0) throw new Error("Tibiu：未能解析到章节列表");
            const chapters = new Map();
            for (const c of raw) {
                chapters.set(String(c.link || ("/chapter/" + cid + "/" + c.id)), String(c.name || "").trim());
            }

            const tags = {};
            const author = this.cleanText(d.author || "");
            if (author) tags["作者"] = [author];
            const st = this.cleanText(d.serialize || "");
            if (st) tags["状态"] = [st];
            let desc = this.unsafeDesc(d.content);
            const parts = [];
            if (st) parts.push("状态: " + st);
            if (desc) parts.push(desc);

            return new ComicDetails({
                title: title,
                cover: cover,
                description: parts.join("\n"),
                tags: tags,
                chapters: chapters,
                url: this.baseUrl + "/comic/" + cid
            });
        },

        loadEp: async (comicId, epId) => {
            let link = String(epId || "");
            const m = link.match(/\/(?:chapter)\/(\d+)\/(\d+)/);
            let cid = "";
            if (m) cid = m[2];
            else if (/^\d+$/.test(link)) cid = link;
            if (!cid) throw new Error("Tibiu：无效的章节地址");
            const url = this.baseUrl + "/index.php/api/data/pic?cid=" + cid;
            const j = await this.getJson(url);
            if (Number(j.code) !== 1) throw new Error("Tibiu：该章节图片不可用（可能需要会员或已下架）");
            const raw = Array.isArray(j.data) ? j.data : [];
            const images = [];
            const seen = {};
            for (const item of raw) {
                const u = this.absUrl(item && item.img ? item.img : "");
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Tibiu：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA
                }
            };
        },

        link: {
            domains: ["comic.tibiu.net", "tibiu.net", "www.tibiu.net"],
            linkToId: (url) => {
                const s = String(url || "");
                let m = s.match(/tibiu\.net\/comic\/(\d+)/i);
                if (m) return "/comic/" + m[1];
                m = s.match(/tibiu\.net\/chapter\/(\d+)\/(\d+)/i);
                if (m) return "/comic/" + m[1];
                return null;
            }
        }
    };

    unsafeDesc(v) {
        const s = String(v || "");
        return this.cleanText(s.replace(/"br\s*\/"/gi, "\n").replace(/<br\s*\/?>/gi, "\n"));
    }
}
