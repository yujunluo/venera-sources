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

class WeebCentral extends ComicSource {
    name = "Weeb Central";

    key = "weebcentral";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/weebcentral.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://weebcentral.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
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

    parseCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        const parts = src.split('<article class="bg-base-300');
        for (let i = 1; i < parts.length; i++) {
            let block = parts[i];
            const nextTxt = block.search(/<article class="bg-base-300/);
            if (nextTxt > 0) block = block.slice(0, nextTxt);
            const hrefM = block.match(/href="(?:https:\/\/weebcentral\.com)?(\/series\/[^"]+)"/);
            if (!hrefM) continue;
            const id = hrefM[1];
            if (seen[id]) continue;
            let cover = "";
            const covM = block.match(/<source[^>]+srcset="([^"]+)"/) || block.match(/<img[^>]+src="([^"]+)"/);
            if (covM) cover = covM[1];
            if (!cover || cover.indexOf("/static/") === 0) continue;
            let title = "";
            const idM = id.match(/\/series\/[^/]+\/(.+)$/);
            if (idM) title = decodeURIComponent(idM[1].replace(/\+/g, " ")).trim();
            if (!title) {
                const altM = block.match(/alt="([^"]+?)\s+cover"/);
                if (altM) title = this.clean(altM[1]);
            }
            if (!title) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    buildListUrl(sort, page, query) {
        const offset = (Math.max(1, page) - 1) * 32;
        return this.baseUrl + "/search/data?text=" + encodeURIComponent(query || "") +
            "&limit=32&offset=" + offset + "&display_mode=Full%20Display&sort=" +
            encodeURIComponent(sort) + "&order=Descending";
    }

    explore = [
        {
            title: "Popular",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.buildListUrl("Popularity", p, ""));
                return { comics: this.parseCards(html), maxPage: p + 1 };
            }
        },
        {
            title: "Latest Updates",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.buildListUrl("Latest Updates", p, ""));
                return { comics: this.parseCards(html), maxPage: p + 1 };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const p = Math.max(1, Number(page) || 1);
            const kw = String(keyword || "").replace(/[!#:(),\-]/g, " ").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const html = await this.getHtml(this.buildListUrl("Best Match", p, kw));
            const comics = this.parseCards(html);
            return { comics: comics, maxPage: comics.length > 0 ? p + 1 : p };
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
            const idM = path.match(/\/series\/([^/]+)/);
            const seriesId = idM ? idM[1] : "";

            let title = "";
            const h1s = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/g) || [];
            for (const h of h1s) {
                const t = this.clean(h.replace(/<\/?h1[^>]*>/g, ""));
                if (t) { title = t; break; }
            }
            if (!title) {
                const tm = html.match(/<title>([^<]*)/);
                if (tm) title = this.clean(tm[1]).split("|")[0].trim();
            }

            let cover = "";
            const covM = html.match(/<img[^>]+src="(https:\/\/temp\.compsci88\.com\/cover\/[^"]+)"/);
            if (covM) cover = covM[1];
            if (!cover && seriesId) cover = "https://temp.compsci88.com/cover/normal/" + seriesId + ".webp";

            let author = "";
            const authorM = html.match(/Author\(s\):\s*<\/strong>([\s\S]{0,600}?)<\/li>/);
            if (authorM) {
                const names = [...authorM[1].matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)].map(x => this.clean(x[1]));
                author = names.join(", ");
            }

            const genres = [];
            const tagM = html.match(/<strong>(?:Tag\(s\)|Type|Tags?):?\s*<\/strong>([\s\S]{0,1200}?)<\/li>/);
            const genreSeg = tagM ? tagM[1] : "";
            let gm;
            const gre = /<a[^>]*>([\s\S]*?)<\/a>/g;
            while ((gm = gre.exec(genreSeg)) !== null) {
                const g = this.clean(gm[1]);
                if (g && genres.indexOf(g) === -1) genres.push(g);
            }

            let status = "";
            const stM = html.match(/Status:\s*<\/strong>([\s\S]{0,200}?)<\/li>/);
            if (stM) status = this.clean(stM[1]);

            let desc = "";
            const descM = html.match(/<strong>Description\s*<\/strong>\s*<p[^>]*>([\s\S]*?)<\/p>/);
            if (descM) desc = this.clean(descM[1]);
            if (!desc) {
                const desc2 = html.match(/<p class="whitespace-pre-wrap[^"]*">([\s\S]*?)<\/p>/);
                if (desc2) desc = this.clean(desc2[1]);
            }

            const chapters = new Map();
            if (seriesId) {
                const chHtml = await this.getHtml(this.baseUrl + "/series/" + seriesId + "/full-chapter-list", url);
                const re = /<a href="(\/chapters\/[^"]+)"[\s\S]*?<span class="grow[^"]*">([\s\S]*?)<\/span>\s*(?:<span x-show|<time)/g;
                let m;
                while ((m = re.exec(chHtml)) !== null) {
                    const cid = m[1];
                    const inner = m[2];
                    const firstSpan = inner.match(/^\s*<span[^>]*>([\s\S]*?)<\/span>/);
                    let cname = firstSpan ? this.clean(firstSpan[1]) : this.clean(inner);
                    cname = cname.replace(/\bLast Read\b|\bNew\b/g, "").trim();
                    if (!cname || chapters.has(cid)) continue;
                    chapters.set(cid, cname);
                }
            }
            if (chapters.size === 0) throw new Error("Weeb Central：未能解析到章节列表");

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
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.baseUrl + path + "/images?is_prev=False&reading_style=long_strip";
            const html = await this.getHtml(url);
            const secM = html.match(/<section id="chapter-images"[\s\S]*?<\/section>/);
            const seg = secM ? secM[0] : html;
            const images = [];
            const seen = {};
            const re = /<img[^>]+src="([^"]+)"/g;
            let m;
            while ((m = re.exec(seg)) !== null) {
                let u = m[1];
                if (!u || u.indexOf("/static/") === 0) continue;
                if (u.indexOf("//") === 0) u = "https:" + u;
                if (u.indexOf("http") !== 0) u = this.baseUrl + (u.indexOf("/") === 0 ? "" : "/") + u;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Weeb Central：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            const rawUrl = String(url || "");
            const hdrs = {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": this.baseUrl + "/"
            };
            const wpMirror = rawUrl.replace(/^https?:\/\//i, "https://i0.wp.com/") +
                (rawUrl.indexOf("?") === -1 ? "?quality=100" : "&quality=100");
            // official.lowee.us / scans.lastation.us / ivalice.us 图床对直连请求强制触发 CF 403 盾，走 Photon CDN 镜像直出原图
            if (/^https?:\/\/(?:official\.lowee\.us|scans\.lastation\.us|[^/]*ivalice\.us)\//i.test(rawUrl)) {
                return {
                    url: wpMirror,
                    headers: {
                        "User-Agent": this.UA,
                        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
                    }
                };
            }
            return {
                url: rawUrl,
                headers: hdrs,
                onLoadFailed: /^https?:\/\//i.test(rawUrl) && rawUrl.indexOf("i0.wp.com") === -1
                    ? () => ({
                        url: wpMirror,
                        headers: {
                            "User-Agent": this.UA,
                            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
                        }
                    })
                    : undefined
            };
        },

        onThumbnailLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/"
            }
        }),

        link: {
            domains: ["weebcentral.com", "www.weebcentral.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/weebcentral\.com(\/series\/[^\/"?]+(?:\/[^\/"?#]+)?)/i);
                return m ? m[1] : null;
            }
        }
    };
}
