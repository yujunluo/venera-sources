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

class BLKomik extends ComicSource {
    name = "BLKomik (DokiBL)";

    key = "blkomik";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/blkomik.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://dokibl.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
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
        // article.card cards (latest/search)
        const parts = src.split('<article class="card"');
        for (let i = 1; i < parts.length; i++) {
            let block = parts[i];
            const nextIdx = block.search(/<article class="card"|<\/main>|<footer/);
            if (nextIdx > 0) block = block.slice(0, nextIdx);
            const hm = block.match(/href="(\/id\/komik-[^"?#]+)"/);
            if (!hm) continue;
            const href = hm[1];
            if (seen[href]) continue;
            let title = "";
            const tm = block.match(/<h3[^>]*class="[^"]*card-title[^"]*"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const tt = block.match(/<a[^>]*title="([^"]+)"/);
                if (tt) title = this.clean(tt[1]);
            }
            if (!title) continue;
            const cm = block.match(/<img[^>]+src="([^"]+)"/);
            if (!cm) continue;
            seen[href] = true;
            comics.push(new Comic({ id: href, title: title, cover: this.absUrl(cm[1]) }));
        }
        // ol.hot-list items
        if (comics.length === 0) {
            const re = /<li class="hot-item"[\s\S]*?<a href="(\/id\/komik-[^"?#]+)"[^>]*>[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<a[^>]+class="hot-title"[^>]*>([\s\S]*?)<\/a>/g;
            let m;
            while ((m = re.exec(src)) !== null) {
                const href = m[1];
                if (seen[href]) continue;
                const title = this.clean(m[3]);
                if (!title) continue;
                seen[href] = true;
                comics.push(new Comic({ id: href, title: title, cover: this.absUrl(m[2]) }));
            }
        }
        return comics;
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/id/latest?page=" + p);
                return { comics: this.parseCards(html), maxPage: p + 1 };
            }
        },
        {
            title: "周热门",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (p > 1) return { comics: [], maxPage: 1 };
                const html = await this.getHtml(this.baseUrl + "/id/hot/views/week");
                return { comics: this.parseCards(html), maxPage: 1 };
            }
        },
        {
            title: "月热门",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (p > 1) return { comics: [], maxPage: 1 };
                const html = await this.getHtml(this.baseUrl + "/id/hot/views/month");
                return { comics: this.parseCards(html), maxPage: 1 };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/id/search?q=" + encodeURIComponent(kw) + (p > 1 ? "&page=" + p : "");
            const html = await this.getHtml(url);
            return { comics: this.parseCards(html), maxPage: p + 1 };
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
            const tm = html.match(/<div class="info-top">[\s\S]{0,200}?<h1[^>]*>([\s\S]*?)<\/h1>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const t2 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
                if (t2) title = this.clean(t2[1]);
            }
            if (!title) {
                const t3 = html.match(/<title>([^<]*)/);
                if (t3) title = this.clean(t3[1]).split(/\s[-–|]\s/)[0].trim();
            }

            let cover = "";
            const cm = html.match(/<div class="info-cover">[\s\S]{0,200}?<img[^>]+src="([^"]+)"/);
            if (cm) cover = this.absUrl(cm[1]);
            if (!cover) {
                const og = html.match(/<meta property="og:image" content="([^"]+)"/);
                if (og) cover = this.absUrl(og[1]);
            }

            const genres = [];
            let gm;
            const gre = /<div class="[^"]*info-genres[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
            const gseg = gre.exec(html);
            if (gseg) {
                const are = /<a[^>]*>([\s\S]*?)<\/a>/g;
                while ((gm = are.exec(gseg[1])) !== null) {
                    const g = this.clean(gm[1]);
                    if (g && genres.indexOf(g) === -1) genres.push(g);
                }
            }

            let status = "";
            const sm = html.match(/<th>\s*Status\s*<\/th>\s*<td>([\s\S]*?)<\/td>/);
            if (sm) status = this.clean(sm[1]);
            let type = "";
            const tm2 = html.match(/<th>\s*Tipe\s*<\/th>\s*<td>([\s\S]*?)<\/td>/);
            if (tm2) type = this.clean(tm2[1]);

            let desc = "";
            const dm = html.match(/id="detail"[\s\S]*?<div class="desc">([\s\S]*?)<\/div>/);
            if (dm) desc = this.clean(dm[1]);
            if (!desc) {
                const d2 = html.match(/<div class="desc">([\s\S]*?)<\/div>/);
                if (d2) desc = this.clean(d2[1]);
            }

            const chapters = new Map();
            const ulM = html.match(/<ul class="ch-list"[\s\S]*?<\/ul>/);
            const ul = ulM ? ulM[0] : html;
            const cre = /<a href="(\/id\/komik-[^"]+\/chapter-[^"?#]+)"[^>]*title="([^"]*)"/g;
            let cm2;
            while ((cm2 = cre.exec(ul)) !== null) {
                const href = cm2[1];
                if (chapters.has(href)) continue;
                let name = this.clean(cm2[2]);
                const nm = ul.slice(cm2.index, cm2.index + 500).match(/<span[^>]*class="[^"]*ch-name[^"]*"[^>]*>([\s\S]*?)<\/span>/);
                if (nm) name = this.clean(nm[1]);
                if (!name) continue;
                chapters.set(href, name);
            }
            if (chapters.size === 0) throw new Error("DokiBL：未能解析到章节列表");

            const tagMap = {};
            if (genres.length > 0) tagMap["标签"] = genres;
            if (status || type) tagMap["状态"] = [status || type].filter(Boolean);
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
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.baseUrl + path;
            const html = await this.getHtml(url);
            const images = [];
            const seen = {};
            const re = /<div class="page-chapter"[^>]*>[\s\S]{0,600}?<img[^>]+src="([^"]+)"/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const u = this.absUrl(m[1]);
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) {
                const re2 = /<img[^>]+alt="[^"]*halaman[^"]*"[^>]+src="([^"]+)"|<img[^>]+src="([^"]+)"[^>]+alt="[^"]*halaman[^"]*"/gi;
                while ((m = re2.exec(html)) !== null) {
                    const u = this.absUrl(m[1] || m[2]);
                    if (!u || seen[u]) continue;
                    seen[u] = true;
                    images.push(u);
                }
            }
            if (images.length === 0) throw new Error("DokiBL：未能解析到章节图片");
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
            domains: ["dokibl.com", "www.dokibl.com", "blkomik.net", "www.blkomik.net"],
            linkToId: (url) => {
                const m = String(url || "").match(/(?:dokibl\.com|blkomik\.net)(\/id\/komik-[^\/"?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
