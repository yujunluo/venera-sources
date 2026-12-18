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

class Hanman18 extends ComicSource {
    name = "Hanman18";

    key = "hanman18";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/hanman18.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://hanman18.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,zh-TW;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#039;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
            .replace(/&hellip;/g, "…").replace(/&hearts;/g, "♥").replace(/&ndash;/g, "-");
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

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const comics = [];
        const seen = {};
        const src = String(html || "");
        const parts = src.split(/<div class="story_item">/).slice(1);
        for (const part of parts) {
            const hrefM = part.match(/href="(https?:\/\/[^"\/]+\/manhwa\/[^"#]+)"/) || part.match(/href="(\/manhwa\/[^"#]+)"/);
            if (!hrefM) continue;
            let raw = hrefM[1];
            let id = raw;
            const pm = raw.match(/\/manhwa\/([^\/"?#]+)/);
            if (!pm) continue;
            const slug = pm[1];
            if (seen[slug]) continue;
            id = "/manhwa/" + slug;
            let title = "";
            const tM = part.match(/<div class="story_name">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/) || part.match(/<a[^>]+title="([^"]+)"/);
            if (tM) title = this.cleanText(tM[1]);
            if (!title) continue;
            const imgM = part.match(/<img[^>]+src="([^"]+)"/);
            if (!imgM) continue;
            const cover = this.absUrl(imgM[1]);
            if (!cover) continue;
            seen[slug] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageFrom(html, page) {
        let max = page || 1;
        const re = /\/list-manga\/(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    async loadList(url, page) {
        const html = await this.getHtml(url);
        return { comics: this.parseCards(html), maxPage: this.maxPageFrom(html, page) };
    }

    explore = [
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadList(this.baseUrl + "/list-manga/" + p, p);
            }
        },
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadList(this.baseUrl + "/list-manga/" + p + "?order_by=views", p);
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/list-manga/" + p + "?search=" + encodeURIComponent(kw);
            return await this.loadList(url, p);
        }
    };

    parseDetail(html) {
        const h1 = html.match(/<div class="detail_name">[\s\S]{0,120}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const title = h1 ? this.cleanText(h1[1]) : "";
        let cover = "";
        const covM = html.match(/<div class="detail_avatar">[\s\S]{0,200}?<img[^>]+src="([^"]+)"/);
        if (covM) cover = this.absUrl(covM[1]);

        const infoStart = html.indexOf('class="detail_listInfo"');
        const infoSeg = infoStart >= 0 ? html.slice(infoStart, infoStart + 12000) : html;
        const tags = {};
        const genres = [];
        const gRe = /href="[^"]*\/manga-list\/[^"]+"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = gRe.exec(infoSeg)) !== null) {
            const t = this.cleanText(m[1]);
            if (t && genres.indexOf(t) === -1) genres.push(t);
        }
        if (genres.length > 0) tags["类型"] = genres;

        const itemRe = /<div class="item">[\s\S]*?<div class="info_label">([\s\S]*?)<\/div>\s*<div class="info_value">([\s\S]*?)<\/div>/g;
        let status = "";
        while ((m = itemRe.exec(infoSeg)) !== null) {
            const label = this.cleanText(m[1]).toLowerCase();
            const val = this.cleanText(m[2]);
            if (!val || val === "Updating") continue;
            if (label.indexOf("author") !== -1) tags["作者"] = [val];
            else if (label.indexOf("status") !== -1) status = val;
        }
        let desc = "";
        const dM = html.match(/<div class="detail_reviewContent">([\s\S]*?)<\/div>/);
        if (dM) desc = this.cleanText(dM[1]);
        return { title: title, cover: cover, tags: tags, desc: desc, status: status };
    }

    parseChapters(html) {
        const chapters = [];
        const seen = {};
        const re = /<a[^>]+href="(\/manhwa\/[^"\/]+\/\d+)"[^>]*class="chapter_num"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const href = m[1];
            const name = this.cleanText(m[2]);
            if (!name || seen[href]) continue;
            seen[href] = true;
            chapters.push([href, name]);
        }
        return chapters;
    }

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            const pm = path.match(/\/manhwa\/([^\/?#]+)/);
            if (!pm) throw new Error("Hanman18：无效的漫画地址");
            path = "/manhwa/" + pm[1];
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const d = this.parseDetail(html);
            if (!d.title) throw new Error("Hanman18：未能解析到漫画标题");
            if (!d.cover) throw new Error("Hanman18：未能解析到封面图");
            const raw = this.parseChapters(html);
            if (raw.length === 0) throw new Error("Hanman18：未能解析到章节列表");
            const chapters = new Map();
            for (const pair of raw) chapters.set(pair[0], pair[1]);
            const parts = [];
            if (d.status) parts.push("状态: " + d.status);
            if (d.desc) parts.push(d.desc);
            return new ComicDetails({
                title: d.title,
                cover: d.cover,
                description: parts.join("\n"),
                tags: d.tags,
                chapters: chapters,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || "");
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const i = html.indexOf("slides_p_path");
            if (i < 0) throw new Error("Hanman18：未找到章节图片数据");
            const seg = html.slice(i);
            const start = seg.indexOf("[");
            const end = seg.indexOf("]", start);
            if (start < 0 || end < 0) throw new Error("Hanman18：章节图片数据格式异常");
            const inner = seg.slice(start + 1, end);
            const items = inner.match(/"([^"]+)"/g) || [];
            const images = [];
            const seen = {};
            for (let raw of items) {
                let b64 = raw.replace(/^"|"$/g, "").replace(/\s+/g, "");
                if (!b64) continue;
                let u = "";
                try {
                    u = Convert.decodeUtf8(Convert.decodeBase64(b64));
                } catch (e) {
                    continue;
                }
                u = this.absUrl(String(u || "").trim());
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Hanman18：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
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
                    "User-Agent": this.UA
                }
            };
        },

        link: {
            domains: ["hanman18.com", "www.hanman18.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/hanman18\.com(\/manhwa\/[^\/?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
