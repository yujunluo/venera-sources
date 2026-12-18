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

class SayComic extends ComicSource {
    name = "Say Comics";

    key = "saycomic";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/saycomic.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://saycomic.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9,ar;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescape(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    }

    clean(s) {
        return this.unescape(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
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
        const parts = src.split('<article class="series-card');
        for (let i = 1; i < parts.length; i++) {
            let block = parts[i];
            const next = block.indexOf('<article class="series-card');
            if (next > 0) block = block.slice(0, next);
            const hm = block.match(/href="((?:\/[a-z]{2})?\/series\/[^"?#]+)"/);
            if (!hm) continue;
            const href = hm[1];
            if (seen[href]) continue;
            let cover = "";
            const cm = block.match(/<img[^>]+src="(https:\/\/img\.saycomic\.com\/[^"]+)"/);
            if (cm) cover = cm[1];
            if (!cover) continue;
            let title = "";
            const tm = block.match(/<h2>\s*<a[^>]*>([\s\S]*?)<\/a>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const am = block.match(/alt="([^"]+?)\s+cover"/);
                if (am) title = this.clean(am[1]);
            }
            if (!title) continue;
            seen[href] = true;
            comics.push(new Comic({ id: href, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageOf(html) {
        let max = 0;
        const re = /[?&]page=(\d+)/g;
        let m;
        while ((m = re.exec(String(html || ""))) !== null) {
            const n = parseInt(m[1], 10);
            if (n > max) max = n;
        }
        return max;
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/en/latest?page=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/en/popular?page=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        {
            title: "全部作品",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/en/series?page=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const p = Math.max(1, Number(page) || 1);
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const html = await this.getHtml(this.baseUrl + "/en/series?q=" + encodeURIComponent(kw) + "&page=" + p);
            const comics = this.parseCards(html);
            const mx = this.maxPageOf(html);
            return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (path.indexOf("http") === 0) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : path;
            }
            if (path.indexOf("/series/") === 0) path = "/en" + path;
            if (path.indexOf("/") !== 0) path = "/en/" + path;
            path = path.replace(/\/chapter-[^\/?#]+\/?$/, "").replace(/\/+$/, "");
            const url = this.baseUrl + path;
            const html = await this.getHtml(url);

            let title = "", desc = "", cover = "", author = "";
            const genres = [];
            const ldRe = /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
            let lm;
            while ((lm = ldRe.exec(html)) !== null) {
                try {
                    const obj = JSON.parse(lm[1].trim());
                    const arr = Array.isArray(obj) ? obj : [obj];
                    for (const o of arr) {
                        if (!o || typeof o !== "object") continue;
                        if (o["@type"] && o["@type"] !== "Book" && o["@type"] !== "ComicSeries" && o["@type"] !== "CreativeWorkSeries") continue;
                        if (!title && o.name) title = String(o.name);
                        if (!desc && o.description) desc = String(o.description);
                        if (!cover && o.image) {
                            cover = typeof o.image === "string" ? o.image : (o.image && (o.image.url || o.image.contentUrl)) || "";
                        }
                        if (!author && o.author) {
                            const au = Array.isArray(o.author) ? o.author : [o.author];
                            author = au.map(a => (typeof a === "string" ? a : a && a.name)).filter(Boolean).join(", ");
                        }
                        if (o.genre) {
                            const gs = Array.isArray(o.genre) ? o.genre : [o.genre];
                            for (const g of gs) {
                                const gg = this.clean(g);
                                if (gg && genres.indexOf(gg) === -1) genres.push(gg);
                            }
                        }
                    }
                } catch (e) {
                    // ignore
                }
            }
            if (!title) {
                const tm = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
                if (tm) title = this.clean(tm[1]);
            }
            if (!title) {
                const tm = html.match(/<title>([^<]*)/);
                if (tm) title = this.clean(tm[1]).split("—")[0].split("|")[0].trim();
            }
            if (!desc) {
                const dm = html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]*)"/i);
                if (dm) desc = this.clean(dm[1]);
            }
            if (!cover) {
                const cm = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]*)"/i);
                if (cm) cover = cm[1];
            }

            const chapters = new Map();
            const chRe = /<a[^>]+href="((?:\/[a-z]{2})?\/series\/[^"\/]+\/chapter-[^"?#]+)"[^>]*>/g;
            let m;
            while ((m = chRe.exec(html)) !== null) {
                const href = m[1].charAt(0) === "/" ? m[1] : "/" + m[1];
                if (chapters.has(href)) continue;
                const numM = href.match(/chapter-([^\/?#]+)$/);
                let cname = numM ? ("Chapter " + numM[1]) : href;
                const tail = html.slice(m.index, m.index + 600);
                const nm = tail.match(/series-chapter-number-text[^>]*>([\s\S]*?)<\/span>/);
                if (nm) cname = this.clean(nm[1]);
                chapters.set(href, cname);
            }
            if (chapters.size === 0) throw new Error("Say Comics：未能解析到章节列表");

            const tagMap = {};
            if (author) tagMap["作者"] = [author];
            if (genres.length > 0) tagMap["标签"] = genres;
            const stM = html.match(/series-status-(?:ongoing|completed|hiatus)[^>]*>([^<]+)</);
            if (stM) tagMap["状态"] = [this.clean(stM[1])];

            return new ComicDetails({
                title: title,
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: chapters,
                url: path
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || "").trim();
            if (path.indexOf("http") === 0) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : path;
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const html = await this.getHtml(this.baseUrl + path);
            const images = [];
            const seen = {};
            const seg = html;
            const re = /<img[^>]+(?:data-src|src)="(https?:\/\/imgsrv\d*\.[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/gi;
            let m;
            while ((m = re.exec(seg)) !== null) {
                const u = m[1];
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Say Comics：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.UA,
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
            domains: ["saycomic.com", "www.saycomic.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/saycomic\.com((?:\/[a-z]{2})?\/series\/[^\/?#]+)/i);
                if (!m) return null;
                let p = m[1];
                if (p.indexOf("/series/") === 0) p = "/en" + p;
                return p;
            }
        }
    };
}
