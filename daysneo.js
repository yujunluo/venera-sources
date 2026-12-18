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

class DaysNeo extends ComicSource {
    name = "DaysNeo";

    key = "daysneo";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "日漫", "日文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/daysneo.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://daysneo.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.8",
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
        return this.unescape(String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ").trim();
    }

    parseCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        const parts = src.split('<li class="border06');
        for (let i = 1; i < parts.length; i++) {
            let block = parts[i];
            const idM = block.match(/\/works\/([0-9a-f]{32})\.html/);
            if (!idM) continue;
            const id = idM[1];
            if (seen[id]) continue;
            const covM = block.match(/<img[^>]+src="([^"]+)"/);
            if (!covM) continue;
            let title = "";
            const t1 = block.match(/<strong[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/);
            const t2 = block.match(/<p class="title">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
            title = this.clean((t1 && t1[1]) || (t2 && t2[1]) || "");
            if (!title) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: covM[1] }));
        }
        return comics;
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    maxPageOf(html) {
        let max = 0;
        const re = /page_num=(\d+)/g;
        let m;
        while ((m = re.exec(String(html || ""))) !== null) {
            const n = parseInt(m[1], 10);
            if (n > max) max = n;
        }
        return max;
    }

    explore = [
        {
            title: "累計ランキング",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/ranking/all/?page_num=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        {
            title: "週間ランキング",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/ranking/weekly/?page_num=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        {
            title: "新着作品",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/ranking/new/?page_num=" + p);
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
            const html = await this.getHtml(this.baseUrl + "/search/?free_word=" + encodeURIComponent(kw) + "&page_num=" + p);
            const comics = this.parseCards(html);
            const mx = this.maxPageOf(html);
            return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let sid = String(id || "").trim();
            const idM = sid.match(/\/works\/([0-9a-f]{32})/i);
            if (idM) sid = idM[1];
            sid = sid.replace(/\.html.*$/, "");
            const url = this.baseUrl + "/works/" + sid + ".html";
            const html = await this.getHtml(url);

            let title = "";
            const tm = html.match(/<p class="f150 b">([\s\S]*?)<\/p>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const t2 = html.match(/<title>([^<]*)/);
                if (t2) title = this.clean(t2[1]).split("|")[0].trim();
            }

            let author = "";
            const am = html.match(/<p class="author">([\s\S]*?)<\/p>/);
            if (am) author = this.clean(am[1]);

            let cover = "";
            const cm = html.match(/<img[^>]+src="(https:\/\/img\.daysneo\.com\/work\/[^"]+)"[^>]*style="width:\s*195px/);
            if (cm) cover = cm[1];
            if (!cover) {
                const cm2 = html.match(/<img[^>]+src="(https:\/\/img\.daysneo\.com\/work\/[^"]+)"/);
                if (cm2) cover = cm2[1];
            }

            let desc = "";
            const dm = html.match(/<p class="mt10" style="width:\s*371px;">([\s\S]*?)<\/p>/);
            if (dm) {
                desc = this.unescape(String(dm[1])
                    .replace(/<br\s*\/?>/gi, "\n")
                    .replace(/<[^>]+>/g, " "))
                    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
            }

            const genres = [];
            const gre = /<a[^>]+href="\/search\/\?theme_id[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
            let gm;
            while ((gm = gre.exec(html)) !== null) {
                const g = this.clean(gm[1]);
                if (g && genres.indexOf(g) === -1) genres.push(g);
            }

            const chapters = new Map();
            const moku = html.search(/<h3><span>もくじ<\/span><\/h3>/);
            if (moku > 0) {
                const seg = html.slice(moku);
                const cre = /<strong[^>]*>\s*<a[^>]+href="(\/works\/[0-9a-f]{32}\/episode\/[0-9a-f]{32}\.html)"[^>]*>([\s\S]*?)<\/a>/g;
                let cm2;
                while ((cm2 = cre.exec(seg)) !== null) {
                    const eid = cm2[1];
                    const name = this.clean(cm2[2]);
                    if (!name || chapters.has(eid)) continue;
                    chapters.set(eid, name);
                }
            }
            if (chapters.size === 0) {
                const cre2 = /<a[^>]+href="(\/works\/[0-9a-f]{32}\/episode\/[0-9a-f]{32}\.html)"[^>]*>([^<]{1,60})<\/a>/g;
                let cm3;
                while ((cm3 = cre2.exec(html)) !== null) {
                    const eid = cm3[1];
                    const name = this.clean(cm3[2]);
                    if (!name || chapters.has(eid)) continue;
                    chapters.set(eid, name);
                }
            }
            if (chapters.size === 0) throw new Error("DaysNeo：未能解析到章节列表");

            const tagMap = {};
            if (author) tagMap["作者"] = [author];
            if (genres.length > 0) tagMap["标签"] = genres;
            const stM = html.match(/<p class="icon (?:continue|end)[^"]*"><span>([^<]+)<\/span>/);
            if (stM) tagMap["状态"] = [this.clean(stM[1])];

            return new ComicDetails({
                title: title,
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: chapters,
                url: "/works/" + sid + ".html"
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || "").trim();
            const m = path.match(/\/works\/[0-9a-f]{32}\/episode\/[0-9a-f]{32}\.html/);
            if (m) path = m[0];
            if (path.indexOf("/") !== 0) path = "/" + path;
            const html = await this.getHtml(this.baseUrl + path);

            const idxMap = {};
            const re = /\$\('#page_'\s*\+\s*(\d+)\)\.attr\("src",\s*"([^"]+)"\)/g;
            let mm;
            while ((mm = re.exec(html)) !== null) {
                const idx = parseInt(mm[1], 10);
                const u = mm[2];
                if (!u) continue;
                idxMap[idx] = u;
            }
            let images = Object.keys(idxMap).map(k => parseInt(k, 10)).sort((a, b) => a - b).map(k => idxMap[k]);
            if (images.length === 0) {
                const re2 = /<img[^>]+src="(https:\/\/img\.daysneo\.com\/work\/p_[^"]+)"/g;
                const seen = {};
                while ((mm = re2.exec(html)) !== null) {
                    const u = mm[1];
                    if (seen[u]) continue;
                    seen[u] = true;
                    images.push(u);
                }
            }
            if (images.length === 0) throw new Error("DaysNeo：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                "Referer": "https://daysneo.com/"
            }
        }),

        onThumbnailLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                "Referer": "https://daysneo.com/"
            }
        }),

        link: {
            domains: ["daysneo.com", "www.daysneo.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/daysneo\.com\/works\/([0-9a-f]{32})\.html/i);
                return m ? m[1] : null;
            }
        }
    };
}
