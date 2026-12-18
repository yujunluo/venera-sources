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

class MeiJunTu extends ComicSource {
    name = "俊美图";

    key = "meijuntu";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "写真", "中文"];

    url = "https://yujunluo.github.io/venera-sources/meijuntu.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    get baseUrl() {
        return "https://meijuntu.com";
    }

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
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&#039;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&nbsp;/g, " ")
            .replace(/&amp;/g, "&");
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
        const re = /<li>\s*<a href="([^"]+)"[^>]*>\s*<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const id = String(m[1] || "").replace(/&amp;/g, "&");
            if (!/^\/(beauty|handsome|street|news)\/[^"?#]+\.html$/.test(id)) continue;
            if (seen[id]) continue;
            const cover = this.absUrl(m[2]);
            if (!cover) continue;
            seen[id] = true;
            const title = this.unescapeHtml(m[3]).trim();
            comics.push(new Comic({
                id: id,
                title: title || id.split("/").pop().replace(/\.html$/, ""),
                cover: cover
            }));
        }
        if (comics.length === 0) {
            const re2 = /<a href="(\/(?:beauty|handsome|street|news)\/[^"?#]+\.html)"[^>]*>\s*<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"/g;
            while ((m = re2.exec(html)) !== null) {
                const id = String(m[1] || "");
                if (seen[id]) continue;
                seen[id] = true;
                comics.push(new Comic({
                    id: id,
                    title: this.unescapeHtml(m[3]).trim(),
                    cover: this.absUrl(m[2])
                }));
            }
        }
        return comics;
    }

    maxPageFromHtml(html) {
        const p1 = html.indexOf("class='pages");
        const p2 = html.indexOf('class="pages');
        const start = p1 >= 0 ? p1 : p2;
        if (start < 0) return 0;
        const seg = html.slice(start, start + 2600);
        let max = 0;
        const re = /-(\d+)\.html/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    extractPicturesImage(html) {
        const m = html.match(/class="pictures"[^>]*>\s*<img[^>]*src="([^"]+)"/);
        if (m) return this.absUrl(m[1]);
        const m2 = html.match(/<div class="pictures">[\s\S]{0,400}?<img[^>]*src="([^"]+)"/);
        return m2 ? this.absUrl(m2[1]) : "";
    }

    countFromTitle(title) {
        const m = String(title || "").match(/[\[\(（【]\s*(\d+)\s*P\s*[\]\)）】]/i);
        return m ? parseInt(m[1], 10) : 0;
    }

    async fetchListPage(path, page) {
        const p = Math.max(1, Number(page) || 1);
        const base = this.baseUrl;
        let url;
        if (path === "/") {
            url = p <= 1 ? base + "/" : base + "/index-" + p + ".html";
        } else {
            const clean = path.endsWith("/") ? path : path + "/";
            url = p <= 1 ? base + clean : base + clean + "index-" + p + ".html";
        }
        const html = await this.getHtml(url);
        const comics = this.parseList(html);
        let maxPage = this.maxPageFromHtml(html);
        if (maxPage < p) maxPage = p;
        return { comics: comics, maxPage: maxPage };
    }

    explore = [
        {
            title: "美女写真",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchListPage("/beauty/", page);
            }
        },
        {
            title: "街拍",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchListPage("/street/", page);
            }
        },
        {
            title: "帅哥写真",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchListPage("/handsome/", page);
            }
        }
    ];

    category = {
        title: "俊美图",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: ["美女写真", "帅哥写真", "街拍", "娱报"],
                itemType: "category",
                categoryParams: ["beauty", "handsome", "street", "news"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const key = String(param || category || "beauty").trim();
            return await this.fetchListPage("/" + key + "/", page);
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw) return { comics: [], maxPage: 1 };
            const url = this.baseUrl + "/search/?q=" + encodeURIComponent(kw) + (p > 1 ? "&page=" + p : "");
            const html = await this.getHtml(url);
            const comics = this.parseList(html);
            let maxPage = this.maxPageFromHtml(html);
            if (maxPage < p) maxPage = p;
            return { comics: comics, maxPage: maxPage };
        }
    };

    comic = {
        loadInfo: async (id) => {
            const path = String(id || "");
            if (!path) throw "俊美图：无效的相册地址";
            const url = this.absUrl(path);
            const html = await this.getHtml(url);

            const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            const title = this.unescapeHtml((h1 ? h1[1] : "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() ||
                (String((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").split("-")[0] || "").trim();

            const cover = this.extractPicturesImage(html);
            if (!cover) throw new Error("俊美图：未能解析到相册封面图");

            const orgM = html.match(/機構:<\/strong>\s*<a[^>]*>[\s\S]{0,160}?<span[^>]*>([^<]+)<\/span>/);
            const noM = html.match(/作品編號:<\/strong>\s*([^<]+)/);
            const dateM = html.match(/日期:<\/strong>\s*([^<]+)/);
            const org = orgM ? this.unescapeHtml(orgM[1]).trim() : "";
            const workNo = noM ? this.unescapeHtml(noM[1]).trim() : "";
            const date = dateM ? this.unescapeHtml(dateM[1]).trim() : "";

            let pageCount = this.maxPageFromHtml(html);
            const titleP = this.countFromTitle(title);
            if (pageCount <= 1 && titleP > 1) pageCount = titleP;
            if (pageCount < 1) pageCount = 1;

            const descParts = [];
            descParts.push("页数: " + pageCount + "P");
            if (date) descParts.push("日期: " + date);
            if (org) descParts.push("机构: " + org);
            if (workNo) descParts.push("作品编号: " + workNo);

            const tags = {};
            if (org) tags["机构"] = [org];
            if (workNo) tags["作品编号"] = [workNo];
            const catKey = (path.match(/^\/(beauty|handsome|street|news)\//) || [])[1];
            const catNames = { beauty: "美女写真", handsome: "帅哥写真", street: "街拍", news: "娱报" };
            if (catKey) tags["分类"] = [catNames[catKey]];

            const chapters = new Map();
            chapters.set(path, "全一话 (" + pageCount + "P)");

            return new ComicDetails({
                title: title || "俊美图相册",
                cover: cover,
                description: descParts.join(" · "),
                tags: tags,
                chapters: chapters,
                updateTime: date || undefined,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(comicId || "");
            if (!path) throw new Error("俊美图：无效的相册 ID");
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                if (m) path = m[1];
            }
            const detailUrl = this.absUrl(path);
            const firstHtml = await this.getHtml(detailUrl);
            const firstImg = this.extractPicturesImage(firstHtml);
            if (!firstImg) throw new Error("俊美图：首页图片解析失败");

            let total = this.maxPageFromHtml(firstHtml);
            const titleM = firstHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            const titleP = this.countFromTitle(titleM ? titleM[1] : "");
            if (total < titleP) total = titleP;
            if (total < 1) total = 1;

            const images = [firstImg];
            if (total > 1) {
                const stem = path.replace(/\.html$/i, "");
                const BATCH = 6;
                let start = 2;
                while (start <= total) {
                    const nums = [];
                    for (let n = start; n < start + BATCH && n <= total; n++) nums.push(n);
                    const results = await Promise.all(nums.map(async (n) => {
                        const pageUrl = this.absUrl(stem + "-" + n + ".html");
                        for (let attempt = 0; attempt < 2; attempt++) {
                            const r = await Network.get(pageUrl, this.headers(detailUrl));
                            if (r.status === 200) {
                                const img = this.extractPicturesImage(r.body || "");
                                if (img) return img;
                            }
                        }
                        return "";
                    }));
                    for (const im of results) {
                        if (im) images.push(im);
                    }
                    start += nums.length;
                }
            }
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
            domains: ["meijuntu.com", "www.meijuntu.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/meijuntu\.com(\/(?:beauty|handsome|street|news)\/[^"?#]+\.html)/i);
                return m ? m[1] : null;
            }
        }
    };
}
