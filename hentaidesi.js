/**
 * Hentai Desi (hentaidesi.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: WordPress mangareader 主题 HTML 列表/搜索/分类/详情/章节解析，图床 img.hentai1.io 直连
 */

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
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换代理节点或直连网络后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换代理节点后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（HTTP 429）：请稍后重试或切换代理节点" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换分流" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换分流" + suffix;
}

class HentaiDesi extends ComicSource {
    name = "Hentai Desi";

    key = "hentaidesi";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "英文"];

    url = "https://yujunluo.github.io/venera-sources/hentaidesi.js";

    baseUrl = "https://hentaidesi.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    imageHeaders(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&#8217;/g, "'")
            .replace(/&#8211;/g, "-")
            .replace(/&nbsp;/g, " ")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&");
    }

    clean(str) {
        return this.unescapeHtml(String(str || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const comics = [];
        const seen = {};
        const re = /<a\s+href="(https:\/\/hentaidesi\.com\/manga\/([^\/"?#]+)\/)"\s+title="([^"]*)"[\s\S]{0,600}?<img[^>]+src="([^"]+)"/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const id = String(m[2] || "").trim();
            if (!id || seen[id]) continue;
            const title = this.unescapeHtml(m[3]).trim() || id;
            const cover = String(m[4] || "").trim();
            if (!/^https?:\/\//i.test(cover)) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageOf(html, current) {
        let max = current || 1;
        const blockM = html.match(/<div class="pagination">([\s\S]*?)<\/div>/);
        const seg = blockM ? blockM[1] : html;
        const re = /\/page\/(\d+)\//g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    async fetchList(page) {
        const p = Math.max(1, Number(page) || 1);
        const url = this.baseUrl + (p > 1 ? "/page/" + p + "/" : "/");
        const html = await this.getHtml(url);
        const comics = this.parseCards(html);
        const maxPage = this.maxPageOf(html, comics.length > 0 ? p : 1);
        return { comics: comics, maxPage: maxPage };
    }

    async fetchGenre(slug, page) {
        const p = Math.max(1, Number(page) || 1);
        const s = String(slug || "all").trim();
        if (!s || s === "all") return await this.fetchList(p);
        const url = this.baseUrl + "/genres/" + encodeURIComponent(s) + "/" + (p > 1 ? "page/" + p + "/" : "");
        const html = await this.getHtml(url);
        const comics = this.parseCards(html);
        const maxPage = this.maxPageOf(html, comics.length > 0 ? p : 1);
        return { comics: comics, maxPage: maxPage };
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => await this.fetchList(page)
        }
    ];

    category = {
        title: "Hentai Desi",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                categories: [
                    "全部", "Comedy", "Romance", "Fantasy", "Harem", "Mature",
                    "Action", "Adventure", "Drama", "Ecchi", "Manhwa", "School Life",
                    "Seinen", "Supernatural", "Uncensored", "Webtoon"
                ],
                itemType: "category",
                categoryParams: [
                    "all", "comedy", "romance", "fantasy", "harem", "mature",
                    "action", "adventure", "drama", "ecchi", "manhwa", "school-life",
                    "seinen", "supernatural", "uncensored", "webtoon"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            return await this.fetchGenre(param || "all", page);
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw) return { comics: [], maxPage: 1 };
            const url = this.baseUrl + (p > 1 ? "/page/" + p + "/" : "/") + "?s=" + encodeURIComponent(kw);
            const html = await this.getHtml(url);
            const comics = this.parseCards(html);
            const maxPage = this.maxPageOf(html, comics.length > 0 ? p : 1);
            return { comics: comics, maxPage: maxPage };
        }
    };

    parseChapters(html) {
        const list = [];
        const seen = {};
        const start = html.indexOf('id="chapterlist"');
        const seg = start >= 0 ? html.slice(start) : html;
        const re = /<li\s+data-num="([^"]*)"[^>]*>[\s\S]*?<a\s+href="(https:\/\/hentaidesi\.com\/[^"#]+)"[\s\S]*?<span class="chapternum">([\s\S]*?)<\/span>/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const rawNum = String(m[1] || "").trim();
            let href = String(m[2] || "").trim();
            const title = this.clean(m[3]);
            if (!href || seen[href]) continue;
            let num = parseFloat(rawNum);
            if (isNaN(num)) {
                const nm = href.match(/-chapter-([0-9]+(?:-[0-9]+)?)\/?$/i);
                num = nm ? parseFloat(nm[1].replace("-", ".")) : list.length + 1;
            }
            seen[href] = true;
            list.push({ num: num, href: href, title: title || ("Chapter " + rawNum) });
        }
        list.sort((a, b) => a.num - b.num);
        const chapters = new Map();
        for (const ch of list) {
            const path = ch.href.replace(this.baseUrl, "");
            chapters.set(path, ch.title);
        }
        return chapters;
    }

    comic = {
        loadInfo: async (id) => {
            let slug = String(id || "").trim();
            const sm = slug.match(/\/manga\/([^\/"?#]+)/);
            if (sm) slug = sm[1];
            slug = slug.replace(/^\/+|\/+$/g, "");
            if (!slug) throw new Error("Hentai Desi：无效的漫画 ID");
            const url = this.baseUrl + "/manga/" + slug + "/";
            const html = await this.getHtml(url);

            const tm = html.match(/<h1 class="entry-title"[^>]*>([\s\S]*?)<\/h1>/);
            const title = tm ? this.clean(tm[1]) : slug;

            let cover = "";
            const cm = html.match(/<div class="thumb"[^>]*>[\s\S]{0,400}?<img[^>]+src="([^"]+)"/);
            if (cm) cover = cm[1];
            if (!cover) {
                const og = html.match(/<meta property="og:image" content="([^"]+)"/);
                if (og) cover = og[1];
            }

            let status = "";
            const stm = html.match(/Status\s*<i>([^<]+)<\/i>/i);
            if (stm) {
                const raw = this.clean(stm[1]);
                const low = raw.toLowerCase();
                status = low === "ongoing" ? "连载中" : (low === "completed" ? "已完结" : raw);
            }

            const genres = [];
            const gre = /<a\s+href="https:\/\/hentaidesi\.com\/genres\/[^"]+\/"[^>]*>([^<]+)<\/a>/g;
            let gm;
            while ((gm = gre.exec(html)) !== null) {
                const g = this.clean(gm[1]);
                if (g && genres.indexOf(g) === -1) genres.push(g);
            }

            let desc = "";
            const dm = html.match(/<div class="entry-content entry-content-single"[^>]*>([\s\S]*?)<\/div>/);
            if (dm) {
                desc = this.unescapeHtml(dm[1]
                    .replace(/<br\s*\/?>/gi, "\n")
                    .replace(/<\/p>/gi, "\n")
                    .replace(/<[^>]+>/g, " "))
                    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
            }

            const chapters = this.parseChapters(html);
            if (chapters.size === 0) throw new Error("Hentai Desi：未能解析到章节列表");

            const tagMap = {};
            if (genres.length > 0) tagMap["题材"] = genres;
            if (status) tagMap["状态"] = [status];

            const updated = html.match(/itemprop="dateModified"[^>]*datetime="([^"]+)"/);
            return new ComicDetails({
                title: title,
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: chapters,
                updateTime: updated ? String(updated[1]).slice(0, 10) : "",
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || "").trim();
            let url;
            if (/^https?:\/\//i.test(path)) url = path;
            else {
                if (path.indexOf("/") !== 0) path = "/" + path;
                url = this.baseUrl + path;
            }
            const html = await this.getHtml(url);
            const s = html.indexOf('id="readerarea"');
            const e = html.indexOf("readerarea-loading", s);
            const seg = s >= 0 ? html.slice(s, e > s ? e : s + 400000) : html;
            const images = [];
            const seen = {};
            const re = /<img[^>]+src="([^"]+)"/g;
            let m;
            while ((m = re.exec(seg)) !== null) {
                const u = String(m[1] || "").trim();
                if (!/^https?:\/\//i.test(u)) continue;
                if (/readerarea\.svg/i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Hentai Desi：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            return { url: url, headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Referer": "https://hentaidesi.com/" } };
        },

        onThumbnailLoad: (url) => {
            return { url: url, headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Referer": "https://hentaidesi.com/" } };
        },

        link: {
            domains: ["hentaidesi.com", "www.hentaidesi.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/hentaidesi\.com\/manga\/([^\/?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
