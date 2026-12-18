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

class Photos18 extends ComicSource {
    name = "Photos18";

    key = "photos18";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "写真", "英文"];

    url = "https://yujunluo.github.io/venera-sources/photos18.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://www.photos18.com";

    langPath = "/zh-hans";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,zh-TW;q=0.8,en;q=0.7",
            "Referer": referer || (this.baseUrl + this.langPath)
        };
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#039;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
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

    parseList(html) {
        const comics = [];
        const seen = {};
        const blocks = String(html || "").split(/<div class="card">/).slice(1);
        for (const block of blocks) {
            const linkM = block.match(/<div class="card-body p-2">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
            if (!linkM) continue;
            const href = linkM[1];
            const id = href.replace(/\/+$/, "");
            if (!id || seen[id]) continue;
            const title = this.unescapeHtml(linkM[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
            if (!title) continue;
            const coverM = block.match(/<img[^>]+src="([^"]+)"/);
            const cover = coverM ? this.absUrl(coverM[1]) : "";
            if (!cover) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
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
        const nextM = html.match(/class="page-link"[^>]*href="[^"]*[?&]page=(\d+)[^"]*"[^>]*data-page="(\d+)"/);
        if (nextM) {
            const n = parseInt(nextM[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        if (/class="page-item next"/.test(html) && max <= (page || 1)) max = (page || 1) + 1;
        return max;
    }

    async fetchList(path, page, extraQuery) {
        const p = Math.max(1, Number(page) || 1);
        let url = this.baseUrl + this.langPath + path;
        const joiner = url.indexOf("?") === -1 ? "?" : "&";
        let q = "page=" + p;
        if (extraQuery) q = extraQuery + "&" + q;
        url += joiner + q;
        const html = await this.getHtml(url);
        const comics = this.parseList(html);
        return { comics: comics, maxPage: this.maxPageFrom(html, p) };
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("", page, "");
            }
        },
        {
            title: "最多浏览",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("/sort/views", page, "");
            }
        }
    ];

    category = {
        title: "Photos18",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: ["极品美女", "清凉写真", "性感激情", "欧美写真", "美女图", "全部"],
                itemType: "category",
                categoryParams: ["11", "3", "7", "1", "5", "all"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const id = String(param || "all");
            if (id === "all") return await this.fetchList("", page, "");
            return await this.fetchList("/cat/" + id, page, "");
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + this.langPath + "?q=" + encodeURIComponent(kw) + "&page=" + p;
            const html = await this.getHtml(url);
            const comics = this.parseList(html);
            return { comics: comics, maxPage: this.maxPageFrom(html, p) };
        }
    };

    extractImages(html) {
        const images = [];
        const seen = {};
        const start = html.indexOf('id="content"');
        const seg = start >= 0 ? html.slice(start) : html;
        const re = /<img[^>]+src="([^"]+)"/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const u = this.absUrl(m[1]);
            if (!u || !/^https?:\/\//i.test(u)) continue;
            if (u.indexOf("img.photos18.com") === -1 && u.indexOf("/images/image/") === -1) continue;
            if (seen[u]) continue;
            seen[u] = true;
            images.push(u);
        }
        return images;
    }

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (!path) throw new Error("Photos18：无效的图集地址");
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url);

            const h1 = html.match(/<h1[^>]*class=['"]title[^'"]*['"][^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            const title = h1 ? this.unescapeHtml(h1[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : ("Photos18 #" + path);

            const images = this.extractImages(html);
            if (images.length === 0) throw new Error("Photos18：未能解析到图集图片");

            const tags = {};
            const catM = html.match(/<label class="badge[^"]*">([^<]+)<\/label>/);
            if (catM) tags["分类"] = [this.unescapeHtml(catM[1]).trim()];

            const descM = html.match(/<meta name="description" content="([^"]*)"/);
            const desc = descM ? this.unescapeHtml(descM[1]).trim() : "";

            const chapters = new Map();
            chapters.set(path, "全一话 (" + images.length + "P)");

            return new ComicDetails({
                title: title,
                cover: images[0],
                description: (desc ? desc + "\n" : "") + "共 " + images.length + " 图",
                tags: tags,
                chapters: chapters,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || comicId || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const html = await this.getHtml(this.absUrl(path));
            const images = this.extractImages(html);
            if (images.length === 0) throw new Error("Photos18：未能解析到图集图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Referer": this.baseUrl + "/"
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Referer": this.baseUrl + "/"
                }
            };
        },

        link: {
            domains: ["photos18.com", "www.photos18.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/photos18\.com(?:\/zh-hans)?(\/v\/[^"?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
