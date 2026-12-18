/**
 * 高清炮图 (www.gaoqingpao.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: WordPress 列表/分类/搜索 HTML 解析 + 详情 JSON-LD 图集（连续编号自动补全整本，图床需带 Referer）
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

class GaoQingPao extends ComicSource {
    name = "高清炮图";

    key = "gaoqingpao";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "写真", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/gaoqingpao.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    get baseUrl() {
        return "https://www.gaoqingpao.com";
    }

    catMap = {
        qingliang: "清凉写真",
        oumei: "欧美写真",
        xinggan: "性感美女",
        meinv: "美女图片",
        siwa: "丝袜美腿",
        jipin: "极品美女",
        yazhou: "亚洲美女",
        cosplay: "Cosplay",
        suren: "素人正妹",
        chinese: "中国美女",
        thai: "泰国美女",
        riben: "日本美女",
        korean: "韩国美女",
        xinren: "新人写真",
        zazhi: "杂志写真",
        yedian: "夜店辣妹"
    };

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

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseList(html) {
        const comics = [];
        const seen = {};
        const re = /<a class="item-(?:thumb|img-inner)" href="(\/g(\d+)\.html)" title="([^"]*)"[^>]*>[\s\S]{0,260}?<img[^>]*src="([^"]+)"/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const id = String(m[2] || "");
            if (!id || seen[id]) continue;
            seen[id] = true;
            const title = this.unescapeHtml(m[3]).trim();
            comics.push(new Comic({
                id: id,
                title: title || ("相册 " + id),
                cover: String(m[4] || "").trim()
            }));
        }
        if (comics.length === 0) {
            const re2 = /href="\/g(\d+)\.html"[^>]*title="([^"]*)"[^>]*>[\s\S]{0,260}?<img[^>]*src="(https?:\/\/img\.gaoqingpao\.com\/[^"]+)"/g;
            while ((m = re2.exec(html)) !== null) {
                const id = String(m[1] || "");
                if (!id || seen[id]) continue;
                seen[id] = true;
                comics.push(new Comic({
                    id: id,
                    title: this.unescapeHtml(m[2]).trim() || ("相册 " + id),
                    cover: String(m[3] || "").trim()
                }));
            }
        }
        return comics;
    }

    parseMaxPage(html, current) {
        let max = current || 1;
        const m = html.match(/<span>\s*\d+\s*\/\s*(\d+)\s*<\/span>/);
        if (m) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        const re = /\/page\/(\d+)\//g;
        let x;
        while ((x = re.exec(html)) !== null) {
            const n = parseInt(x[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    async fetchList(url, page) {
        const p = Math.max(1, Number(page) || 1);
        const html = await this.getHtml(url);
        const comics = this.parseList(html);
        const maxPage = this.parseMaxPage(html, p);
        return { comics: comics, maxPage: maxPage };
    }

    listUrlFor(catKey, page) {
        const p = Math.max(1, Number(page) || 1);
        const base = this.baseUrl;
        if (!catKey || catKey === "home") {
            return p <= 1 ? base + "/" : base + "/page/" + p + "/";
        }
        return p <= 1 ? base + "/" + catKey + "/" : base + "/" + catKey + "/page/" + p + "/";
    }

    countFromTitle(title) {
        const m = String(title || "").match(/[\[\(（【]\s*(\d+)\s*P\s*[\]\)）】]/i);
        return m ? parseInt(m[1], 10) : 0;
    }

    extractTokenImages(html) {
        const m = html.match(/<h1[^>]*class="entry-title"[^>]*>([\s\S]*?)<\/h1>/);
        const title = this.unescapeHtml((m ? m[1] : "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

        let baseUrls = [];
        const imgM = html.match(/"images"\s*:\s*\[([\s\S]*?)\]/);
        if (imgM) {
            const re = /"([^"]+)"/g;
            let x;
            while ((x = re.exec(imgM[1])) !== null) {
                const u = String(x[1] || "").trim();
                if (/^https?:\/\//i.test(u)) baseUrls.push(u);
            }
        }
        if (baseUrls.length === 0) {
            const og = html.match(/property="og:image"[^>]*content="([^"]+)"/) ||
                html.match(/content="([^"]+)"[^>]*property="og:image"/);
            if (og && og[1]) baseUrls.push(og[1]);
        }

        const count = this.countFromTitle(title);
        let images = baseUrls.slice();
        if (baseUrls.length > 0 && count > baseUrls.length && count <= 300) {
            const first = baseUrls[0];
            const fm = first.match(/^(https?:\/\/[^\/]+\/images\/)(\d+)\/(\d+)\.(webp|jpg|jpeg|png)$/i);
            if (fm) {
                const nums = baseUrls.map((u) => {
                    const mm = String(u).match(/\/(\d+)\.(?:webp|jpg|jpeg|png)$/i);
                    return mm ? parseInt(mm[1], 10) : NaN;
                });
                let consecutive = nums.length >= 2;
                for (let i = 1; i < Math.min(nums.length, 3); i++) {
                    if (nums[i] !== nums[i - 1] + 1) consecutive = false;
                }
                if (consecutive && !isNaN(nums[0])) {
                    const generated = [];
                    for (let i = 0; i < count; i++) {
                        const idStr = String(nums[0] + i);
                        const dir = idStr.length > 4 ? idStr.slice(0, idStr.length - 4) : idStr;
                        generated.push(fm[1] + dir + "/" + idStr + "." + fm[4]);
                    }
                    images = generated;
                }
            }
        }
        return { title: title, images: images, baseUrls: baseUrls, count: count };
    }

    explore = [
        {
            title: "最新写真",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList(this.listUrlFor("home", page), page);
            }
        },
        {
            title: "Cosplay",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList(this.listUrlFor("cosplay", page), page);
            }
        },
        {
            title: "丝袜美腿",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList(this.listUrlFor("siwa", page), page);
            }
        }
    ];

    category = {
        title: "高清炮图",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: [
                    "清凉写真", "欧美写真", "性感美女", "美女图片",
                    "丝袜美腿", "极品美女", "亚洲美女", "Cosplay",
                    "素人正妹", "中国美女", "泰国美女", "日本美女",
                    "韩国美女", "新人写真", "杂志写真", "夜店辣妹"
                ],
                itemType: "category",
                categoryParams: [
                    "qingliang", "oumei", "xinggan", "meinv",
                    "siwa", "jipin", "yazhou", "cosplay",
                    "suren", "chinese", "thai", "riben",
                    "korean", "xinren", "zazhi", "yedian"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const key = String(param || "qingliang");
            return await this.fetchList(this.listUrlFor(key, page), page);
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw) return { comics: [], maxPage: 1 };
            const url = this.baseUrl + "/?s=" + encodeURIComponent(kw) + (p > 1 ? "&paged=" + p : "");
            const html = await this.getHtml(url);
            const comics = this.parseList(html);
            const maxPage = this.parseMaxPage(html, p);
            return { comics: comics, maxPage: maxPage };
        }
    };

    comic = {
        loadInfo: async (id) => {
            const num = String(id || "").trim().replace(/^\/?g|\D+$/g, "");
            if (!num) throw new Error("高清炮图：无效的相册 ID");
            const url = this.baseUrl + "/g" + num + ".html";
            const html = await this.getHtml(url);

            const parsed = this.extractTokenImages(html);
            if (parsed.images.length === 0) throw new Error("高清炮图：未能解析到相册图片");
            const cover = parsed.baseUrls.length ? parsed.baseUrls[0] : parsed.images[0];

            const catM = html.match(/href="\/([a-z]+)\/" rel="category tag"[^>]*>([^<]+)<\/a>/);
            const catLabel = catM ? this.unescapeHtml(catM[2]).trim() : "";
            const dateM = html.match(/<time[^>]*datetime="([^"]+)"/);
            const date = dateM ? String(dateM[1]).slice(0, 10) : "";

            const pageCount = Math.max(parsed.images.length, parsed.count || 0);
            const descParts = ["页数: " + pageCount + "P"];
            if (catLabel) descParts.push("分类: " + catLabel);
            if (date) descParts.push("日期: " + date);

            const tags = {};
            if (catLabel) tags["分类"] = [catLabel];

            const chapters = new Map();
            chapters.set(num, "全一话 (" + pageCount + "P)");

            return new ComicDetails({
                title: parsed.title || ("高清炮图 " + num),
                cover: cover,
                description: descParts.join(" · "),
                tags: tags,
                chapters: chapters,
                updateTime: date || undefined,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            const num = String(comicId || "").trim().replace(/^\/?g|\D+$/g, "");
            if (!num) throw new Error("高清炮图：无效的相册 ID");
            const url = this.baseUrl + "/g" + num + ".html";
            const html = await this.getHtml(url);
            const parsed = this.extractTokenImages(html);
            if (parsed.images.length === 0) throw new Error("高清炮图：相册图片解析失败");
            return { images: parsed.images };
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
            domains: ["gaoqingpao.com", "www.gaoqingpao.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/gaoqingpao\.com\/g(\d+)\.html/i);
                return m ? m[1] : null;
            }
        }
    };
}
