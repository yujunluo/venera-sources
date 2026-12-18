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

class MangaFox extends ComicSource {
    name = "MangaFox";

    key = "mangafox";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "日漫", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/mangafox.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    MUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

    baseUrl = "https://fanfox.net";

    mobileUrl = "https://m.fanfox.net";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Cookie": "isAdult=1",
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
        return this.unescape(String(s || "").replace(/<svg[\s\S]*?<\/svg>/gi, "").replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ").trim();
    }

    absUrl(u) {
        let s = String(u || "").trim().replace(/&amp;/g, "&");
        if (!s) return "";
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return s.replace(/^http:\/\//i, "https://");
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
        const re = /<li>\s*<a href="(\/manga\/[^"#?]+)" title="([^"]*)"[^>]*>\s*<img[^>]+(?:data-src|src)="([^"]+)"/g;
        let m;
        while ((m = re.exec(src)) !== null) {
            const id = m[1];
            if (seen[id]) continue;
            const title = this.clean(m[2]);
            const cover = this.absUrl(m[3]);
            if (!title || !cover) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        if (comics.length === 0) {
            const alt = /<a href="(\/manga\/[^"#?]+)" title="([^"]*)"[^>]*>[\s\S]{0,300}?<img[^>]+src="([^"]+)"/g;
            while ((m = alt.exec(src)) !== null) {
                const id = m[1];
                if (seen[id]) continue;
                const title = this.clean(m[2]);
                const cover = this.absUrl(m[3]);
                if (!title || !cover || cover.indexOf("static.") !== -1) continue;
                seen[id] = true;
                comics.push(new Comic({ id: id, title: title, cover: cover }));
            }
        }
        return comics;
    }

    maxPageOf(html) {
        const src = String(html || "");
        let max = 1;
        const segIdx = src.indexOf("pager-list-left");
        const seg = segIdx >= 0 ? src.slice(segIdx, segIdx + 1500) : "";
        const re = /\/(?:directory|search)(?:\/)?(?:\?[^"]*&)?(?:page=|\/)?(\d+)(?:\.html)?/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const n = parseInt(m[1], 10);
            if (n > max) max = n;
        }
        const segP = seg.match(/page=(\d+)/g);
        if (segP) segP.forEach(x => { const n = parseInt(x.split("=")[1], 10); if (n > max) max = n; });
        if (max === 1) {
            const nums = seg.match(/>(\d+)</g) || [];
            nums.forEach(x => { const n = parseInt(x.replace(/[^\d]/g, ""), 10); if (n > max) max = n; });
        }
        return max;
    }

    explore = [
        {
            title: "热门",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + "/directory/" + (p > 1 ? p + ".html" : "");
                const html = await this.getHtml(url);
                const max = Math.max(this.maxPageOf(html), p);
                return { comics: this.parseCards(html), maxPage: max };
            }
        },
        {
            title: "最新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + "/directory/" + (p > 1 ? p + ".html" : "") + "?latest";
                const html = await this.getHtml(url);
                const max = Math.max(this.maxPageOf(html), p);
                return { comics: this.parseCards(html), maxPage: max };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/search?title=" + encodeURIComponent(kw) + "&page=" + p;
            const html = await this.getHtml(url);
            return { comics: this.parseCards(html), maxPage: this.maxPageOf(html) };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : path;
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.baseUrl + path;
            const html = await this.getHtml(url);

            let title = "";
            const tm = html.match(/<p class="detail-info-right-title-font">([\s\S]*?)<\/p>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
                if (h1) title = this.clean(h1[1]);
            }
            if (!title) {
                const t = html.match(/<title>([^<]*)/);
                if (t) title = this.clean(t[1]);
            }

            let cover = "";
            const cm = html.match(/<img[^>]+class="[^"]*detail-info-cover-img[^"]*"[^>]+src="([^"]+)"/);
            if (cm) cover = this.absUrl(cm[1]);

            let author = "";
            const am = html.match(/<p class="detail-info-right-say">[\s\S]*?([\s\S]*?)<\/p>/);
            if (am) {
                const names = [...am[1].matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)].map(x => this.clean(x[1])).filter(Boolean);
                author = names.join(", ");
            }

            const genres = [];
            const gm = html.match(/<p class="detail-info-right-tag-list">([\s\S]*?)<\/p>/);
            if (gm) {
                let mm;
                const gre = /<a[^>]*>([\s\S]*?)<\/a>/g;
                while ((mm = gre.exec(gm[1])) !== null) {
                    const g = this.clean(mm[1]);
                    if (g && genres.indexOf(g) === -1) genres.push(g);
                }
            }

            let status = "";
            const sm = html.match(/<span class="detail-info-right-title-tip">([\s\S]*?)<\/span>/);
            if (sm) status = this.clean(sm[1]);

            let desc = "";
            const dm = html.match(/<p[^>]*class="fullcontent"[^>]*>([\s\S]*?)<\/p>/);
            if (dm) desc = this.clean(dm[1]);
            if (!desc) {
                const d2 = html.match(/<p class="detail-info-right-content">([\s\S]*?)<\/p>/);
                if (d2) desc = this.clean(d2[1]);
            }

            const chapters = new Map();
            const re = /<a href="(\/manga\/[^"]+\/c\d+\/[^"]*)"[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const href = m[1];
                if (!/\/c\d+\//.test(href) || chapters.has(href)) continue;
                let name = "";
                const nm = m[3].match(/<p class="title3">([\s\S]*?)<\/p>/);
                if (nm) name = this.clean(nm[1]);
                if (!name) name = this.clean(m[2]);
                if (!name) continue;
                chapters.set(href, name);
            }
            if (chapters.size === 0) throw new Error("MangaFox：未能解析到章节列表");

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
                url: path
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : path;
            }
            let mobilePath = path.replace(/^\/manga\//, "/roll_manga/");
            if (mobilePath.indexOf("/") !== 0) mobilePath = "/" + mobilePath;
            const url = this.mobileUrl + mobilePath;
            const res = await Network.get(url, {
                "User-Agent": this.MUA,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Cookie": "readway=2; isAdult=1",
                "Referer": this.mobileUrl + "/"
            });
            if (res.status !== 200) throw __wbHttpErr(res);
            const html = res.body || "";
            const images = [];
            const seen = {};
            const re = /<img[^>]+data-original="([^"]+)"/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const u = this.absUrl(m[1]);
                if (!u || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("MangaFox：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.MUA,
                "Referer": this.mobileUrl + "/"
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
            domains: ["fanfox.net", "m.fanfox.net"],
            linkToId: (url) => {
                const m = String(url || "").match(/fanfox\.net(\/manga\/[^\/"?#]+\/)/i);
                return m ? m[1] : null;
            }
        }
    };
}
