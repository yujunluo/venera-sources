/**
 * Gallery Epic (galleryepic.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: Next.js RSC 载荷解析（cosplay 对象内 images 全量 36 位 UUID），中文界面 /zh，图床需带 Referer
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

class GalleryEpic extends ComicSource {
    name = "Gallery Epic";

    key = "galleryepic";

    version = "1.0.3";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "写真", "英文"];

    url = "https://yujunluo.github.io/venera-sources/galleryepic.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    _cosplayPageCache = new Map();

    get baseUrl() {
        return "https://galleryepic.com";
    }

    get imageBase() {
        return "https://static.galleryepic.xyz/image/";
    }

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/zh")
        };
    }

    imageHeaders() {
        return {
            "User-Agent": this.UA,
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            "Referer": this.baseUrl + "/"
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

    parseCosplayCards(html) {
        const comics = [];
        const seen = {};
        const re = /<a class="space-y-3" href="\/zh\/cosplay\/(\d+)"[^>]*>[\s\S]{0,620}?<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const id = String(m[1] || "");
            if (!id || seen[id]) continue;
            const cover = String(m[2] || "").trim();
            if (!/^https?:\/\//i.test(cover)) continue;
            seen[id] = true;
            const title = this.unescapeHtml(m[3]).trim() || ("Gallery Epic #" + id);
            comics.push(new Comic({
                id: id,
                title: title,
                cover: cover
            }));
        }
        return comics;
    }

    parseCosplayLinks(html) {
        const comics = [];
        const seen = {};
        const re = /<a href="\/zh\/cosplay\/(\d+)"[^>]*>([^<]{2,160})<\/a>/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const id = String(m[1] || "");
            if (!id || seen[id]) continue;
            const title = this.unescapeHtml(m[2]).trim();
            if (!title) continue;
            seen[id] = true;
            comics.push(new Comic({
                id: id,
                title: title,
                cover: ""
            }));
        }
        return comics;
    }

    maxCosplayPage(html, current) {
        let max = current || 1;
        const re = /\/zh\/cosplays\/(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        const p = html.match(/<\/span>\s*\/\s*(\d+)\s*<\/span>/) || html.match(/第\s*\d+\s*\/\s*(\d+)\s*页/);
        if (p) {
            const n = parseInt(p[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    async fetchCosplays(page) {
        const p = Math.max(1, Number(page) || 1);
        const cached = this._cosplayPageCache.get(p);
        if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
            return cached.data;
        }
        const html = await this.getHtml(this.baseUrl + "/zh/cosplays/" + p);
        let comics = this.parseCosplayCards(html);
        let maxPage = this.maxCosplayPage(html, p);
        if (comics.length === 0) {
            const fallback = this.parseCosplayLinks(html);
            if (fallback.length > 0) comics = fallback;
        }
        const result = { comics: comics, maxPage: maxPage };
        if (comics.length > 0) {
            this._cosplayPageCache.set(p, { ts: Date.now(), data: result });
        }
        return result;
    }

    async fetchParody(parodyId, page) {
        const p = Math.max(1, Number(page) || 1);
        const url = this.baseUrl + "/zh/parody/" + encodeURIComponent(String(parodyId)) + (p > 1 ? "/" + p : "");
        const html = await this.getHtml(url);
        let comics = this.parseCosplayCards(html);
        if (comics.length === 0) comics = this.parseCosplayLinks(html);
        let maxPage = p;
        const re = new RegExp("/zh/parody/" + String(parodyId) + "/(\\d+)", "g");
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        const tm = html.match(/第\s*\d+\s*\/\s*(\d+)\s*页/);
        if (tm) {
            const n = parseInt(tm[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        return { comics: comics, maxPage: maxPage };
    }

    collectImages(html) {
        const re = /\\"images\\":\[([^\]]*)\]/g;
        let best = [];
        let m;
        while ((m = re.exec(html)) !== null) {
            const block = m[1] || "";
            const uu = block.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) || [];
            if (uu.length > best.length) best = uu;
        }
        return best;
    }

    parseDetail(html) {
        const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const title = this.unescapeHtml((h1 ? h1[1] : "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

        let coverUuid = "";
        const covM = html.match(/\\"cover\\":\\"([0-9a-f-]{36})/i);
        if (covM) coverUuid = covM[1];
        if (!coverUuid) {
            const ogM = html.match(/static\.galleryepic\.xyz\/image\/([0-9a-f-]{36})/i);
            if (ogM) coverUuid = ogM[1];
        }

        const uuids = this.collectImages(html);
        const images = uuids.map((u) => this.imageBase + u);
        const cover = coverUuid ? (this.imageBase + coverUuid) : (images[0] || "");

        let photo = 0, selfie = 0, gif = 0, video = 0, size = 0;
        const pm = html.match(/\\"photo\\":(\d+)/);
        const sm = html.match(/\\"selfie\\":(\d+)/);
        const gm = html.match(/\\"gif\\":(\d+)/);
        const vm = html.match(/\\"video\\":(\d+)/);
        const zm = html.match(/\\"size\\":(\d+)/);
        if (pm) photo = parseInt(pm[1], 10) || 0;
        if (sm) selfie = parseInt(sm[1], 10) || 0;
        if (gm) gif = parseInt(gm[1], 10) || 0;
        if (vm) video = parseInt(vm[1], 10) || 0;
        if (zm) size = parseInt(zm[1], 10) || 0;

        const tags = {};
        const ci = html.indexOf('\\"cosplay\\":{');
        if (ci >= 0) {
            const seg = html.slice(ci, ci + 6000).replace(/\\"/g, '"');
            const coserM = seg.match(/"coser":\{[^{}]*"name":"([^"]+)"/);
            const chM = seg.match(/"character":"([^"]+)"/);
            const parM = seg.match(/"parody":"([^"]+)"/);
            if (coserM && coserM[1]) tags["Coser"] = [this.unescapeHtml(coserM[1])];
            if (chM && chM[1]) tags["角色"] = [this.unescapeHtml(chM[1])];
            if (parM && parM[1]) tags["作品"] = [this.unescapeHtml(parM[1])];
        }

        const descParts = [];
        if (images.length > 0) descParts.push("共 " + images.length + " 图");
        const subParts = [];
        if (photo > 0) subParts.push("照片 " + photo);
        if (selfie > 0) subParts.push("自拍 " + selfie);
        if (gif > 0) subParts.push("动图 " + gif);
        if (video > 0) subParts.push("视频 " + video);
        if (subParts.length > 0) descParts.push(subParts.join(" + "));
        if (size > 0) descParts.push("大小约 " + (size >= 1024 ? (size / 1024).toFixed(2) + "GB" : size + "MB"));

        return {
            title: title,
            cover: cover,
            images: images,
            tags: tags,
            description: descParts.join(" · ")
        };
    }

    async getTotalPages() {
        const cached = this._cosplayPageCache.get(1);
        if (cached && cached.data && cached.data.maxPage) {
            return cached.data.maxPage;
        }
        try {
            const res = await this.fetchCosplays(1);
            return res.maxPage || 1;
        } catch (e) {
            return 1;
        }
    }

    // 站点无独立搜索端点：结合作品分类精准映射 + 内存缓存的最新图集列表检索，避免重复请求触发限流
    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim().toLowerCase();
            const p = Math.max(1, Number(page) || 1);
            if (!kw || p > 1) return { comics: [], maxPage: 1 };

            const found = [];
            const seen = {};
            const addList = (arr, filterFn) => {
                for (const c of arr || []) {
                    const cid = String(c && c.id || "");
                    if (!cid || seen[cid]) continue;
                    if (!filterFn || filterFn(c)) {
                        seen[cid] = true;
                        found.push(c);
                    }
                }
            };

            // 1. 若关键词命中已知作品名（含别名如「恋爱」->「更衣人偶坠入爱河」），直接拉取对应作品分类
            const parodyAliases = [
                { keys: ["恋爱", "love", "更衣人偶", "marin", "喜多川"], id: "62" },
                { keys: ["碧蓝", "azur"], id: "5" },
                { keys: ["fate", "fgo"], id: "1" },
                { keys: ["蔚蓝", "blue archive"], id: "72" },
                { keys: ["原神", "genshin"], id: "10" },
                { keys: ["妮姬", "nikke"], id: "303" },
                { keys: ["崩坏", "honkai", "星穹"], id: "4" },
                { keys: ["明日方舟", "arknights"], id: "15" },
                { keys: ["从零", "re:zero", "rem", "雷姆"], id: "34" },
                { keys: ["尼尔", "nier", "2b"], id: "27" },
                { keys: ["鸣潮", "wuthering"], id: "360" },
                { keys: ["hololive"], id: "112" },
                { keys: ["绝区零", "zzz"], id: "350" },
                { keys: ["死或生", "doa"], id: "9" },
            ];
            for (const entry of parodyAliases) {
                if (entry.keys.some(k => kw.indexOf(k) !== -1 || (kw.length >= 2 && k.indexOf(kw) !== -1))) {
                    try {
                        const pres = await this.fetchParody(entry.id, 1);
                        addList(pres.comics, null);
                    } catch (_) {}
                }
            }
            if (found.length > 0) {
                return { comics: found, maxPage: 1 };
            }

            // 2. 串行扫描缓存的最新 3 页（75 套图集，避免并发请求触发源站 Cloudflare 429 限流）
            const total = await this.getTotalPages();
            const limit = Math.min(total, 3);
            for (let n = 1; n <= limit && found.length < 40; n++) {
                try {
                    const res = await this.fetchCosplays(n);
                    addList(res && res.comics, (c) => String(c.title || "").toLowerCase().indexOf(kw) !== -1);
                } catch (_) {}
            }
            return { comics: found, maxPage: 1 };
        }
    };

    explore = [
        {
            title: "最新图集",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchCosplays(page);
            }
        }
    ];

    category = {
        title: "Gallery Epic",
        parts: [
            {
                name: "作品分类",
                type: "fixed",
                categories: [
                    "全部图集",
                    "碧蓝航线", "Fate", "蔚蓝档案", "原神", "胜利女神：妮姬",
                    "崩坏", "舰队Collection", "明日方舟", "Re:从零开始的异世界生活",
                    "少女前线", "尼尔", "鸣潮", "更衣人偶坠入爱河", "Hololive",
                    "绝区零", "死或生"
                ],
                itemType: "category",
                categoryParams: [
                    "all",
                    "5", "1", "72", "10", "303",
                    "4", "85", "15", "34",
                    "8", "27", "360", "62", "112",
                    "350", "9"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const key = String(param || "all");
            if (key === "all") return await this.fetchCosplays(page);
            return await this.fetchParody(key, page);
        }
    };

    comic = {
        loadInfo: async (id) => {
            const cid = String(id || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("Gallery Epic：无效的图集 ID");
            const url = this.baseUrl + "/zh/cosplay/" + cid;
            const html = await this.getHtml(url);
            const d = this.parseDetail(html);
            if (d.images.length === 0) throw new Error("Gallery Epic：未能解析到图集图片");

            const chapters = new Map();
            chapters.set(cid, "全一话 (" + d.images.length + "P)");

            return new ComicDetails({
                title: d.title || ("Gallery Epic #" + cid),
                cover: d.cover,
                description: d.description,
                tags: d.tags,
                chapters: chapters,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = String(comicId || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("Gallery Epic：无效的图集 ID");
            const html = await this.getHtml(this.baseUrl + "/zh/cosplay/" + cid);
            const d = this.parseDetail(html);
            if (d.images.length === 0) throw new Error("Gallery Epic：图集图片解析失败");
            return { images: d.images };
        },

        onImageLoad: (url) => {
            return {
                url: url,
                headers: this.imageHeaders()
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: this.imageHeaders()
            };
        },

        link: {
            domains: ["galleryepic.com", "www.galleryepic.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/galleryepic\.com\/(?:zh|en)\/cosplay\/(\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
