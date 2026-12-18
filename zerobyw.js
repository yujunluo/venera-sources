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

class Zerobyw extends ComicSource {
    name = "Zero搬运网";

    key = "zerobyw";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["B级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/zerobyw.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://www.zerobyw33.com";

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

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    cleanTitle(t) {
        let s = this.cleanText(t);
        const i = s.indexOf("【");
        if (i > 0) s = s.slice(0, i).trim();
        return s;
    }

    parseCards(html) {
        const comics = [];
        const seen = {};
        const src = String(html || "");
        const blocks = src.split(/<a\s[^>]*href="(\/pc\/details\/\?kuid=\d+)"[^>]*>/);
        // split with capture: blocks = [pre, href1, body1, href2, body2...]
        for (let i = 1; i + 1 < blocks.length; i += 2) {
            const href = blocks[i];
            let body = blocks[i + 1] || "";
            const end = body.indexOf("</a>");
            if (end >= 0) body = body.slice(0, end);
            if (seen[href]) continue;
            const h3 = body.match(/<h3[^>]*>([\s\S]*?)<\/h3>/);
            let title = h3 ? this.cleanTitle(h3[1]) : "";
            if (!title) {
                const alt = body.match(/<img[^>]+alt="([^"]+)"/);
                if (alt) title = this.cleanTitle(alt[1]);
            }
            if (!title) continue;
            const imgM = body.match(/<img[^>]+src="([^"]+)"/);
            if (!imgM) continue;
            const cover = this.absUrl(imgM[1]);
            if (!cover) continue;
            seen[href] = true;
            comics.push(new Comic({ id: href, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageFrom(html, page) {
        let max = page || 1;
        const re = /[?&]page=(\d+)/g;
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
                return await this.loadList(this.baseUrl + "/pc/pc/?page=" + p, p);
            }
        },
        {
            title: "连载中",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadList(this.baseUrl + "/pc/pc/?jindu=0&page=" + p, p);
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/pc/pc/?keyword=" + encodeURIComponent(kw) + "&page=" + p;
            return await this.loadList(url, p);
        }
    };

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            const title = h1 ? this.cleanTitle(h1[1]) : "";
            if (!title) throw new Error("Zero搬运网：未能解析到漫画标题");
            const imgM = html.match(/<img[^>]+src="([^"]*tupa[^"]*)"[^>]*>/);
            const cover = imgM ? this.absUrl(imgM[1]) : "";
            if (!cover) throw new Error("Zero搬运网：未能解析到封面图");

            const tags = {};
            const spans = [];
            const spRe = /<span[^>]*>([\s\S]{0,60}?)<\/span>/g;
            let m;
            while ((m = spRe.exec(html)) !== null) {
                const t = this.cleanText(m[1]);
                if (t && spans.indexOf(t) === -1) spans.push(t);
            }
            let status = "";
            for (const t of spans) {
                if (/^作者[:：]/.test(t)) tags["作者"] = [t.replace(/^作者[:：]\s*/, "").trim()];
                else if (t === "已完结" || t === "连载中" || t === "已下架") status = t;
            }
            const genreList = [];
            const labRe = /<div[^>]*class="[^"]*text-sm[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
            // fallback: tags not strictly required

            const descM = html.match(/<p[^>]*x-ref="summaryText"[^>]*>([\s\S]*?)<\/p>/);
            const desc = descM ? this.cleanText(descM[1].replace(/<br\s*\/?>/gi, "\n")) : "";

            const chapters = new Map();
            const chRe = /<a[^>]+href="([^"]*\/pc\/view\/index\.php\?zjid=\d+)"[^>]*>([\s\S]*?)<\/a>/g;
            while ((m = chRe.exec(html)) !== null) {
                const href = m[1];
                let name = this.cleanText(m[2]);
                if (!name || name === "阅读" || name === "开始阅读") continue;
                if (chapters.has(href)) continue;
                chapters.set(href, name);
            }
            if (chapters.size === 0) throw new Error("Zero搬运网：未能解析到章节列表");

            const parts = [];
            if (status) parts.push("状态: " + status);
            if (desc) parts.push(desc);
            return new ComicDetails({
                title: title,
                cover: cover,
                description: parts.join("\n"),
                tags: tags,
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
            const images = [];
            const seen = {};
            const re = /<img[^>]+class="[^"]*manga-image[^"]*"[^>]*>/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const tag = m[0];
                const sM = tag.match(/src="([^"]+)"/);
                if (!sM) continue;
                const u = this.absUrl(sM[1]);
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Zero搬运网：未能解析到章节图片");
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
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
                }
            };
        },

        link: {
            domains: ["zerobyw33.com", "www.zerobyw33.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/zerobyw33\.com(\/pc\/details\/\?kuid=\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
