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

class MangaWorld extends ComicSource {
    name = "MangaWorld";

    key = "mangaworld";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "日漫", "意大利语", "直连"];

    url = "https://yujunluo.github.io/venera-sources/mangaworld.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    IMG_UA = "Mozilla/5.0 (Linux; U; Android 4.1.1; en-gb; Build/KLP) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.0 Safari/534.30";

    baseUrl = "https://www.mangaworld.me";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "it-IT,it;q=0.9,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescape(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, s) => String.fromCharCode(parseInt(s, 16)))
            .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    }

    clean(s) {
        return this.unescape(String(s || "").replace(/<svg[\s\S]*?<\/svg>/gi, "").replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ").trim();
    }

    absUrl(u) {
        let s = String(u || "").trim();
        if (!s) return "";
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return s;
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        let m;
        const re = /<article class="card[^"]*"[\s\S]*?<\/article>/g;
        while ((m = re.exec(src)) !== null) {
            const block = m[0];
            const hm = block.match(/<a[^>]+class="[^"]*card-cover[^"]*"[^>]+href="([^"]+)"[^>]*>|<a[^>]+href="([^"]+)"[^>]+class="[^"]*card-cover[^"]*"/);
            if (!hm) continue;
            const href = this.absUrl(hm[1] || hm[2]);
            if (seen[href]) continue;
            let title = "";
            const tm = block.match(/<a[^>]+class="[^"]*card-title[^"]*"[^>]*>([\s\S]*?)<\/a>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const tt = block.match(/<a[^>]+title="([^"]+)"/);
                if (tt) title = this.clean(tt[1]);
            }
            if (!title) {
                const im = block.match(/<img[^>]+alt="([^"]+)"/);
                if (im) title = this.clean(im[1]);
            }
            if (!title) continue;
            const cm = block.match(/<img[^>]+src="([^"]+)"/);
            if (!cm) continue;
            seen[href] = true;
            comics.push(new Comic({ id: href, title: title, cover: this.absUrl(cm[1]) }));
        }
        if (comics.length === 0) {
            const re2 = /<a[^>]+href="(https:\/\/www\.mangaworld\.me\/manga\/\d+\/[^"?#]+)"[^>]+title="([^"]*)"/g;
            while ((m = re2.exec(src)) !== null) {
                const href = m[1];
                if (seen[href]) continue;
                seen[href] = true;
                comics.push(new Comic({ id: href, title: this.clean(m[2]), cover: "" }));
            }
        }
        return comics;
    }

    explore = [
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/archive?sort=most_read&page=" + p);
                const hasNext = /rel="next"/.test(html);
                return { comics: this.parseCards(html), maxPage: hasNext ? p + 1 : p };
            }
        },
        {
            title: "最新收录",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/archive?sort=newest&page=" + p);
                const hasNext = /rel="next"/.test(html);
                return { comics: this.parseCards(html), maxPage: hasNext ? p + 1 : p };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/archive?keyword=" + encodeURIComponent(kw) + "&page=" + p;
            const html = await this.getHtml(url);
            const hasNext = /rel="next"/.test(html);
            return { comics: this.parseCards(html), maxPage: hasNext ? p + 1 : p };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let url = String(id || "").trim();
            if (!/^https?:\/\//i.test(url)) url = this.absUrl(url.indexOf("/") === 0 ? url : "/" + url);
            const html = await this.getHtml(url);

            let title = "";
            const tm = html.match(/<h1[^>]*class="[^"]*manga-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const t2 = html.match(/<title>([^<]*)/);
                if (t2) title = this.clean(t2[1]).split(/\s[-|]\s/)[0].trim();
            }

            let cover = "";
            const cm = html.match(/<div class="manga-cover">[\s\S]{0,300}?<img[^>]+src="([^"]+)"/);
            if (cm) cover = this.absUrl(cm[1]);

            let author = "";
            const am = html.match(/<dl class="[^"]*manga-facts[^"]*"[\s\S]{0,800}?<dt>\s*Autore:?\s*<\/dt>\s*<dd>([\s\S]*?)<\/dd>/);
            if (am) author = this.clean(am[1]);
            if (!author) {
                const am2 = html.match(/<a[^>]+href="[^"]*author=[^"]*"[^>]*>([\s\S]*?)<\/a>/);
                if (am2) author = this.clean(am2[1]);
            }

            const genres = [];
            let gm;
            const gre = /<a[^>]+href="[^"]*(?:genre|type)=[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
            while ((gm = gre.exec(html)) !== null) {
                const g = this.clean(gm[1]);
                if (g && genres.indexOf(g) === -1) genres.push(g);
            }

            let status = "";
            const sm = html.match(/<a[^>]+href="[^"]*status=[^"]*"[^>]*>([\s\S]*?)<\/a>/);
            if (sm) status = this.clean(sm[1]);

            let desc = "";
            const dm = html.match(/<p[^>]*class="[^"]*manga-plot[^"]*"[^>]*>([\s\S]*?)<\/p>/);
            if (dm) desc = this.clean(dm[1]);

            const chapters = new Map();
            const cre = /<li class="ch-row"[\s\S]*?<a class="ch"[^>]+href="([^"]+)"[\s\S]*?<span class="ch-name">([\s\S]*?)<\/span>/g;
            let cm2;
            while ((cm2 = cre.exec(html)) !== null) {
                const href = cm2[1];
                const name = this.clean(cm2[2]);
                if (!name || chapters.has(href)) continue;
                chapters.set(href, name);
            }
            if (chapters.size === 0) {
                const cre2 = /<a class="ch"[^>]+href="([^"]+)"[^>]*>[\s\S]{0,400}?<span class="ch-name">([\s\S]*?)<\/span>/g;
                while ((cm2 = cre2.exec(html)) !== null) {
                    const href = cm2[1];
                    const name = this.clean(cm2[2]);
                    if (!name || chapters.has(href)) continue;
                    chapters.set(href, name);
                }
            }
            if (chapters.size === 0) throw new Error("MangaWorld：未能解析到章节列表");

            const tagMap = {};
            if (author) tagMap["作者"] = [author];
            if (genres.length > 0) tagMap["标签"] = genres;
            if (status) tagMap["状态"] = [status];

            return new ComicDetails({
                title: title,
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: chapters,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let url = String(epId || "").trim();
            if (!/^https?:\/\//i.test(url)) url = this.absUrl(url.indexOf("/") === 0 ? url : "/" + url);
            if (url.indexOf("style=") === -1) url += (url.indexOf("?") === -1 ? "?" : "&") + "style=list";
            else if (url.indexOf("style=pages") !== -1) url = url.replace("style=pages", "style=list");
            const html = await this.getHtml(url);
            const images = [];
            const seen = {};
            const re = /<img[^>]+class="[^"]*reader-page[^"]*"[^>]*>/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const tag = m[0];
                const sm = tag.match(/data-src="([^"]+)"/) || tag.match(/src="([^"]+)"/);
                if (!sm) continue;
                const u = this.absUrl(sm[1]);
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("MangaWorld：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.IMG_UA,
                "Referer": this.baseUrl + "/"
            }
        }),

        onThumbnailLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/"
            }
        }),

        link: {
            domains: ["mangaworld.me", "www.mangaworld.me"],
            linkToId: (url) => {
                const m = String(url || "").match(/mangaworld\.me(\/manga\/\d+\/[^\/"?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
